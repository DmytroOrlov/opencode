import { Effect, FileSystem, Option, Schedule, Schema } from "effect"
import { ManagedTlsPolicyError, type DiscoverOptions, type EnsureOptions, type StopOptions } from "../service.js"
import { contenderPool, spawnServiceContender } from "../service-contender.js"
import { ensureTiming, type EnsureTiming } from "../service-timing.js"
import { matchesVersion } from "../service-version.js"
import { PtyHandoff } from "../pty-handoff.js"
import {
  decide,
  decodeRegistration,
  fallback,
  headers,
  interpretCompletedProbe,
  ownerAbsent,
  policyRefusal,
  probeResult,
  same,
  sameObservedRegistration,
  sameOwner,
  usableRegistration,
  type LocalService,
  type ProbeResult,
} from "../service-probe.js"

export * from "../service.js"
export { headers }
/** Contents of the local service registration file. */
export type Info = typeof Info.Type

// Find, start, and stop the local opencode background service.
//
// The service daemon advertises itself through a registration file in the
// user's state directory: url, pid, version, and the private password, with
// 0600 permissions. That file is the complete discovery contract — reading it
// is all a client needs to connect. The daemon's own configuration (port,
// persisted password) is CLI-owned and never read here.

// Read-only lookup: registration file plus health check and version gate.
// Never spawns; escalation to ensure() is the caller's policy.
/** Discover a healthy, compatible local service without starting one. */
export const discover = Effect.fn("service.discover")(function* (options: DiscoverOptions = {}) {
  // A probe awaits the network. If the registration changes while it is pending, the answer belongs to
  // a superseded owner and cannot grant authority or decide the replacement's policy.
  for (let attempt = 0; attempt < 4; attempt++) {
    const registration = yield* registered(options.file, undefined, options.requiredTlsCaMode)
    if (registration.info === undefined) return undefined
    const current = yield* read(options.file, options.requiredTlsCaMode)
    if (current === undefined) return undefined
    const interpreted = interpretCompletedProbe(registration, current, options.requiredTlsCaMode)
    if (interpreted._tag === "stale") continue
    if (interpreted._tag === "refused") return yield* Effect.fail(interpreted.error)
    const found = interpreted.registration.service
    if (found?.state !== "ready") return undefined
    if (!found.compatible) return undefined
    if (!matchesVersion(found.version, options)) return undefined
    return found.endpoint
  }
  if (options.requiredTlsCaMode !== undefined)
    return yield* Effect.fail(new Error("Could not establish a stable authenticated background service registration"))
  return undefined
})

/** Recognize an authenticated compatible service bound to an expected URL, including while it starts or fails. */
export const incumbent = Effect.fn("service.incumbent")(function* (
  options: DiscoverOptions & { readonly url: string },
) {
  // A probe awaits the network. The checked registration must still name the same authenticated
  // owner before its endpoint can be returned, including the expected-address bind race.
  for (let attempt = 0; attempt < 4; attempt++) {
    const info = yield* read(options.file, options.requiredTlsCaMode)
    if (info === undefined) return undefined

    // A registered owner is evaluated at the address it advertises. The expected-address
    // probe below still decides eligibility, but it cannot supply policy evidence for a
    // different responder.
    let found: LocalService | undefined
    if (info.url === options.url) {
      // The required-policy path treats confirmed owner absence as genuine absence; policy-neutral
      // incumbent discovery keeps its accepted HTTP probe semantics.
      if (options.requiredTlsCaMode !== undefined && ownerAbsent(info.pid)) return undefined
      const result = yield* Effect.promise(() => probeResult(info, undefined, options.requiredTlsCaMode))
      found = result.service
      const current = yield* read(options.file, options.requiredTlsCaMode)
      if (current === undefined) return undefined
      if (!sameOwner(current, info)) continue
      const refused = policyRefusal(result, options.requiredTlsCaMode)
      if (refused !== undefined) return yield* Effect.fail(refused)
    } else {
      if (options.requiredTlsCaMode !== undefined && !ownerAbsent(info.pid)) {
        const owner = yield* Effect.promise(() => probeResult(info, undefined, options.requiredTlsCaMode))
        const current = yield* read(options.file, options.requiredTlsCaMode)
        if (current === undefined) return undefined
        if (!sameOwner(current, info)) continue
        const refused = policyRefusal(owner, options.requiredTlsCaMode)
        if (refused !== undefined) return yield* Effect.fail(refused)
        // A live owner that did not answer may still be the one that registered at the expected address
        // during a bind race. A wrong responder is rejected by the expected probe's registration identity
        // checks, and an actual owner refusal above is terminal before this point.
      }
      const expected = yield* Effect.promise(() =>
        probeResult({ ...info, url: options.url }, undefined, options.requiredTlsCaMode),
      )
      found = expected.service
      const current = yield* read(options.file, options.requiredTlsCaMode)
      if (current === undefined) return undefined
      if (!sameOwner(current, info)) continue
      // Only a response that satisfies the registered owner's identity checks can carry
      // policy authority. An unrelated occupied address remains ineligible, not refused.
      if (expected.service?.compatible) {
        const refused = policyRefusal(expected, options.requiredTlsCaMode)
        if (refused !== undefined) return yield* Effect.fail(refused)
      }
    }

    if (!found?.compatible) return undefined
    if (!matchesVersion(found.version, options)) return undefined
    return { endpoint: found.endpoint, state: found.state }
  }
  if (options.requiredTlsCaMode !== undefined)
    return yield* Effect.fail(new Error("Could not establish a stable authenticated background service registration"))
  return undefined
})

// Idempotent ensure-running: reuses a healthy compatible server, replaces a
// version-mismatched one, and otherwise spawns small contenders until a server
// becomes discoverable. A contender is never killed merely for slow startup.
/** Ensure a healthy, compatible local service is running. */
export const ensure = Effect.fn("service.ensure")(function* (options: EnsureOptions = {}) {
  const timing = ensureTiming(options)
  const pool = contenderPool(timing)
  let timeouts: { readonly info: Info; readonly count: number } | undefined
  let announced = false
  const announce = (reason: "missing" | "version-mismatch", previousVersion?: string) =>
    Effect.sync(() => {
      if (announced) return
      announced = true
      options.onStart?.(reason, previousVersion)
    })
  const spawnContender = (expected: Info | undefined) =>
    Effect.gen(function* () {
      const [command, ...args] = options.command ?? ["opencode", "serve", "--service"]
      if (command === undefined) return yield* Effect.fail(new Error("Missing service command"))
      const env = yield* Effect.tryPromise(() => PtyHandoff.environment(options.file ?? fallback(), options.env))
      // Preparation awaits file work. Only the registration observed before it may authorize a
      // spawn; a successor's absence or owner cannot inherit the old recruitment decision.
      const current = yield* read(options.file, options.requiredTlsCaMode)
      if (!sameObservedRegistration(current, expected)) {
        timeouts = undefined
        return undefined
      }
      return yield* Effect.try({
        try: () => {
          return spawnServiceContender(command, args, env)
        },
        catch: (cause) => new Error("Failed to start server", { cause }),
      })
    })
  // Automatic replacement acts only on the owner whose authenticated answer produced the
  // decision. A changed registration is left for the next observation instead of receiving
  // the old owner's version policy or terminal side effects.
  const replace = Effect.fnUntraced(function* (service: LocalService, pty: "handoff" | "clear") {
    const current = yield* read(options.file, options.requiredTlsCaMode)
    if (current === undefined || !sameOwner(current, service.info)) return false
    yield* announce("version-mismatch", service.version)
    if (service.state !== "ready")
      yield* Effect.logWarning("Background service is not ready; replacement cannot preserve persistent terminals")
    return yield* stopOwned(options.file ?? fallback(), service.info, pty, timing, true).pipe(
      Effect.catch(() => Effect.succeed(false)),
    )
  })
  const recover = Effect.fnUntraced(function* (info: Info) {
    const current = yield* read(options.file, options.requiredTlsCaMode)
    if (current === undefined || !sameOwner(current, info)) return false
    const cleared = yield* Effect.tryPromise(() => PtyHandoff.clear(options.file ?? fallback(), info))
    if (!cleared) return false
    return yield* terminate(info, options, timing, true)
  })
  const found = yield* Effect.gen(function* () {
    const registration = yield* registered(options.file, timing.requestTimeout, options.requiredTlsCaMode)
    const info = registration.info
    const service = registration.service
    // The probe awaited the network. A changed registration or credential means this observation
    // belongs to a superseded owner and cannot drive policy, recruitment, timeout recovery or handoff.
    const current = yield* read(options.file, options.requiredTlsCaMode)
    const interpreted = interpretCompletedProbe(registration, current, options.requiredTlsCaMode)
    if (interpreted._tag === "stale") {
      timeouts = undefined
      return Option.none()
    }
    if (interpreted._tag === "refused") return yield* Effect.fail(interpreted.error)
    if (registration.timedOut && info !== undefined) {
      timeouts = {
        info,
        count: timeouts !== undefined && sameOwner(timeouts.info, info) ? timeouts.count + 1 : 1,
      }
      if (timeouts.count >= 3) {
        yield* announce("missing")
        yield* Effect.logWarning("Background service is unresponsive; recovery cannot preserve persistent terminals")
        const recovered = yield* recover(info).pipe(Effect.catch(() => Effect.succeed(false)))
        timeouts = undefined
        // A failed or superseded recovery cannot authorize recruitment from the old observation.
        if (!recovered) return Option.none()
        pool.evict(info.pid)
        pool.recruitNow()
      }
    } else timeouts = undefined
    if (service !== undefined) {
      pool.serviceAnswered()
      const decision = decide(service, options)
      if (decision._tag === "fail") return yield* Effect.fail(decision.error)
      if (decision._tag === "reuse") {
        yield* Effect.tryPromise(() => PtyHandoff.complete(options.file ?? fallback(), service.info))
        // The handoff awaited file work; only the same authenticated owner may now receive authority.
        const current = yield* read(options.file, options.requiredTlsCaMode)
        if (current !== undefined && sameOwner(current, service.info)) return Option.some(service)
        return Option.none()
      }
      if (decision._tag === "replace") {
        if (yield* replace(service, decision.pty)) pool.evict(service.info.pid)
      }
      return Option.none()
    }

    const failed = pool.reap()
    if (failed !== undefined) return yield* Effect.fail(failed)
    if (pool.shouldRecruit(info !== undefined)) {
      yield* announce("missing")
      const contender = yield* spawnContender(info)
      if (contender !== undefined) pool.add(contender)
    }
    return Option.none()
  }).pipe(
    Effect.repeat({
      until: Option.isSome,
      // Probes run sequentially, so a slow probe stretches each iteration; bound the loop by wall clock
      // like the Promise variant rather than by attempt count.
      schedule: Schedule.spaced(timing.pollInterval).pipe(Schedule.upTo({ duration: timing.promiseTimeout })),
    }),
    Effect.ensuring(Effect.sync(() => pool.releaseAll())),
  )
  if (Option.isNone(found))
    return yield* Effect.fail(pool.failure() ?? new Error("Timed out waiting for the background service to start"))
  return found.value.endpoint
})

const stopOwned = Effect.fnUntraced(function* (
  file: string,
  info: Info | undefined,
  pty: StopOptions["pty"],
  timing: EnsureTiming,
  ownerQualified = false,
) {
  // Terminal handoff is best-effort; it must never keep the old service running.
  const prepared = yield* Effect.tryPromise(() => PtyHandoff.prepare(file, info, pty, ownerQualified)).pipe(
    Effect.catch((cause) => Effect.logWarning("Failed to prepare persistent terminals for replacement", cause)),
  )
  if (prepared === false) return false
  if (ownerQualified && info !== undefined) {
    const current = yield* read(file)
    if (current === undefined || !sameOwner(current, info)) return false
  }
  if (info === undefined) return true
  return yield* terminate(info, { file }, timing, ownerQualified)
})

/** Stop the registered local service. */
export const stop = Effect.fn("service.stop")(function* (options: StopOptions = {}) {
  const info = yield* read(options.file)
  yield* stopOwned(options.file ?? fallback(), info, options.pty, ensureTiming(options))
})

const unresolvedStop = () =>
  new Error(
    "Could not verify the registered background service before stopping it. Run opencode service status to inspect it and retry.",
  )

/**
 * Stop the current registered owner only after checking an optional TLS requirement.
 * The checked registration is re-read immediately before the identity-bound stop, and a
 * registration that changes twice is left running rather than stopped without evidence.
 */
export const stopChecked = Effect.fn("service.stopChecked")(function* (options: StopOptions & DiscoverOptions = {}) {
  if (options.requiredTlsCaMode === undefined) return yield* stop(options)
  const timing = ensureTiming(options)
  for (let attempt = 0; attempt < 2; attempt++) {
    const info: Info | undefined = yield* read(options.file, options.requiredTlsCaMode)
    if (info === undefined) {
      yield* stopOwned(options.file ?? fallback(), undefined, options.pty, timing)
      return
    }
    const result: ProbeResult = yield* Effect.promise(() => probeResult(info, undefined, options.requiredTlsCaMode))
    const refused = policyRefusal(result, options.requiredTlsCaMode)
    if (refused !== undefined) return yield* Effect.fail(refused)
    if (result.tlsCaMode !== options.requiredTlsCaMode) return yield* Effect.fail(unresolvedStop())
    const current = yield* read(options.file, options.requiredTlsCaMode)
    if (current === undefined || !sameOwner(current, info)) continue
    if (!(yield* stopOwned(options.file ?? fallback(), info, options.pty, timing, true)))
      return yield* Effect.fail(unresolvedStop())
    return
  }
  return yield* Effect.fail(unresolvedStop())
})

/** Schema for the local service registration file. */
export const Info = Schema.Struct({
  id: Schema.optional(Schema.String),
  version: Schema.optional(Schema.String),
  url: Schema.String,
  pid: Schema.Int.check(Schema.isGreaterThan(0)),
  password: Schema.optional(Schema.String),
})

// Only a missing file proves absence under a TLS requirement. The policy-neutral
// path keeps discovery's existing absent-or-invalid result.
const read = Effect.fnUntraced(function* (file?: string, required?: DiscoverOptions["requiredTlsCaMode"]) {
  const fs = yield* FileSystem.FileSystem
  const text = yield* fs.readFileString(file ?? fallback()).pipe(
    Effect.catch((error) =>
      required === undefined || error.reason._tag === "NotFound"
        ? Effect.succeed(undefined)
        : Effect.fail(new ManagedTlsPolicyError(required, "unknown")),
    ),
  )
  if (text === undefined) return undefined
  const info = decodeRegistration(text)
  if (required !== undefined && !usableRegistration(info))
    return yield* Effect.fail(new ManagedTlsPolicyError(required, "unknown"))
  return info
})

const registered = Effect.fnUntraced(function* (
  file?: string,
  timeout?: number,
  requiredTlsCaMode?: DiscoverOptions["requiredTlsCaMode"],
) {
  const info = yield* read(file, requiredTlsCaMode)
  if (info === undefined) return { info: undefined, service: undefined, timedOut: false, observed: false }
  // A registration whose owner process is gone is genuine absence for required-policy work, even if
  // its port was reused by an unrelated responder. Policy-neutral discovery keeps its accepted probe
  // semantics, including the responder that answers there.
  if (requiredTlsCaMode !== undefined && ownerAbsent(info.pid))
    return { info, service: undefined, timedOut: false, observed: false }
  return { info, ...(yield* Effect.promise(() => probeResult(info, timeout, requiredTlsCaMode))) }
})

// 50ms cadence bounded by the service's shutdown deadline, for stop escalation.
const poll = (timing: EnsureTiming) =>
  Schedule.max([Schedule.spaced(timing.stopPollInterval), Schedule.recurs(timing.stopPollAttempts)])

const signal = (pid: number, name: NodeJS.Signals) =>
  Effect.try({ try: () => process.kill(pid, name), catch: (cause) => cause }).pipe(Effect.ignore)

const stopped = Effect.fnUntraced(function* (pid: number) {
  const running = yield* Effect.try({ try: () => process.kill(pid, 0), catch: () => false }).pipe(
    Effect.orElseSucceed(() => false),
  )
  if (!running) return true
  return yield* Effect.fail(new Error(`Server process ${pid} is still running`))
})

const terminate = Effect.fnUntraced(function* (
  info: Info,
  options: { readonly file?: string },
  timing: EnsureTiming,
  ownerQualified = false,
) {
  const matches = ownerQualified ? sameOwner : same
  const current = yield* read(options.file)
  if (current === undefined || !matches(current, info)) return false
  yield* signal(info.pid, "SIGTERM")
  const done = yield* stopped(info.pid).pipe(Effect.retry(poll(timing)), Effect.option)
  // The registration can disappear or change hands before this process exits. Only the PID we
  // signalled can tell us whether it has stopped, so escalate based on that process.
  if (Option.isNone(done)) {
    yield* signal(info.pid, "SIGKILL")
    yield* stopped(info.pid).pipe(Effect.retry(poll(timing)))
  }
  const latest = yield* read(options.file)
  // Termination succeeded even if another owner now owns the registration.
  if (latest === undefined || !matches(latest, info)) return true
  const fs = yield* FileSystem.FileSystem
  yield* fs.remove(options.file ?? fallback()).pipe(Effect.ignore)
  return true
})

/** Effect-based local service lifecycle operations. */
export const Service = { discover, incumbent, ensure, stop, stopChecked, headers, Info }
