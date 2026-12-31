export * as SessionRunnerLLM from "./llm.js"

import { AIError, Message } from "@opencode/ai/effect"
import { and, desc, eq, inArray, sql } from "drizzle-orm"
import { Cause, Effect, Exit, FiberMap, Layer, Result } from "effect"
import { Database } from "../../database/database.js"
import { Bus } from "../../bus.js"
import { CodeModeAgents } from "../../codemode/agents.js"
import { ServerHandoff } from "../../codemode/handoff-signal.js"
import { Environment } from "../../environment/index.js"
import { Flag } from "../../flag.js"
import { LocationLifecycle } from "../../location-lifecycle.js"
import { Environments } from "../../environments.js"
import { SessionCwd } from "../cwd.js"
import { InstructionState } from "../instruction-state.js"
import { SessionCompaction } from "../compaction.js"
import { CodeModeRepl } from "../../codemode/repl.js"
import { SessionContext } from "../context.js"
import { SessionEvent } from "../event.js"
import { SessionInbox } from "../inbox.js"
import { SessionBackground } from "../background.js"
import { Job } from "../../job.js"
import { SessionHistory } from "../history.js"
import { SessionModelRequest } from "../model-request.js"
import { SessionModelTransport } from "../model-transport.js"
import { SessionMessage } from "../message.js"
import { SessionSchema } from "../schema.js"
import type { SessionError } from "@opencode/schema/session-error"
import { SessionStore } from "../store.js"
import { SessionMessageTable } from "../sql.js"
import { SessionTitle } from "../title.js"
import { MediaLimit } from "../media-limit.js"
import { ThinkingSignature } from "../thinking-signature.js"
import { toSessionError } from "../to-session-error.js"
import { Config } from "../../config.js"
import { ConfigFallback } from "../../config/fallback.js"
import { FallbackRuntimeIntent } from "../../config/fallback-runtime-intent.js"
import { ConfigModel } from "@opencode/schema/config/model"
import { Model } from "@opencode/schema/model"

import { DrainResult, reach, Service, type Interface, type Position } from "./index.js"
import { Snapshot } from "../../snapshot.js"
import { makeLocationNode } from "@opencode/util/effect/app-node"
import { aiClient, aiHttpClient } from "../../effect/app-node-platform.js"
import { StepFailedError } from "../error.js"
import { SessionRunnerRetry } from "./retry.js"
import type { SessionRunnerModel } from "./model.js"
import { SessionStep } from "./step.js"
import { PersistentPty } from "../../persistent-pty/index.js"
import { ToolOutput } from "../../tool-output.js"
import { Plugin } from "../../plugin.js"
import { PluginHooks } from "../../plugin/hooks.js"

const MAX_MEDIA_RECOVERIES = 4

const MAX_STEPS_PROMPT =
  "This is your last step: tools won't run. Reply with what you did, what's left, and what to do next."

const CONTINUE_AFTER_OUTPUT_LIMIT =
  "Your last response hit the output token limit (stop reason: length). Do not apologize, recap, or repeat yourself. Break the remaining work into smaller pieces."

const CONTINUE_AFTER_EMPTY_RESPONSE =
  "Your previous response had no visible output. Continue and produce a visible response."

const hasVisibleAssistantOutput = (message: SessionMessage.Assistant) =>
  message.content.some((part) => part.type === "tool" || (part.type === "text" && part.text.trim() !== ""))

type DrainInput = Parameters<Interface["drain"]>[0]

/** Recovery identity is provider + model, and never counts a variant (FR-031). */
const modelKey = (ref: Model.Ref) => `${ref.providerID}/${ref.id}`

/** The effective model a recorded Config fallback or staged override names, variant aside from the identity. */
const selectionRef = (choice: ConfigModel.Selection) =>
  Model.Ref.make({
    providerID: choice.providerID,
    id: choice.model,
    ...(choice.variant === undefined ? {} : { variant: choice.variant }),
  })

/**
 * A fallback generation prepared but not yet dispatched: the model it will serve plus the Config-owned
 * observation its choice was resolved from. Rechecking that observation at every suspension before the
 * provider runs is what lets a newer accepted intent supersede the prepared request. The candidate is
 * deliberately NOT recorded as attempted: only a generation that physically reached the provider earns
 * that credit. The observation is also retained when no fallback was chosen, so a newer accepted intent
 * before the original model's send still supersedes it.
 */
type Candidate = {
  readonly model: SessionRunnerModel.Resolved
  readonly observation: ConfigFallback.RecoveryObservation
}

/** Failed preparation excludes one resolved observation, not a dispatched model identity. */
const preparationKey = (candidate: Candidate) =>
  JSON.stringify([
    modelKey(candidate.model.ref),
    candidate.model.ref.variant ?? null,
    candidate.observation.preparationKey,
  ])

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const flags = yield* Flag.Service
    const lifecycle = yield* LocationLifecycle.Service
    const store = yield* SessionStore.Service
    const context = yield* SessionContext.Service
    const modelTransport = yield* SessionModelTransport.Service
    const db = (yield* Database.Service).db
    const inbox = yield* SessionInbox.Service
    const compaction = yield* SessionCompaction.Service
    const plugins = yield* Plugin.Service
    const hooks = yield* PluginHooks.Service
    const jobs = yield* Job.Service
    const title = yield* SessionTitle.Service
    const config = yield* Config.Service
    const fallbackIntent = yield* FallbackRuntimeIntent.Service
    const steps = yield* SessionStep.make
    const cwd = yield* SessionCwd.make
    const pty = yield* PersistentPty.Service
    const handoff = yield* ServerHandoff.Service
    const repl = yield* CodeModeRepl.Service
    const mediaLimits = yield* MediaLimit.Service
    const signatures = yield* ThinkingSignature.Service
    // Title generation starts once input is visible and must not delay model execution.
    const titles = yield* FiberMap.make<SessionSchema.ID, void, never>()

    // Completes an assistant whose step never published a terminal, so its row cannot stay open.
    const settleAssistant = (sessionID: SessionSchema.ID, assistantMessageID: SessionMessage.ID) =>
      bus.publish(SessionEvent.Step.Failed, {
        sessionID,
        assistantMessageID,
        error: { type: "aborted", message: "Step interrupted" },
      })

    // Each drain is one turn and starts its own trace, whatever fiber woke it.
    const drain = Effect.fn("SessionRunner.drain", { root: true })(function* (input: DrainInput) {
      const sessionID = input.sessionID
      const promotable = input.promotable ?? "input"
      let at: Position = input.at ?? { _tag: "Fresh", forced: false }
      // The step allowance. `at` carries it for a handoff: a mid-turn reset to step 1 always runs
      // that step, which records the next position, before the next handoff can happen.
      let step = at._tag === "Continue" ? at.step : 1
      let entering = true
      // A control can take over a boundary after its step hook ran; the rerun isn't the first step again.
      let hooked = false
      const attempted = new Set<string>(at._tag === "Continue" ? at.attempted : undefined)
      if (at._tag === "Fresh" && !at.forced) {
        const pending = yield* SessionInbox.boundary(db, sessionID, reach(at, entering, promotable))
        if (pending._tag === "Empty" || pending._tag === "Parked") return DrainResult.Complete()
      }
      yield* plugins.awaitActivation
      yield* settleStaleCompactions(sessionID)
      yield* settleStaleToolCalls(sessionID)

      const advanceToStep = Effect.fn("SessionRunner.advanceToStep")(() =>
        Effect.uninterruptibleMask((restore) =>
          Effect.gen(function* () {
            while (true) {
              if (lifecycle.isClosed()) {
                yield* restore(modelTransport.close(sessionID))
                return DrainResult.Reloaded({ at })
              }
              // Location entry and idle boundaries allow queued controls, not necessarily queued prompts.
              const pending = yield* inbox.serialized(
                sessionID,
                Effect.gen(function* () {
                  const next = yield* SessionInbox.boundary(db, sessionID, reach(at, entering, promotable))
                  if (next._tag !== "Control") return next
                  const item = next.item
                  if (item.type === "compaction")
                    yield* bus.publishAll([
                      [SessionEvent.InboxDelivered, { sessionID, inboxID: item.id }],
                      [
                        SessionEvent.Compaction.Started,
                        {
                          sessionID,
                          reason: "manual",
                          inputID: item.id,
                          candidateID: SessionCompaction.manualCandidateID(item.id),
                        },
                      ],
                    ])
                  if (item.type === "move")
                    yield* restore(
                      Effect.gen(function* () {
                        yield* modelTransport.close(sessionID)
                        yield* bus.publishAll([
                          [SessionEvent.InboxDelivered, { sessionID, inboxID: item.id }],
                          [SessionEvent.Moved, { sessionID, ...item.payload }],
                        ])
                      }),
                    )
                  return next
                }),
              )
              // Anything but a steer outside a turn starts a fresh one, with a fresh step allowance.
              const steered =
                pending._tag === "Control"
                  ? pending.item.delivery === "steer"
                  : pending._tag === "Promote" && pending.items[0].delivery === "steer"
              if (at._tag !== "Continue" && !steered) {
                entering = true
                step = 1
                attempted.clear()
              }
              // The destination drain picks up unforced: the move itself was this boundary's work.
              if (pending._tag === "Control" && pending.item.type === "move")
                return DrainResult.Moved({ at: at._tag === "Fresh" ? { _tag: "Fresh", forced: false } : at })
              if (pending._tag === "Control") {
                const inputID = pending.item.id
                const candidateID = SessionCompaction.manualCandidateID(inputID)
                // A terminal batch may already have committed when the interrupt lands. Only the still-running
                // candidate owns a failure row; otherwise a successful publication would be downgraded by cleanup.
                const failCandidate = (error: SessionError.Error) =>
                  Effect.gen(function* () {
                    const running = yield* db
                      .select({ id: SessionMessageTable.id })
                      .from(SessionMessageTable)
                      .where(
                        and(
                          eq(SessionMessageTable.id, candidateID),
                          eq(SessionMessageTable.session_id, sessionID),
                          eq(SessionMessageTable.type, "compaction"),
                          sql`json_extract(${SessionMessageTable.data}, '$.status') = 'running'`,
                          sql`json_extract(${SessionMessageTable.data}, '$.candidateID') = ${candidateID}`,
                        ),
                      )
                      .get()
                      .pipe(Effect.orDie)
                    if (!running) return
                    yield* bus.publish(SessionEvent.Compaction.Failed, {
                      sessionID,
                      reason: "manual",
                      inputID,
                      candidateID,
                      error,
                    })
                  })
                const compacted = yield* restore(
                  Effect.gen(function* () {
                    yield* plugins.awaitActivation
                    const selected = yield* context.select(sessionID)
                    const model = yield* context.resolveModel(selected.session, {
                      kind: "compaction",
                      agent: selected.agent.id,
                    })
                    // Preview updates without admitting them after the already-delivered compaction marker.
                    const history = yield* SessionHistory.preview(db, sessionID, selected.instructions, model)
                    const result = yield* compaction.compact({
                      reason: "manual",
                      inputID,
                      candidateID,
                      started: true,
                      context: {
                        session: selected.session,
                        agent: selected.agent,
                        tools: selected.tools,
                        model,
                        initial: history.initial,
                        messages: history.messages,
                      },
                    })
                    if (result.status === "completed") mediaLimits.clearSession(sessionID)
                    return result
                  }).pipe(
                    Effect.catch((error) =>
                      failCandidate(toSessionError(error)).pipe(
                        Effect.catchCause((cause) =>
                          Effect.logWarning("manual compaction failure settlement failed", { cause }),
                        ),
                      ),
                    ),
                  ),
                ).pipe(Effect.exit)
                if (Exit.isFailure(compacted)) {
                  yield* failCandidate(
                    Cause.hasInterruptsOnly(compacted.cause)
                      ? { type: "aborted", message: "Compaction cancelled" }
                      : { type: "compaction.failed", message: Cause.pretty(compacted.cause) },
                  ).pipe(
                    Effect.catchCause((cause) =>
                      Effect.logWarning("manual compaction interruption settlement failed", { cause }),
                    ),
                  )
                  return yield* Effect.failCause(compacted.cause)
                }
                if (at._tag === "Fresh") at = { _tag: "Fresh", forced: false }
                continue
              }
              if ((at._tag === "BetweenTurns" || (at._tag === "Fresh" && !at.forced)) && pending._tag !== "Promote") {
                // Control-only drains such as a manual compaction never ran the model, so they skip the hook.
                if (pending._tag === "Parked" || at._tag !== "BetweenTurns") return DrainResult.Complete()
                // The Session would go idle; a plugin may admit input to keep this execution working.
                yield* restore(
                  SessionBackground.outstanding(jobs, store, sessionID).pipe(
                    Effect.flatMap((background) =>
                      hooks.trigger("session", "experimental.idle", { sessionID, background }),
                    ),
                  ),
                )
                if (!(yield* SessionInbox.has(db, sessionID, "input"))) return DrainResult.Complete()
                continue
              }
              const ready = yield* restore(
                Effect.gen(function* () {
                  const selected = yield* prepareContext(yield* identify(sessionID))
                  // Keep new input (especially attachments) out of the checkpoint's text-only recent history.
                  if (
                    pending._tag === "Promote" &&
                    at._tag !== "Continue" &&
                    (yield* compaction.resume(sessionID, context.load(selected)))
                  ) {
                    mediaLimits.clearSession(sessionID)
                    return undefined
                  }
                  // Before the prompt this step delivers, so taking back an interrupted prompt still finds it unanswered.
                  yield* recordStep(
                    sessionID,
                    !hooked && (at._tag === "Fresh" || (at._tag === "BetweenTurns" && !steered)),
                  )
                  hooked = true
                  // Delivery re-plans after preparation; only a fresh turn's entry may take a queued prompt.
                  const promoted = yield* inbox.promote(
                    sessionID,
                    entering && at._tag !== "Continue" ? promotable : "steer",
                  )
                  // A control admitted during context preparation owns this boundary.
                  if (promoted === undefined) return undefined
                  if (promoted > 0 && !selected.session.parentID && SessionTitle.isUntitled(selected.session))
                    yield* FiberMap.run(titles, sessionID, title.generate(sessionID), {
                      onlyIfMissing: true,
                    })
                  if (promoted > 0) step = 1
                  return { _tag: "Ready" as const, context: yield* loadContext(selected) }
                }),
              )
              if (ready) return ready
            }
          }),
        ),
      )

      while (true) {
        const next = yield* advanceToStep()
        if (next._tag !== "Ready") return next
        hooked = false
        const continuing = yield* runStep(next.context, step, input.interruption, attempted, input.stopReason)
        step++
        at = continuing ? { _tag: "Continue", step, attempted } : { _tag: "BetweenTurns" }
        entering = false
      }
    })

    // Hook output is context, not input: written straight to history, so it never wakes the session or counts as a prompt.
    const recordStep = Effect.fn("SessionRunner.recordStep")(function* (sessionID: SessionSchema.ID, first: boolean) {
      const event = yield* hooks.trigger("session", "experimental.step", { sessionID, first, messages: [] })
      yield* Effect.forEach(event.messages, (item) =>
        bus.publish(SessionEvent.Synthetic, {
          sessionID,
          text: item.text,
          description: item.description,
          metadata: item.metadata,
        }),
      )
      return event.messages.length > 0
    })

    const identify = Effect.fn("SessionRunner.identify")(function* (sessionID: SessionSchema.ID) {
      // Plugins can reload mid-turn; each step and retry must read the settled agents, models and skills.
      yield* plugins.awaitActivation
      return yield* context.identify(sessionID)
    })

    const prepareContext = Effect.fn("SessionRunner.prepareContext")(function* (
      identity: SessionContext.Identity,
      model?: SessionRunnerModel.Resolved,
    ) {
      const selected = yield* context.snapshot(identity, model)
      // A blocked initial instruction baseline must leave admitted input pending.
      yield* InstructionState.prepare(db, bus, selected.instructions, identity.session.id)
      return selected
    })

    const loadContext = Effect.fn("SessionRunner.loadContext")(function* (selected: SessionContext.Selection) {
      const loaded = yield* context.load(selected)
      if (selected.replModeKey !== undefined && CodeModeRepl.needsEmptyNotice(loaded.messages)) {
        if (yield* repl.isEmpty(db, selected.session.id, selected.replModeKey)) {
          yield* bus.publish(SessionEvent.Synthetic, {
            sessionID: selected.session.id,
            text: CodeModeRepl.EMPTY_NOTICE,
            description: "Code Mode REPL reset",
            metadata: { notice: CodeModeRepl.NOTICE_KIND },
          })
          return yield* context.load(selected)
        }
      }
      return loaded
    })

    /** Owns logical Step policy; each attempt owns its streaming, tools, and durable settlement. */
    const runStep = Effect.fn("SessionRunner.runStep")(function* (
      first: SessionContext.Loaded,
      step: number,
      interruption: DrainInput["interruption"],
      /** Fallback identities this active turn already dispatched; shared across handoff of the same turn. */
      attempted: Set<string>,
      stopReason: DrainInput["stopReason"],
    ) {
      const sessionID = first.session.id
      let assistantMessageID = SessionMessage.ID.create()
      const retry = yield* SessionRunnerRetry.make(bus, sessionID)
      let initial: SessionContext.Loaded | undefined = first
      let recoverOverflow = true
      let mediaRecoveries = MAX_MEDIA_RECOVERIES
      let recoverSignature = true
      let recoverContinuation = true
      let retryAttempt: number | undefined
      let compactedSinceStep = false
      // A fallback model is attempted only after a retry's backoff, at most once per model identity, and only
      // for that attempt: the Session's primary model is never rewritten to try it.
      let recoveryPending = false
      // The prepared but undispatched generation, with the fallback observation that justified it. Automatic compaction
      // can run before that attempt and reloads the context; the candidate survives that reload rather than
      // being chosen again, which could retarget the model or consume the attempted-identity guard without
      // dispatching anything.
      let candidate: Candidate | undefined
      // The intent observation that justified the recovery decision, retained even when no fallback was chosen,
      // until the pending original-model send is accepted or superseded.
      let preparationIntent: ConfigFallback.RecoveryObservation | undefined
      // While a distinct-only recovery is pending, the cause its failed attempt carried: such a turn sends no
      // further primary request, so with no eligible distinct identity this is the failure to reproduce.
      let distinctRecovery: AIError | undefined
      // The model the latest accepted dispatch used; a fallback that resolves to it is not a recovery.
      let currentModel = first.model.ref
      // Failed preparations earn no physical attempted-identity credit.
      // Exclude only the failed intent snapshot until another generation dispatches.
      // A newer accepted intent can reconsider the same undispatched identity.
      const failedPreparations = new Set<string>()
      // FR-025's primary half: the model this logical request started with. A retry that has no fallback to use
      // continues on THIS value, so a primary the user selects during this request's backoff cannot relabel the
      // request that is already underway. `currentModel` keeps tracking what the latest attempt actually served.
      const requestModel = first.model.ref
      /**
       * FR-008 (S2): the fallback for the attempt after a retry's backoff is resolved after the backoff
       * finished and immediately before the physical dispatch, never from a request-start snapshot:
       * current validated active intent first, otherwise the latest successfully committed fallback
       * (so a committed update whose staged intent has cleared is still honored, and a failed newer
       * intent that cleared exposes the committed value), otherwise the legacy default. Undefined when
       * disabled (explicit null), unresolvable here, already tried this turn, or resolving to the model
       * already in use, in which case the retry simply continues. Nothing is credited here: attempted identity
       * belongs to the generation that physically reached the provider, so a prepared candidate that is
       * superseded consumes nothing.
       */
      const resolveFallback = Effect.fnUntraced(function* (selection: SessionContext.Identity) {
        // The Config owner resolves staged/committed arbitration once and hands back an observation whose
        // currency this runner rechecks at each preparation boundary. An explicit null disables fallback;
        // an absent staged override falls back to the committed tier (or the legacy default).
        const intent = yield* ConfigFallback.observeRuntime(
          fallbackIntent,
          config.entries().pipe(Effect.map((entries) => Config.latest(entries, "fallback"))),
        )
        if (intent.selection === null) return { intent } as const
        const fallback = selectionRef(intent.selection)
        // An agent model override wins over the configured fallback, and serving the model already in use is
        // not a recovery, so the retry continues on it instead. The observation is retained even when this
        // resolution fails: a newer accepted intent must still supersede the original model's pending send.
        const served = yield* context
          .resolveModel({ ...selection.session, model: fallback }, { kind: "primary", agent: selection.agent.id })
          .pipe(Effect.orElseSucceed(() => undefined))
        if (served === undefined) return { intent } as const
        return { candidate: { model: served, observation: intent } satisfies Candidate, intent } as const
      })
      /**
       * FR-008's freshness half, asked at every boundary below: is the prepared generation still the newest
       * accepted intent? Cheap by construction, since it consults the staged intent and, for a committed-tier
       * choice, that document's revision, and never repeats the protected read. A staged value that changed,
       * was retired or was replaced supersedes the prepared generation, which then re-resolves at the next
       * boundary; an unchanged candidate stays valid, so nothing rebuilds repeatedly.
       */
      // The observation re-reads the intent owner on every execution, so a newer accepted intent that landed
      // during any earlier suspension supersedes this prepared generation instead of being outrun by it.
      const freshIntent = (observation: ConfigFallback.RecoveryObservation | undefined) =>
        observation?.isCurrent ?? Effect.succeed(true)
      const fresh = Effect.fnUntraced(function* (forCandidate: Candidate | undefined) {
        // A recovery decision that chose no fallback still retains its intent observation until the original
        // model's send is accepted. A newer accepted fallback then supersedes it rather than being ignored.
        return yield* freshIntent(forCandidate?.observation ?? preparationIntent)
      })
      const chooseFallback = Effect.fnUntraced(function* (selection: SessionContext.Identity) {
        while (true) {
          const resolved = yield* resolveFallback(selection)

          // Model resolution can suspend. Do not terminate recovery by excluding
          // an obsolete snapshot when a newer intent became authoritative there.
          if (!(yield* freshIntent(resolved.intent))) continue
          const candidate = resolved.candidate
          if (candidate === undefined) return { intent: resolved.intent } as const

          const identity = modelKey(candidate.model.ref)
          if (
            identity === modelKey(currentModel) ||
            attempted.has(identity) ||
            failedPreparations.has(preparationKey(candidate))
          ) {
            // Recheck the token before returning an ineligible decision; a newer accepted intent is re-resolved.
            if (!(yield* freshIntent(resolved.intent))) continue
            return { intent: resolved.intent } as const
          }

          return { candidate, intent: resolved.intent } as const
        }
      })
      /**
       * Discards a prepared generation superseded before it went out: no `Step.Started`, no retry event, no
       * attempt telemetry, no physical-attempt credit and no attempted identity for it, and no stale request
       * is served. The next pass through this loop re-resolves the newest eligible candidate and rebuilds its
       * resolved model, variant, options and model-specific history.
       */
      const superseded = Effect.fnUntraced(function* () {
        candidate = undefined
        recoveryPending = true
        initial = undefined
      })
      while (true) {
        // Reuse boundary preparation once; retries refresh context without delivering more input.
        const pendingRecovery = recoveryPending
        recoveryPending = false
        let checked = initial
        initial = undefined
        if (checked === undefined) {
          const selection = yield* identify(sessionID)
          // Recheck an unsent candidate after a summary through the same identity and eligibility guards.
          if (pendingRecovery) {
            const choice = yield* chooseFallback(selection)
            candidate = choice.candidate
            preparationIntent = choice.intent
          }
          // A distinct-only recovery has no other primary request it could fall back onto, so an ineligible,
          // disabled or unresolvable candidate ends the turn with the failure its failed attempt carried.
          if (pendingRecovery && candidate === undefined && distinctRecovery !== undefined)
            return yield* Effect.failCause(Cause.fail(distinctRecovery))
          // The observation covers the whole unsent recovery, including a reload after auto-compaction.
          // Once the attempt settles it is cleared, so overflow and ordinary continuations select afresh.
          const primary =
            !candidate && preparationIntent
              ? yield* Effect.result(
                  context.resolveModel(
                    { ...selection.session, model: requestModel },
                    { kind: "primary", agent: selection.agent.id },
                  ),
                )
              : undefined
          // Only typed resolution errors wait for the currency check. Interruption and defects propagate.
          if (!(yield* fresh(candidate))) {
            yield* superseded()
            continue
          }
          if (primary && Result.isFailure(primary)) return yield* Effect.fail(primary.failure)
          const effectiveSelection = yield* prepareContext(selection, candidate?.model ?? primary?.success)
          checked = yield* (retryAttempt === undefined
            ? loadContext(effectiveSelection)
            : context.load(effectiveSelection))
          // Freshness checkpoint 2: asynchronous model resolution and model-specific history loading have both
          // suspended since the candidate was chosen.
          if (!(yield* fresh(candidate))) {
            yield* superseded()
            continue
          }
        }
        const checkedEstimate = SessionCompaction.estimatePrompt(checked)
        const compacted = yield* compaction.compact({ reason: "auto", context: checked, estimate: checkedEstimate })
        if (compacted.status === "failed") return yield* new StepFailedError({ error: compacted.error })
        if (compacted.status === "completed") {
          mediaLimits.clearSession(sessionID)
          assistantMessageID = SessionMessage.ID.create()
          compactedSinceStep = true
          // A catalog transform can change an alias's API route without changing the intent revision.
          // Drop the prepared route, retaining the failed attempt, retry budget and dispatch history.
          if (candidate || !(yield* fresh(candidate))) yield* superseded()
          continue
        }
        // Freshness checkpoint 3: automatic/preflight compaction has suspended. A summary that already ran keeps
        // its own attribution, and only the generation that had not gone out yet is re-selected.
        if (!(yield* fresh(candidate))) {
          yield* superseded()
          continue
        }
        // Only once the check has passed, so what the hook records can't start another compaction.
        const loaded =
          compactedSinceStep && (yield* recordStep(sessionID, false))
            ? yield* Effect.gen(function* () {
                const identity = yield* identify(sessionID)
                const pinned =
                  candidate?.model ??
                  (preparationIntent
                    ? yield* context
                        .resolveModel(
                          { ...identity.session, model: requestModel },
                          { kind: "primary", agent: identity.agent.id },
                        )
                        .pipe(Effect.orElseSucceed(() => undefined))
                    : undefined)
                return yield* prepareContext(identity, pinned).pipe(Effect.flatMap(context.load))
              })
            : checked
        compactedSinceStep = false
        const estimate = loaded === checked ? checkedEstimate : SessionCompaction.estimatePrompt(loaded)
        yield* compaction.precompute(Effect.succeed(loaded), { estimate })
        const stepLimitReached = loaded.agent.info.steps !== undefined && step >= loaded.agent.info.steps
        const endsTurnTool =
          (yield* flags.enabled("codemode_agents")) &&
          CodeModeAgents.sessionMarker(loaded.session.id, loaded.session.metadata)?.structured === true
            ? CodeModeAgents.OUTPUT_TOOL
            : undefined
        const transcript = SessionModelRequest.baseTranscript({
          agent: loaded.agent.info,
          model: loaded.model,
          tools: loaded.tools,
          initial: loaded.initial,
          messages: loaded.messages,
          attachmentPaths: loaded.attachmentPaths,
        })
        const prepared = yield* context.request
          .primary({
            session: loaded.session,
            agent: loaded.agent.id,
            model: loaded.model,
            tools: loaded.tools,
            system: transcript.system,
            messages: stepLimitReached
              ? [
                  ...transcript.messages,
                  Message.assistant(
                    endsTurnTool === undefined
                      ? MAX_STEPS_PROMPT
                      : `This is your last step: only ${endsTurnTool} will run. Call ${endsTurnTool} now with your result.`,
                  ),
                ]
              : transcript.messages,
            webSocket: "session",
            inputTokens: estimate,
          })
          .pipe(
            // The hook event holds every message from before images are bounded, screenshots included, and is a separate
            // copy once a plugin hook has rewritten it. The step and its tool callbacks live as long as the slowest tool,
            // so they keep only what they use.
            Effect.map((prepared) => ({
              request: prepared.request,
              options: prepared.options,
              context: prepared.context,
              retry: prepared.retry,
              executeTool: prepared.executeTool,
            })),
          )
        // Freshness checkpoint 4: request preparation and its plugin hooks have suspended. A candidate that
        // moved during that window is discarded before `Step.Started` can be published for it.
        if (!(yield* fresh(candidate))) {
          yield* superseded()
          continue
        }
        const activeCwd = yield* cwd.current(sessionID)
        let dispatched = false
        const outcome = yield* steps
          .attempt({
            isLocationClosed: lifecycle.isClosed,
            interruption,
            stopReason,
            // Flag off sees exactly the daemon ticket, as on dev.
            handoffPrepared: () => pty.handoffPrepared() || (flags.current().full_codemode.enabled && handoff.active()),
            sessionID,
            assistantMessageID,
            agent: loaded.agent.id,
            model: loaded.model,
            prepared: {
              ...prepared,
              // A tool call can arrive during a reload; its permission check reads the session's agent.
              executeTool: (call) => plugins.awaitActivation.pipe(Effect.andThen(prepared.executeTool(call))),
            },
            ...(endsTurnTool === undefined ? {} : { endsTurnTool }),
            ...(stepLimitReached ? { lastStep: true } : {}),
            retryAttempt,
            retry: (cause, error, proposed) =>
              retry.decide({
                cause,
                error,
                agent: loaded.agent.id,
                model: loaded.model.ref,
                hook: prepared.retry,
                retry: proposed,
              }),
            recoverContinuation,
            onDispatch: () => {
              dispatched = true
              failedPreparations.clear()
              currentModel = loaded.model.ref
              attempted.add(modelKey(loaded.model.ref))
            },
            // Freshness checkpoint 5: asked one last time by the attempt, immediately before it consumes the
            // provider stream, so an intent accepted during any earlier preparation cannot be outrun by this
            // already-prepared request.
            fresh: fresh(candidate),
            recoverOverflow: Effect.suspend(() =>
              recoverOverflow
                ? compaction
                    .compact({ reason: "overflow", context: loaded, estimate })
                    .pipe(Effect.map((result) => result.status === "completed"))
                : Effect.succeed(false),
            ),
            recoverMedia: (failure, request) =>
              Effect.sync(() => {
                if (mediaRecoveries <= 0) return false
                const media = SessionModelRequest.measureMedia(request.messages)
                if (failure.reason._tag === "MediaLimit") {
                  const detail = [failure.message, failure.reason.body]
                    .filter((v): v is string => Boolean(v))
                    .join("\n")
                  return mediaLimits.recordCountFailure(sessionID, loaded.model, detail, media.counts)
                }
                return mediaLimits.recordPayloadFailure(sessionID, loaded.model, media.bytes)
              }),
            recoverSignature: Effect.sync(() => {
              if (!recoverSignature) return false
              signatures.reject(loaded.model)
              return true
            }),
          })
          .pipe(Effect.provideService(Environment.CurrentWorkingDirectory, activeCwd))
        // A generation that reached the provider is spent, and only such a generation earns attempted-identity
        // credit: a provisional candidate superseded at checkpoint 5 credits nothing and dispatches nothing.
        if (outcome._tag === "Superseded") {
          yield* superseded()
          continue
        }
        // A typed preparation failure before the dispatch seam is not an attempt. Exclude only that resolved
        // intent snapshot; an accepted dispatch clears this transient set, so the identity is eligible again
        // later in the same turn. Primary preparation failure has no fallback candidate and stays on its
        // ordinary retry policy.
        if (!dispatched && candidate !== undefined && (outcome._tag === "Retry" || outcome._tag === "DistinctOnly"))
          failedPreparations.add(preparationKey(candidate))
        candidate = undefined
        preparationIntent = undefined
        retryAttempt = undefined
        const completed = yield* SessionStep.Outcome.$match(outcome, {
          Completed: Effect.fnUntraced(function* (outcome) {
            // The Session is about to go idle, which leaves the background summary time to finish.
            if (!outcome.needsContinuation)
              yield* compaction.precompute(
                store.context(sessionID).pipe(Effect.map((messages) => ({ ...loaded, messages }))),
                { idle: outcome.cache },
              )
            return outcome.needsContinuation
          }),
          Retry: Effect.fnUntraced(function* (outcome) {
            retryAttempt = outcome.decision.attempt
            yield* retry
              .wait({
                decision: outcome.decision,
                error: outcome.error,
                assistantMessageID,
              })
              .pipe(
                Effect.onInterrupt(() =>
                  outcome.freshAssistant || interruption?.() === "shutdown"
                    ? Effect.void
                    : settleAssistant(sessionID, assistantMessageID),
                ),
              )
            if (outcome.freshAssistant) assistantMessageID = SessionMessage.ID.create()
            // The backoff finished, so this is the boundary where a fallback attempt may start.
            recoveryPending = true
            distinctRecovery = undefined
          }),
          // Distinct-only recovery: an ordinary retry was declined or exhausted after this attempt settled durably
          // and safely. No retry event, no backoff wait and no further primary request: the next generation must
          // be served by a freshly resolved, DIFFERENT provider/model identity, on a fresh assistant, carrying
          // the already durable settled tool results through history rather than executing them again.
          DistinctOnly: Effect.fnUntraced(function* (outcome) {
            recoveryPending = true
            distinctRecovery = outcome.cause
            assistantMessageID = SessionMessage.ID.create()
          }),
          OutputLimit: Effect.fn("SessionRunner.continueOutputLimit")(function* (outcome) {
            // The current response is included. User input or any other finish breaks the streak.
            const recent = yield* db
              .select({
                type: SessionMessageTable.type,
                finish: sql<string | null>`json_extract(${SessionMessageTable.data}, '$.finish')`,
              })
              .from(SessionMessageTable)
              .where(
                and(
                  eq(SessionMessageTable.session_id, sessionID),
                  inArray(SessionMessageTable.type, ["user", "assistant"]),
                ),
              )
              .orderBy(desc(SessionMessageTable.seq))
              .limit(3)
              .all()
              .pipe(Effect.orDie)
            const exhausted =
              recent.length === 3 && recent.every((row) => row.type === "assistant" && row.finish === "length")
            if (exhausted)
              return yield* new StepFailedError({
                error: {
                  type: "output-limit",
                  message: "Response still truncated after two output token limit continuations",
                },
              })
            if (outcome.needsContinuation) return true
            yield* bus.publish(SessionEvent.Synthetic, { sessionID, text: CONTINUE_AFTER_OUTPUT_LIMIT })
            assistantMessageID = SessionMessage.ID.create()
          }),
          EmptyResponse: Effect.fn("SessionRunner.continueEmptyResponse")(function* () {
            // The current response is included. User input or any step with visible output breaks the streak.
            const recent = (yield* store.context(sessionID))
              .filter((message) => message.type === "user" || message.type === "assistant")
              .slice(-3)
            const exhausted =
              recent.length === 3 &&
              recent.every(
                (message) =>
                  message.type === "assistant" && message.finish === "stop" && !hasVisibleAssistantOutput(message),
              )
            if (exhausted)
              return yield* new StepFailedError({
                error: {
                  type: "empty-response",
                  message: "Response remained empty after two continuations",
                },
              })
            yield* bus.publish(SessionEvent.Synthetic, { sessionID, text: CONTINUE_AFTER_EMPTY_RESPONSE })
            assistantMessageID = SessionMessage.ID.create()
          }),
          Compacted: Effect.fnUntraced(function* () {
            recoverOverflow = false
            mediaLimits.clearSession(sessionID)
            assistantMessageID = SessionMessage.ID.create()
            compactedSinceStep = true
          }),
          TrimMedia: Effect.fnUntraced(function* () {
            mediaRecoveries--
          }),
          RequireSignature: Effect.fnUntraced(function* () {
            recoverSignature = false
          }),
          RecoverFull: Effect.fnUntraced(function* () {
            recoverContinuation = false
          }),
          // Unreachable here: the check above already restarted the loop for it. Included so the policy stays
          // total over `SessionStep.Outcome`.
          Superseded: Effect.fnUntraced(function* () {}),
        })
        if (completed !== undefined) return completed
      }
    })

    const settleStaleCompactions = Effect.fn("SessionRunner.settleStaleCompactions")(function* (
      sessionID: SessionSchema.ID,
    ) {
      // A process death skips compaction finalizers. Include orphans behind a
      // completed checkpoint, and settle newest first to match event projection.
      const rows = yield* db
        .select()
        .from(SessionMessageTable)
        .where(
          and(
            eq(SessionMessageTable.session_id, sessionID),
            eq(SessionMessageTable.type, "compaction"),
            sql`json_extract(${SessionMessageTable.data}, '$.status') = 'running'`,
          ),
        )
        .orderBy(desc(SessionMessageTable.seq))
        .all()
        .pipe(Effect.orDie)
      for (const row of rows) {
        const message = yield* SessionHistory.decodeMessageRow(row)
        if (message.type !== "compaction") continue
        yield* bus.publish(SessionEvent.Compaction.Failed, {
          sessionID,
          reason: message.reason,
          inputID: message.id,
          candidateID: message.candidateID,
          error: { type: "compaction.interrupted", message: "Compaction was interrupted" },
        })
      }
    })

    const settleStaleToolCalls = Effect.fn("SessionRunner.settleStaleToolCalls")(function* (
      sessionID: SessionSchema.ID,
    ) {
      for (const message of yield* SessionHistory.incompleteAssistants(db, sessionID)) {
        if (message.type !== "assistant") continue
        for (const tool of message.content) {
          if (tool.type !== "tool" || (tool.state.status !== "streaming" && tool.state.status !== "running")) continue
          const metadata = tool.state.status === "running" ? tool.state.metadata : undefined
          const childID =
            tool.name === "subagent" && typeof metadata?.sessionID === "string" ? metadata.sessionID : undefined
          yield* bus.publish(SessionEvent.Tool.Failed, {
            sessionID,
            assistantMessageID: message.id,
            id: tool.id,
            error: {
              type: "aborted",
              message: `Tool execution interrupted: ${tool.name}${childID ? ` (sessionID: ${childID})` : ""}`,
            },
            ...(metadata && Object.keys(metadata).length > 0 ? { metadata } : {}),
            executed: tool.executed === true,
          })
        }
        yield* settleAssistant(sessionID, message.id)
      }
    })

    return Service.of({
      drain: (input) => drain(input).pipe(Effect.annotateSpans("session.id", input.sessionID)),
    })
  }),
)

export const node = makeLocationNode({
  service: Service,
  layer,
  deps: [
    Bus.node,
    Environment.node,
    Flag.node,
    LocationLifecycle.node,
    Environments.node,
    aiClient,
    aiHttpClient,
    Config.node,
    FallbackRuntimeIntent.node,
    SessionContext.node,
    SessionModelTransport.node,
    SessionStore.node,
    SessionInbox.node,
    SessionCompaction.node,
    Plugin.node,
    PluginHooks.node,
    Job.node,
    SessionTitle.node,
    MediaLimit.node,
    ThinkingSignature.node,
    Snapshot.node,
    PersistentPty.node,
    ServerHandoff.node,
    CodeModeRepl.node,
    ToolOutput.node,
    Database.node,
  ],
})
