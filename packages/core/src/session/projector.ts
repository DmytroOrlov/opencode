export * as SessionProjector from "./projector.js"

import { castDraft, produce, type WritableDraft } from "immer"
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, lte, or, sql, type SQL } from "drizzle-orm"
import { DateTime, Effect, Layer, Option, Schema, Stream } from "effect"
import path from "path"
import { Config } from "../config.js"
import { Database } from "../database/database.js"
import { DatabaseBatch } from "../database/batch.js"
import { Bus } from "../bus.js"
import { makeGlobalNode } from "@opencode/util/effect/app-node"
import { Model } from "@opencode/schema/model"
import { SessionCwdStore } from "./cwd-store.js"
import { SessionEvent } from "./event.js"
import { SessionMessage } from "./message.js"
import { SessionMessageUpdater } from "./message-updater.js"
import { SessionCompactionIdentity } from "./compaction-identity.js"
import { SessionInbox } from "./inbox.js"
import { InstructionState } from "./instruction-state.js"
import { SessionBlob } from "./blob.js"
import { SessionInboxTable, SessionMessageTable, SessionPartTable, SessionTable, type SessionPartData } from "./sql.js"
import { SessionStored } from "./stored.js"
import { InstructionEntry } from "./instruction-entry.js"
import type { SQLiteUpdateSetSource } from "drizzle-orm/sqlite-core/query-builders/update"
import { Slug } from "../util/slug.js"
import { FSUtil } from "@opencode/util/fs-util"
import { Money } from "@opencode/schema/money"
import type { TokenUsage } from "@opencode/schema/token-usage"
import { Worktree } from "@opencode/schema/worktree"
import { Project } from "@opencode/schema/project"
import { AbsolutePath, RelativePath } from "../schema.js"
import type { SessionSchema } from "./schema.js"
import { SessionHistory } from "./history.js"
import { CodeModeRepl } from "../codemode/repl.js"
import { ProjectTable } from "../project/sql.js"
import { AutomationTable } from "../automation/sql.js"

type DatabaseService = Database.Interface["db"]
type MessageEvent = Exclude<
  SessionEvent.DurableEvent,
  typeof SessionEvent.Forked.Type | typeof SessionEvent.Deleted.Type
>

const encodeMessage = Schema.encodeSync(SessionMessage.Info)
const encodeStoredUser = Schema.encodeSync(SessionStored.User)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const keepID = (metadata: Record<string, unknown> | undefined) => {
  if (!metadata || !Object.prototype.hasOwnProperty.call(metadata, "keepID")) return { present: false } as const
  const value = metadata.keepID
  return Schema.is(SessionMessage.ID)(value)
    ? ({ present: true, id: value } as const)
    : ({ present: true, id: undefined } as const)
}

/**
 * One evidence decision shared by replay marker selection and legacy epoch advancement. Explicit checkpoint
 * metadata is durable range evidence. A valid self-contained native window is evidence only with its producer
 * model identity, so it can replay on the model that made it. Missing metadata never implies a full text summary.
 */
type EndedEvidence = "checkpoint" | "native" | "none"
const endedEvidence = (event: typeof SessionEvent.Compaction.Ended.Type): EndedEvidence => {
  if (event.data.checkpointMetadata !== undefined) return "checkpoint"
  const native = event.data.native
  if (
    native?.messages !== undefined &&
    event.data.model !== undefined &&
    SessionHistory.isUsableCompactionContent({ text: "", native })
  )
    return "native"
  return "none"
}

/** Validates the durable retained-range evidence carried by an Ended event and its outer metadata. */
const validateCompactionMetadata = Effect.fnUntraced(function* (
  db: DatabaseService,
  event: typeof SessionEvent.Compaction.Ended.Type,
  beforeSeq: number,
  replaying: boolean,
) {
  const checkpoint = event.data.checkpointMetadata
  const outer = event.metadata
  if (checkpoint !== undefined && !isRecord(checkpoint))
    return yield* Effect.die(new Error("Compaction checkpoint metadata must be an object"))
  if (checkpoint !== undefined) {
    if (!(yield* SessionHistory.retainedRangeEligible(db, event.data.sessionID, beforeSeq, checkpoint)))
      return yield* Effect.die(new Error("Compaction checkpoint retained range is not eligible"))
  }
  if (outer !== undefined) {
    if (!(yield* SessionHistory.retainedRangeEligible(db, event.data.sessionID, beforeSeq, outer)))
      return yield* Effect.die(new Error("Compaction event metadata retained range is not eligible"))
  }
  if (checkpoint !== undefined && outer !== undefined) {
    const durable = keepID(checkpoint)
    const envelope = keepID(outer)
    if (durable.present !== envelope.present)
      return yield* Effect.die(new Error("Compaction retained-range evidence contradicts its event metadata"))
    if (durable.present && envelope.present && durable.id !== envelope.id)
      return yield* Effect.die(new Error("Compaction retained-range evidence contradicts its event metadata"))
    if (typeof checkpoint.recent === "string" && typeof outer.recent === "string" && checkpoint.recent !== outer.recent)
      return yield* Effect.die(new Error("Compaction recent text contradicts its event metadata"))
  }
  // A new-format live completion must carry explicit durable evidence, including {} for a proven full summary.
  if (event.data.candidateID !== undefined && checkpoint === undefined && !replaying)
    return yield* Effect.die(new Error("Compaction completion lacks durable retained-range evidence"))
})

const assertUpdateAllowed = Effect.fnUntraced(function* (
  db: DatabaseService,
  event: MessageEvent,
  messageID: SessionMessage.ID,
  messageType: SessionMessage.Type,
) {
  const identity = yield* SessionCompactionIdentity.find(db, messageID)
  if (!identity) return
  const sessionID = "sessionID" in event.data ? event.data.sessionID : undefined
  const candidateID =
    event.type === SessionEvent.Compaction.Ended.type ||
    event.type === SessionEvent.Compaction.Published.type ||
    event.type === SessionEvent.Compaction.Failed.type
      ? event.data.candidateID
      : undefined
  if (
    messageType !== "compaction" ||
    sessionID !== identity.session_id ||
    identity.role !== "candidate" ||
    identity.candidate_id !== messageID ||
    candidateID !== messageID
  )
    return yield* Effect.die(new Error(`Message update cannot reuse reserved compaction identity ${messageID}`))
})

export class SessionAlreadyProjected extends Error {}

type Usage = {
  cost: number
  tokens: TokenUsage.Info
}

const ForkBatchSize = 500

const partRow = (
  sessionID: SessionSchema.ID,
  messageID: SessionMessage.ID,
  ordinal: number,
  data: SessionPartData,
  timeUpdated: number,
  timeCreated = timeUpdated,
): typeof SessionPartTable.$inferInsert => ({
  message_id: messageID,
  session_id: sessionID,
  ordinal,
  type: data.type,
  call_id: data.type === "tool" ? data.id : null,
  time_created: timeCreated,
  time_updated: timeUpdated,
  data,
})

const insertParts = (db: DatabaseService, rows: ReadonlyArray<typeof SessionPartTable.$inferInsert>) =>
  Effect.forEach(
    DatabaseBatch.insertBatches(SessionPartTable, rows),
    (batch) => db.insert(SessionPartTable).values(batch).run().pipe(Effect.orDie),
    { discard: true },
  )

const forkTitle = (value?: string) => {
  if (value === undefined) return
  const match = value.match(/^(.+) \(fork #(\d+)\)$/)
  if (match) return `${match[1]} (fork #${Number.parseInt(match[2], 10) + 1})`
  return `${value} (fork #1)`
}

function setSession(
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  values: SQLiteUpdateSetSource<typeof SessionTable>,
) {
  return db.update(SessionTable).set(values).where(eq(SessionTable.id, sessionID)).run().pipe(Effect.orDie)
}

function applyUsage(db: DatabaseService, sessionID: SessionSchema.ID, value: Usage, timeUpdated?: number) {
  return setSession(db, sessionID, {
    cost: sql`${SessionTable.cost} + ${value.cost}`,
    tokens_input: sql`${SessionTable.tokens_input} + ${value.tokens.input}`,
    tokens_output: sql`${SessionTable.tokens_output} + ${value.tokens.output}`,
    tokens_reasoning: sql`${SessionTable.tokens_reasoning} + ${value.tokens.reasoning}`,
    tokens_cache_read: sql`${SessionTable.tokens_cache_read} + ${value.tokens.cache.read}`,
    tokens_cache_write: sql`${SessionTable.tokens_cache_write} + ${value.tokens.cache.write}`,
    time_updated: timeUpdated ?? sql`${SessionTable.time_updated}`,
  })
}

function touch(db: DatabaseService, event: MessageEvent) {
  return setSession(db, event.data.sessionID, { time_updated: event.created })
}

const publishSessionUsage = Effect.fn("SessionProjector.publishUsage")(function* (
  db: DatabaseService,
  bus: Bus.Interface,
  sessionID: SessionSchema.ID,
) {
  const row = yield* db
    .select({
      cost: SessionTable.cost,
      input: SessionTable.tokens_input,
      output: SessionTable.tokens_output,
      reasoning: SessionTable.tokens_reasoning,
      cacheRead: SessionTable.tokens_cache_read,
      cacheWrite: SessionTable.tokens_cache_write,
    })
    .from(SessionTable)
    .where(eq(SessionTable.id, sessionID))
    .get()
    .pipe(Effect.orDie)
  if (!row) return
  yield* bus.publish(SessionEvent.UsageUpdated, {
    sessionID,
    cost: Money.USD.make(row.cost),
    tokens: {
      input: row.input,
      output: row.output,
      reasoning: row.reasoning,
      cache: { read: row.cacheRead, write: row.cacheWrite },
    },
  })
})

const projectFork = Effect.fn("SessionProjector.projectFork")(function* (
  db: DatabaseService,
  repl: CodeModeRepl.Interface,
  event: typeof SessionEvent.Forked.Type,
) {
  const parent = yield* db
    .select()
    .from(SessionTable)
    .where(eq(SessionTable.id, event.data.parentID))
    .get()
    .pipe(Effect.orDie)
  if (!parent) return yield* Effect.die(new Error(`Fork parent session not found: ${event.data.parentID}`))
  const boundary = yield* db
    .select({ seq: SessionMessageTable.seq })
    .from(SessionMessageTable)
    .where(
      and(
        eq(SessionMessageTable.session_id, event.data.parentID),
        eq(SessionMessageTable.id, event.data.boundary.messageID),
      ),
    )
    .get()
    .pipe(Effect.orDie)
  if (!boundary)
    return yield* Effect.die(new Error(`Fork boundary message not found: ${event.data.boundary.messageID}`))
  const copied = yield* db
    .select({ seq: SessionMessageTable.seq })
    .from(SessionMessageTable)
    .where(
      and(
        eq(SessionMessageTable.session_id, event.data.parentID),
        event.data.boundary.type === "before"
          ? lt(SessionMessageTable.seq, boundary.seq)
          : lte(SessionMessageTable.seq, boundary.seq),
      ),
    )
    .orderBy(desc(SessionMessageTable.seq))
    .limit(1)
    .get()
    .pipe(Effect.orDie)
  const copiedSeq = copied?.seq

  const stored = yield* db
    .insert(SessionTable)
    .values({
      id: event.data.sessionID,
      parent_id: null,
      fork_session_id: event.data.parentID,
      fork_boundary: event.data.boundary,
      project_id: parent.project_id,
      workspace_id: parent.workspace_id,
      slug: Slug.create(),
      directory: parent.directory,
      path: parent.path,
      title: forkTitle(parent.title ?? undefined),
      agent: parent.agent,
      model: parent.model,
      metadata: parent.metadata,
      permission: parent.permission,
      version: parent.version,
      cost: 0,
      tokens_input: 0,
      tokens_output: 0,
      tokens_reasoning: 0,
      tokens_cache_read: 0,
      tokens_cache_write: 0,
      time_created: event.created,
      time_updated: event.created,
    })
    .onConflictDoNothing()
    .returning({ sessionID: SessionTable.id })
    .get()
    .pipe(Effect.orDie)
  if (!stored) return yield* Effect.die(new SessionAlreadyProjected())

  if (event.data.instructionEntries)
    yield* InstructionEntry.initialize(db, event.data.sessionID, event.data.instructionEntries, event.created)

  const forkedID = (seq: number) => SessionMessage.ID.make(`${SessionMessage.ID.fromEvent(event.id)}_${seq}`)
  const forkedSummaryID = (candidateID: SessionMessage.ID) => SessionMessage.ID.make(`${candidateID}_summary`)
  // Parent message ID -> child message ID for everything actually copied, so a retained range may only point
  // into the child's own eligible prefix.
  const copiedIDs = new Map<SessionMessage.ID, SessionMessage.ID>()
  // The child stores the parent's inline media as blobs; the parent's rows are never rewritten.
  const media = yield* SessionBlob.ForkMedia
  let cursor = -1
  while (copiedSeq !== undefined) {
    const rows = yield* db
      .select()
      .from(SessionMessageTable)
      .where(
        and(
          eq(SessionMessageTable.session_id, event.data.parentID),
          gt(SessionMessageTable.seq, cursor),
          lt(SessionMessageTable.seq, copiedSeq + 1),
          // Terminal events for active projections stay on the parent, so forks copy only settled history.
          sql`${SessionMessageTable.type} != 'assistant' or json_extract(${SessionMessageTable.data}, '$.time.completed') is not null`,
          sql`${SessionMessageTable.type} != 'shell' or json_extract(${SessionMessageTable.data}, '$.status') != 'running'`,
          sql`${SessionMessageTable.type} != 'compaction' or json_extract(${SessionMessageTable.data}, '$.status') != 'running'`,
        ),
      )
      .orderBy(asc(SessionMessageTable.seq))
      .limit(ForkBatchSize)
      .all()
      .pipe(Effect.orDie)
    if (rows.length === 0) break

    const values: Array<typeof SessionMessageTable.$inferInsert> = []
    for (const row of rows) {
      let data = row.data
      let pair: { readonly candidateID: SessionMessage.ID; readonly summaryID: SessionMessage.ID } | undefined
      if (row.type === "compaction") {
        // Copy only a genuine legacy checkpoint or the exact published pair. A failed, unpublished, malformed
        // or retained-range-incomplete candidate is not authority and must not suppress child history.
        const eligible = yield* SessionHistory.eligibleCompactionRow(db, row)
        if (Option.isNone(eligible)) continue
        const message = eligible.value
        if (message.candidateID !== undefined) {
          const candidateID = forkedID(row.seq)
          const summaryID = forkedSummaryID(candidateID)
          pair = { candidateID, summaryID }
          data = { ...data, candidateID, summaryID, published: true }
        }
        if (data.metadata) {
          const { subagents: _, background: __, ...rest } = data.metadata
          const metadata: Record<string, unknown> = { ...rest }
          const keep = metadata.keepID
          if (Schema.is(SessionMessage.ID)(keep)) {
            const mapped = copiedIDs.get(keep)
            if (mapped) metadata.keepID = mapped
          }
          if (Object.keys(metadata).length > 0) data = { ...data, metadata }
          else {
            const { metadata: ___, ...remaining } = data
            data = remaining
          }
        }
      }
      const copy: typeof SessionMessageTable.$inferInsert = {
        id: forkedID(row.seq),
        session_id: event.data.sessionID,
        type: row.type,
        seq: row.seq,
        time_created: row.time_created,
        time_updated: row.time_updated,
        // Split parents' envelopes carry no content, so only unsplit parents' inline media moves here.
        data: media ? yield* SessionBlob.externalizeRow(data) : data,
      }
      if (pair) {
        // Fork allocates and claims the destination pair before its copied rows commit.
        yield* SessionCompactionIdentity.claimCandidate(db, event.data.sessionID, pair.candidateID)
        yield* SessionCompactionIdentity.claimSummary(db, event.data.sessionID, pair.candidateID, pair.summaryID)
      } else {
        // Ordinary fork rows bypass insertMessage, so the same reserved-identity guard is applied here.
        yield* SessionCompactionIdentity.assertUnreserved(db, copy.id)
      }
      values.push(copy)
      copiedIDs.set(row.id, copy.id)
    }
    yield* Effect.forEach(
      DatabaseBatch.insertBatches(SessionMessageTable, values),
      (batch) => db.insert(SessionMessageTable).values(batch).run().pipe(Effect.orDie),
      { discard: true },
    )
    yield* Effect.forEach(
      values,
      (value) =>
        SessionBlob.recordRefs(
          db,
          { sessionID: event.data.sessionID, messageID: value.id, seq: value.seq },
          value.data,
        ),
      { discard: true },
    )

    const assistantRows = rows.filter((row) => row.type === "assistant")
    if (assistantRows.length > 0) {
      const idMap = new Map(assistantRows.map((row) => [row.id, forkedID(row.seq)]))
      const storedParts = yield* Effect.forEach(DatabaseBatch.batches([...idMap.keys()], 1, 1), (ids) =>
        db
          .select()
          .from(SessionPartTable)
          .where(and(eq(SessionPartTable.session_id, event.data.parentID), inArray(SessionPartTable.message_id, ids)))
          .orderBy(asc(SessionPartTable.message_id), asc(SessionPartTable.ordinal))
          .all()
          .pipe(Effect.orDie),
      ).pipe(Effect.map((batches) => batches.flat()))
      const partValues: Array<typeof SessionPartTable.$inferInsert> = yield* Effect.forEach(storedParts, (part) =>
        Effect.gen(function* () {
          const data = media ? SessionBlob.split(part.data) : undefined
          if (data?.moved) yield* SessionBlob.save(data.blobs)
          return {
            message_id: idMap.get(part.message_id)!,
            session_id: event.data.sessionID,
            ordinal: part.ordinal,
            type: part.type,
            call_id: part.call_id,
            time_created: part.time_created,
            time_updated: part.time_updated,
            data: data?.data ?? part.data,
          }
        }),
      )
      yield* insertParts(db, partValues)
      // Split parents' envelopes carry no content, so the parts' refs are recorded for each forked message here.
      const partsByMessage = Map.groupBy(partValues, (part) => part.message_id)
      yield* Effect.forEach(
        assistantRows,
        (row) => {
          const messageID = idMap.get(row.id)!
          const content = (partsByMessage.get(messageID) ?? []).map((part) => part.data)
          return SessionBlob.recordRefs(db, { sessionID: event.data.sessionID, messageID, seq: row.seq }, { content })
        },
        { discard: true },
      )
    }

    cursor = rows.at(-1)!.seq
  }
  if (copiedSeq !== undefined) yield* Bus.reserveSequence(db, event.data.sessionID, copiedSeq)
  yield* repl.fork(db, event.data.parentID, event.data.sessionID, copiedSeq)
  if (event.data.instructions) {
    // The parent's state through the copied history keeps the fork's prompt identical to the parent's, so it reuses the
    // parent's prompt cache. Before the parent's last compaction that state is gone; the newest values then supersede
    // every copied notice instead.
    const epoch = copiedSeq === undefined ? undefined : yield* InstructionState.at(db, event.data.parentID, copiedSeq)
    yield* epoch
      ? InstructionState.initialize(db, event.data.sessionID, epoch.epochStart, epoch.initial, epoch)
      : InstructionState.initialize(
          db,
          event.data.sessionID,
          Math.max(event.durable.seq, (copiedSeq ?? -1) + 1),
          event.data.instructions,
        )
  }
})

/**
 * Reads `experimental.part_rows` from the Config in scope on every call. Part rows are on unless a config sets it to
 * false, which keeps the whole-message write path as an escape hatch; without a Config they are on.
 */
const partRowsEnabled = Effect.gen(function* () {
  const config = yield* Effect.serviceOption(Config.Service)
  if (Option.isNone(config)) return true
  return Config.latest(yield* config.value.entries(), "experimental")?.part_rows !== false
})

type MessageRow = typeof SessionMessageTable.$inferSelect
type PartRow = typeof SessionPartTable.$inferSelect
type Writes = Pick<
  SessionMessageUpdater.Adapter,
  | "getCurrentAssistant"
  | "getLatestAssistant"
  | "getAssistant"
  | "updateAssistant"
  | "appendAssistantPart"
  | "updateAssistantPart"
  | "replaceAssistantParts"
  | "updateShell"
  | "updateCompaction"
>

function run(db: DatabaseService, event: MessageEvent) {
  return Effect.gen(function* () {
    const latestTyped = <T extends "shell" | "compaction">(type: T, predicate: SQL) =>
      db
        .select()
        .from(SessionMessageTable)
        .where(
          and(eq(SessionMessageTable.session_id, event.data.sessionID), eq(SessionMessageTable.type, type), predicate),
        )
        .orderBy(desc(SessionMessageTable.seq))
        .limit(1)
        .get()
        .pipe(
          Effect.orDie,
          Effect.map((row) => {
            if (!row) return
            const message = SessionHistory.decodeMessageRowSync(row)
            return message.type === type ? (message as Extract<SessionMessage.Info, { readonly type: T }>) : undefined
          }),
        )
    const replaying = yield* Bus.Replay
    const writes = (yield* partRowsEnabled) ? partRowWrites(db, event) : messageWrites(db, event)
    const adapter: SessionMessageUpdater.Adapter = {
      ...writes,
      getAgent() {
        return db
          .select({ agent: SessionTable.agent })
          .from(SessionTable)
          .where(eq(SessionTable.id, event.data.sessionID))
          .get()
          .pipe(
            Effect.orDie,
            Effect.map((row) => row?.agent ?? undefined),
          )
      },
      getModel() {
        return db
          .select({ model: SessionTable.model })
          .from(SessionTable)
          .where(eq(SessionTable.id, event.data.sessionID))
          .get()
          .pipe(
            Effect.orDie,
            Effect.map((row) => (row?.model ? Schema.decodeUnknownSync(Model.Ref)(row.model) : undefined)),
          )
      },
      getLocation() {
        return db
          .select({
            directory: SessionTable.directory,
            workspaceID: SessionTable.workspace_id,
            projectID: SessionTable.project_id,
            subpath: SessionTable.path,
          })
          .from(SessionTable)
          .where(eq(SessionTable.id, event.data.sessionID))
          .get()
          .pipe(
            Effect.orDie,
            Effect.map((row) =>
              row
                ? {
                    location: {
                      directory: AbsolutePath.make(row.directory),
                      workspaceID: row.workspaceID ?? undefined,
                    },
                    projectID: row.projectID,
                    subpath: row.subpath === null ? undefined : RelativePath.make(row.subpath),
                  }
                : undefined,
            ),
          )
      },
      getShell: (shellID) =>
        latestTyped("shell", sql`json_extract(${SessionMessageTable.data}, '$.shellID') = ${shellID}`),
      getCompaction(candidateID) {
        return Effect.gen(function* () {
          const rows = yield* db
            .select()
            .from(SessionMessageTable)
            .where(
              and(
                eq(SessionMessageTable.session_id, event.data.sessionID),
                eq(SessionMessageTable.type, "compaction"),
                candidateID
                  ? eq(SessionMessageTable.id, candidateID)
                  : sql`json_extract(${SessionMessageTable.data}, '$.status') = 'running'`,
              ),
            )
            .orderBy(desc(SessionMessageTable.seq))
            .all()
            .pipe(Effect.orDie)
          for (const row of rows) {
            if (!candidateID) {
              const data = row.data as Record<string, unknown>
              // Only a genuine legacy running row may be settled by a no-ID event. An identity-bearing or
              // explicitly malformed row is not a legacy candidate even if decoding would drop a null marker.
              if (
                Object.prototype.hasOwnProperty.call(data, "candidateID") ||
                Object.prototype.hasOwnProperty.call(data, "summaryID") ||
                Object.prototype.hasOwnProperty.call(data, "published")
              )
                continue
            }
            const message = SessionHistory.decodeMessageRowSync(row)
            if (message.type === "compaction") return message
          }
          return undefined
        })
      },
      hasCompactionCandidate: (candidateID) => SessionCompactionIdentity.used(db, candidateID),
      updateCompaction: (compaction) =>
        Effect.gen(function* () {
          if (event.type === SessionEvent.Compaction.Ended.type) {
            const row = yield* db
              .select({ seq: SessionMessageTable.seq })
              .from(SessionMessageTable)
              .where(
                and(
                  eq(SessionMessageTable.session_id, event.data.sessionID),
                  eq(SessionMessageTable.id, compaction.id),
                  eq(SessionMessageTable.type, "compaction"),
                ),
              )
              .get()
              .pipe(Effect.orDie)
            if (!row) return yield* Effect.die(new Error("Compaction completion row is missing"))
            yield* validateCompactionMetadata(db, event, row.seq, replaying)
            if (event.data.candidateID !== undefined) {
              const identity = yield* SessionCompactionIdentity.find(db, event.data.candidateID)
              if (
                !identity ||
                identity.role !== "candidate" ||
                identity.session_id !== event.data.sessionID ||
                identity.candidate_id !== event.data.candidateID
              )
                return yield* Effect.die(new Error("Compaction completion has no reserved candidate identity"))
              if (event.data.summaryID === undefined || event.data.summaryID === event.data.candidateID)
                return yield* Effect.die(new Error("Compaction completion has no distinct summary identity"))
              yield* SessionCompactionIdentity.claimSummary(
                db,
                event.data.sessionID,
                event.data.candidateID,
                event.data.summaryID,
              )
            } else if (event.data.summaryID !== undefined) {
              return yield* Effect.die(new Error("Compaction summary identity requires a candidate"))
            }
          }
          if (event.type === SessionEvent.Compaction.Published.type) {
            if (
              event.data.candidateID === event.data.summaryID ||
              event.data.candidateID !== compaction.id ||
              compaction.candidateID !== event.data.candidateID ||
              compaction.summaryID !== event.data.summaryID
            )
              return yield* Effect.die(new Error("Compaction publication does not match the completed pair"))
            yield* SessionCompactionIdentity.pair(db, {
              sessionID: event.data.sessionID,
              candidateID: event.data.candidateID,
              summaryID: event.data.summaryID,
            })
            const row = yield* db
              .select({ seq: SessionMessageTable.seq })
              .from(SessionMessageTable)
              .where(
                and(
                  eq(SessionMessageTable.session_id, event.data.sessionID),
                  eq(SessionMessageTable.id, event.data.candidateID),
                  eq(SessionMessageTable.type, "compaction"),
                ),
              )
              .get()
              .pipe(Effect.orDie)
            if (!row) return yield* Effect.die(new Error("Compaction publication row is missing"))
            const metadata = isRecord(compaction.metadata) ? compaction.metadata : undefined
            const unproven = metadata?.checkpointEvidence === SessionHistory.UNPROVEN_LEGACY_EVIDENCE
            // A live publication may never promote an evidence-unproven checkpoint. The exact historical
            // Published event may still be consumed during replay, but it remains nonauthoritative.
            if (unproven && !replaying)
              return yield* Effect.die(new Error("Compaction publication has no usable retained-range evidence"))
            if (
              !unproven &&
              !(yield* SessionHistory.retainedRangeEligible(db, event.data.sessionID, row.seq, metadata))
            )
              return yield* Effect.die(new Error("Compaction publication has no usable retained-range evidence"))
          }
          yield* assertUpdateAllowed(db, event, compaction.id, compaction.type)
          yield* writes.updateCompaction(compaction)
        }),
      appendMessage: (message) => insertMessage(db, event, message),
    }
    const evidence = event.type === SessionEvent.Compaction.Ended.type ? endedEvidence(event) : "none"
    const unproven =
      event.type === SessionEvent.Compaction.Ended.type &&
      evidence === "none" &&
      (event.data.candidateID !== undefined || replaying)
    const effective =
      unproven && event.type === SessionEvent.Compaction.Ended.type
        ? {
            ...event,
            metadata: {
              ...(event.metadata ?? {}),
              checkpointEvidence: SessionHistory.UNPROVEN_LEGACY_EVIDENCE,
            },
          }
        : event
    yield* SessionMessageUpdater.update(adapter, effective)
  })
}

/** Assistant reads shared by both write paths; `decode` decides whether part rows are folded into `content`. */
function assistantReads(
  db: DatabaseService,
  event: MessageEvent,
  decode: (row: MessageRow) => Effect.Effect<SessionMessage.Info>,
): Pick<Writes, "getCurrentAssistant" | "getLatestAssistant" | "getAssistant"> {
  const latest = Effect.gen(function* () {
    const row = yield* db
      .select()
      .from(SessionMessageTable)
      .where(and(eq(SessionMessageTable.session_id, event.data.sessionID), eq(SessionMessageTable.type, "assistant")))
      .orderBy(desc(SessionMessageTable.seq))
      .limit(1)
      .get()
      .pipe(Effect.orDie)
    if (!row) return
    const message = yield* decode(row)
    return message.type === "assistant" ? message : undefined
  })
  return {
    getCurrentAssistant() {
      // A newer step supersedes stale incomplete rows; never resume an older assistant projection.
      return latest.pipe(Effect.map((message) => (message && !message.time.completed ? message : undefined)))
    },
    getLatestAssistant() {
      return latest
    },
    getAssistant(messageID) {
      return Effect.gen(function* () {
        const row = yield* db
          .select()
          .from(SessionMessageTable)
          .where(
            and(
              eq(SessionMessageTable.id, messageID),
              eq(SessionMessageTable.session_id, event.data.sessionID),
              eq(SessionMessageTable.type, "assistant"),
            ),
          )
          .get()
          .pipe(Effect.orDie)
        if (!row) return
        const message = yield* decode(row)
        return message.type === "assistant" ? message : undefined
      })
    },
  }
}

/**
 * The write path with `experimental.part_rows: false`, unchanged from before part rows were written: every assistant
 * event rewrites the whole message. A message whose parts already live in session_part (written with the flag on,
 * or by a newer release) is written into those rows, and its row keeps an empty envelope.
 */
function messageWrites(db: DatabaseService, event: MessageEvent): Writes {
  const partRows = (messageID: SessionMessage.ID) =>
    db
      .select()
      .from(SessionPartTable)
      .where(eq(SessionPartTable.message_id, messageID))
      .orderBy(asc(SessionPartTable.ordinal))
      .all()
      .pipe(Effect.orDie)
  // Writes `content` over a message's existing part rows, touching only the rows that changed.
  const writeParts = Effect.fnUntraced(function* (
    messageID: SessionMessage.ID,
    existing: ReadonlyArray<PartRow>,
    content: ReadonlyArray<SessionPartData>,
  ) {
    let next = (existing.at(-1)?.ordinal ?? -1) + 1
    for (const [index, part] of content.entries()) {
      const current = existing[index]
      if (current === undefined)
        yield* db
          .insert(SessionPartTable)
          .values(partRow(event.data.sessionID, messageID, next++, part, event.created))
          .run()
          .pipe(Effect.orDie)
      else if (JSON.stringify(current.data) !== JSON.stringify(part))
        yield* db
          .update(SessionPartTable)
          .set({
            type: part.type,
            call_id: part.type === "tool" ? part.id : null,
            data: part,
            time_updated: event.created,
          })
          .where(and(eq(SessionPartTable.message_id, messageID), eq(SessionPartTable.ordinal, current.ordinal)))
          .run()
          .pipe(Effect.orDie)
    }
    const stale = existing.slice(content.length).map((part) => part.ordinal)
    if (stale.length > 0)
      yield* db
        .delete(SessionPartTable)
        .where(and(eq(SessionPartTable.message_id, messageID), inArray(SessionPartTable.ordinal, stale)))
        .run()
        .pipe(Effect.orDie)
  })
  const updateMessage = Effect.fnUntraced(function* (message: SessionMessage.Info) {
    yield* assertUpdateAllowed(db, event, message.id, message.type)
    const stored = yield* SessionBlob.externalize(message)
    const { id: _, type, ...data } = encodeStored(stored)
    const parts = message.type === "assistant" && "content" in data ? yield* partRows(message.id) : []
    const updated = yield* db
      .update(SessionMessageTable)
      .set({
        type,
        time_created: DateTime.toEpochMillis(message.time.created),
        data: parts.length > 0 && "content" in data ? { ...data, content: [] } : data,
      })
      .where(
        and(
          eq(SessionMessageTable.id, message.id),
          eq(SessionMessageTable.session_id, event.data.sessionID),
          eq(SessionMessageTable.type, message.type),
        ),
      )
      .returning({ seq: SessionMessageTable.seq })
      .get()
      .pipe(Effect.orDie)
    if (!updated) return
    if (parts.length > 0 && "content" in data) yield* writeParts(message.id, parts, data.content)
    const owner = { sessionID: event.data.sessionID, messageID: message.id, seq: updated.seq }
    // Most updates only carry existing refs forward; a content rewrite may also drop some. `externalize` returns
    // the same message when it extracted nothing, so streaming updates skip the ref tables entirely.
    if (event.type === SessionEvent.MessageContentUpdated.type) yield* SessionBlob.syncRefs(db, owner, data)
    else if (stored !== message) yield* SessionBlob.recordRefs(db, owner, data)
  })
  const reads = assistantReads(db, event, (row) =>
    SessionHistory.withParts(db, [row]).pipe(
      Effect.map(([withParts = row]) => SessionHistory.decodeMessageRowSync(withParts)),
    ),
  )
  const editAssistant = (
    messageID: SessionMessage.ID,
    recipe: (draft: WritableDraft<SessionMessage.Assistant>) => void,
  ) =>
    Effect.gen(function* () {
      const assistant = yield* reads.getAssistant(messageID)
      if (!assistant) return
      yield* updateMessage(produce(assistant, recipe))
    })
  return {
    ...reads,
    updateAssistant: updateMessage,
    updateShell: updateMessage,
    updateCompaction: updateMessage,
    appendAssistantPart: (messageID, part) =>
      editAssistant(messageID, (draft) => {
        draft.content.push(castDraft(part))
      }),
    updateAssistantPart: (messageID, match, recipe) =>
      editAssistant(messageID, (draft) => {
        const found = draft.content.findLast(
          (
            item,
          ): item is WritableDraft<Extract<SessionMessage.AssistantContent, { readonly type: typeof match.type }>> =>
            item.type === match.type &&
            (match.callID === undefined || (item.type === "tool" && item.id === match.callID)) &&
            (!match.incompleteReasoning || (item.type === "reasoning" && !item.time?.completed)),
        )
        if (found) recipe(found)
      }),
    replaceAssistantParts: (messageID, parts) =>
      editAssistant(messageID, (draft) => {
        draft.content = castDraft([...parts])
      }),
  }
}

/** The default write path: each assistant part is its own session_part row. */
function partRowWrites(db: DatabaseService, event: MessageEvent): Writes {
  /**
   * The only place a legacy inline assistant row moves to session_part, called right before its parts are written.
   * `carry: false` drops the inline parts instead of copying them, for a write that replaces them all. Returns the
   * owner the message's part refs belong to.
   */
  const prepareAssistantParts = Effect.fnUntraced(function* (messageID: SessionMessage.ID, carry: boolean) {
    const row = yield* db
      .select({
        id: SessionMessageTable.id,
        seq: SessionMessageTable.seq,
        inlineCount: sql<number>`json_array_length(${SessionMessageTable.data}, '$.content')`,
      })
      .from(SessionMessageTable)
      .where(
        and(
          eq(SessionMessageTable.id, messageID),
          eq(SessionMessageTable.session_id, event.data.sessionID),
          eq(SessionMessageTable.type, "assistant"),
        ),
      )
      .get()
      .pipe(Effect.orDie)
    if (!row) return
    const full =
      row.inlineCount > 0
        ? yield* db
            .select()
            .from(SessionMessageTable)
            .where(eq(SessionMessageTable.id, messageID))
            .get()
            .pipe(Effect.orDie)
        : undefined
    const message = full ? SessionHistory.decodeMessageRowSync(full) : undefined
    if (full && message?.type === "assistant") {
      if (carry) {
        // An older build that wrote inline content while part rows existed leaves both shapes on one message.
        // Keep the rows and append the inline parts after them, so a downgrade and re-upgrade loses nothing.
        const last = yield* db
          .select({ ordinal: sql<number | null>`max(${SessionPartTable.ordinal})` })
          .from(SessionPartTable)
          .where(eq(SessionPartTable.message_id, messageID))
          .get()
          .pipe(Effect.orDie)
        const first = (last?.ordinal ?? -1) + 1
        const partRows = message.content.map((part, index) =>
          partRow(
            event.data.sessionID,
            messageID,
            first + index,
            SessionHistory.encodePart(part),
            event.created,
            full.time_created,
          ),
        )
        yield* insertParts(db, partRows)
      }
      const { id: _, type: __, ...data } = encodeMessage({ ...message, content: [] })
      yield* db
        .update(SessionMessageTable)
        .set({ data })
        .where(and(eq(SessionMessageTable.id, messageID), eq(SessionMessageTable.session_id, event.data.sessionID)))
        .run()
        .pipe(Effect.orDie)
    }
    return { sessionID: event.data.sessionID, messageID, seq: row.seq } satisfies SessionBlob.Owner
  })
  // Assistant content is written only by the part methods below, which also record its blob refs. Envelope updates
  // keep whatever content the row already holds: inline for a legacy row that was never split, [] once it was.
  // json_extract rather than `->`, which the system SQLite on macOS 12 (3.37) can't parse.
  const updateMessage = (message: SessionMessage.Info) =>
    Effect.gen(function* () {
      yield* assertUpdateAllowed(db, event, message.id, message.type)
      const {
        id: _,
        type: __,
        ...data
      } = encodeMessage(message.type === "assistant" ? { ...message, content: [] } : message)
      yield* db
        .update(SessionMessageTable)
        .set({
          ...(event.type === SessionEvent.Step.Started.type
            ? { time_created: DateTime.toEpochMillis(message.time.created) }
            : {}),
          data:
            message.type === "assistant"
              ? sql`json_set(${JSON.stringify(data)}, '$.content', json(coalesce(json_extract(${SessionMessageTable.data}, '$.content'), '[]')))`
              : data,
        })
        .where(
          and(
            eq(SessionMessageTable.id, message.id),
            eq(SessionMessageTable.session_id, event.data.sessionID),
            eq(SessionMessageTable.type, message.type),
          ),
        )
        .run()
        .pipe(Effect.orDie)
    })
  const reads = assistantReads(db, event, (row) => Effect.sync(() => SessionHistory.decodeMessageRowSync(row)))
  return {
    ...reads,
    appendAssistantPart(messageID, part) {
      return Effect.gen(function* () {
        const owner = yield* prepareAssistantParts(messageID, true)
        if (!owner) return
        const data = SessionHistory.encodePart(yield* SessionBlob.externalizePart(part))
        const next = yield* db
          .select({ ordinal: sql<number>`coalesce(max(${SessionPartTable.ordinal}) + 1, 0)` })
          .from(SessionPartTable)
          .where(eq(SessionPartTable.message_id, messageID))
          .get()
          .pipe(Effect.orDie)
        yield* db
          .insert(SessionPartTable)
          .values(partRow(event.data.sessionID, messageID, next?.ordinal ?? 0, data, event.created))
          .run()
          .pipe(Effect.orDie)
        yield* SessionBlob.recordRefs(db, owner, { content: [data] })
      })
    },
    updateAssistantPart(messageID, match, recipe) {
      return Effect.gen(function* () {
        const owner = yield* prepareAssistantParts(messageID, true)
        if (!owner) return
        const row = yield* db
          .select()
          .from(SessionPartTable)
          .where(
            and(
              eq(SessionPartTable.message_id, messageID),
              eq(SessionPartTable.session_id, event.data.sessionID),
              eq(SessionPartTable.type, match.type),
              match.callID !== undefined ? eq(SessionPartTable.call_id, match.callID) : undefined,
              match.incompleteReasoning
                ? sql`json_extract(${SessionPartTable.data}, '$.time.completed') is null`
                : undefined,
            ),
          )
          .orderBy(desc(SessionPartTable.ordinal))
          .limit(1)
          .get()
          .pipe(Effect.orDie)
        if (!row) return

        const current = SessionHistory.decodePartRowSync(row) as Extract<
          SessionMessage.AssistantContent,
          { readonly type: typeof match.type }
        >
        const updated = produce(current, recipe)
        if (updated === current) return
        // `externalizePart` returns the same part when it moved nothing, so streaming updates skip the ref tables.
        const stored = yield* SessionBlob.externalizePart(updated)
        const data = SessionHistory.encodePart(stored)
        yield* db
          .update(SessionPartTable)
          .set({ data, time_updated: event.created })
          .where(and(eq(SessionPartTable.message_id, messageID), eq(SessionPartTable.ordinal, row.ordinal)))
          .run()
          .pipe(Effect.orDie)
        if (stored !== updated) yield* SessionBlob.recordRefs(db, owner, { content: [data] })
      })
    },
    replaceAssistantParts(messageID, parts) {
      return Effect.gen(function* () {
        const owner = yield* prepareAssistantParts(messageID, false)
        if (!owner) return
        yield* db.delete(SessionPartTable).where(eq(SessionPartTable.message_id, messageID)).run().pipe(Effect.orDie)
        const stored = yield* Effect.forEach(parts, (part) => SessionBlob.externalizePart(part))
        const partRows = stored.map((part, ordinal) =>
          partRow(event.data.sessionID, messageID, ordinal, SessionHistory.encodePart(part), event.created),
        )
        yield* insertParts(db, partRows)
        // A content rewrite may drop media, so refs the new parts no longer name are released.
        yield* SessionBlob.syncRefs(db, owner, { content: partRows.map((part) => part.data) })
      })
    },
    updateAssistant: updateMessage,
    updateShell: updateMessage,
    updateCompaction: updateMessage,
  }
}

const encodeStored = (message: SessionMessage.Info | SessionStored.User) =>
  message.type === "user" ? encodeStoredUser(message) : encodeMessage(message)

const insertMessage = Effect.fnUntraced(function* (
  db: DatabaseService,
  event: SessionEvent.DurableEvent,
  message: SessionMessage.Info | SessionStored.User,
) {
  if (
    event.type === SessionEvent.Compaction.Started.type &&
    event.data.candidateID !== undefined &&
    message.type === "compaction" &&
    message.candidateID === event.data.candidateID &&
    message.id === event.data.candidateID
  ) {
    // Started claims its candidate and inserts its row in the same projection transaction.
    yield* SessionCompactionIdentity.claimCandidate(db, event.data.sessionID, event.data.candidateID)
  } else {
    // A reserved identity may not become an ordinary message or a second compaction row.
    yield* SessionCompactionIdentity.assertUnreserved(db, message.id)
  }
  const stored = yield* SessionBlob.externalize(message)
  const { id: _, type, ...data } = encodeStored(stored)
  const timeCreated = DateTime.toEpochMillis(message.time.created)
  // Assistant content goes to session_part rows; the message row keeps an empty envelope.
  const parts = stored.type === "assistant" ? stored.content : []
  yield* db
    .insert(SessionMessageTable)
    .values({
      id: message.id,
      session_id: event.data.sessionID,
      type,
      seq: event.durable.seq,
      time_created: timeCreated,
      data: "content" in data && parts.length > 0 ? { ...data, content: [] } : data,
    })
    .run()
    .pipe(Effect.orDie)
  const partRows = parts.map((part, ordinal) =>
    partRow(event.data.sessionID, message.id, ordinal, SessionHistory.encodePart(part), event.created, timeCreated),
  )
  yield* insertParts(db, partRows)
  yield* SessionBlob.recordRefs(
    db,
    { sessionID: event.data.sessionID, messageID: message.id, seq: event.durable.seq },
    data,
  )
})

type Terminal = {
  outcome: NonNullable<SessionSchema.Info["outcome"]>
  time: number
}

/** The newest terminal message, which owns the session summary. */
function latestTerminal(db: DatabaseService, sessionID: SessionSchema.ID) {
  return db
    .select({
      outcome: sql<NonNullable<SessionSchema.Info["outcome"]>>`json_extract(${SessionMessageTable.data}, '$.outcome')`,
      time: SessionMessageTable.time_created,
    })
    .from(SessionMessageTable)
    .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.type, "idle")))
    .orderBy(desc(SessionMessageTable.seq))
    .limit(1)
    .get()
    .pipe(Effect.orDie)
}

/**
 * Summary columns derived from the newest surviving terminal message. A
 * committed revert removes terminal messages, so the summary has to follow
 * the newest one left instead of keeping the outcome it reverted away.
 */
function terminalSummary(terminal: Terminal | undefined, advance: boolean) {
  // A start after the last terminal is an execution still running, which a revert commit can land during.
  const running = sql`${SessionTable.time_busy} > coalesce(${SessionTable.time_idle}, -1)`
  if (!terminal)
    return {
      idle_outcome: null,
      time_idle: null,
      time_busy: sql`case when ${running} then ${SessionTable.time_busy} else null end`,
    }
  return {
    idle_outcome: terminal.outcome,
    // Unread uses a strict timestamp comparison, so a new terminal must advance even within one millisecond.
    time_idle: advance
      ? sql`max(${terminal.time}, coalesce(${SessionTable.time_idle} + 1, ${terminal.time}))`
      : terminal.time,
    // Otherwise a start after the newest terminal belonged to an execution whose messages no longer survive.
    time_busy: sql`case when ${running} then ${SessionTable.time_busy} else min(coalesce(${SessionTable.time_busy}, ${terminal.time}), ${terminal.time}) end`,
  }
}

function projectIdle(
  db: DatabaseService,
  event:
    | typeof SessionEvent.Execution.Succeeded.Type
    | typeof SessionEvent.Execution.Failed.Type
    | typeof SessionEvent.Execution.Interrupted.Type,
) {
  return Effect.gen(function* () {
    yield* run(db, event)
    if (event.type === SessionEvent.Execution.Interrupted.type && event.data.reason === "shutdown") return
    const terminal = yield* latestTerminal(db, event.data.sessionID)
    yield* setIdle(db, event.data.sessionID, terminal)
  })
}

export function setIdle(db: DatabaseService, sessionID: SessionSchema.ID, terminal: Terminal | undefined) {
  return setSession(db, sessionID, {
    ...terminalSummary(terminal, true),
    time_updated: sql`${SessionTable.time_updated}`,
  })
}

const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const repl = yield* CodeModeRepl.Service
    // Sessions whose ownership came from the directory's previous resolution
    // follow its new identity. Location, transcript, instructions, and recency
    // are untouched: the session did not move, its directory got identified.
    yield* bus.project(Worktree.Event.Resolved, (event) =>
      Effect.gen(function* () {
        const candidates = [
          ...new Set(
            [event.data.previous, Project.ID.global, ...(event.data.adopted ?? [])].filter(
              (id) => id !== event.data.projectID,
            ),
          ),
        ]
        if (candidates.length === 0) return
        const rows = yield* db
          .select({
            id: SessionTable.id,
            directory: SessionTable.directory,
            projectID: SessionTable.project_id,
            canonical: ProjectTable.worktree,
          })
          .from(SessionTable)
          .innerJoin(ProjectTable, eq(SessionTable.project_id, ProjectTable.id))
          .where(
            and(
              inArray(SessionTable.project_id, candidates),
              isNull(SessionTable.workspace_id),
              or(
                event.data.adopted?.length ? inArray(SessionTable.project_id, event.data.adopted) : undefined,
                and(
                  gte(SessionTable.directory, event.data.directory),
                  lte(SessionTable.directory, AbsolutePath.make(event.data.directory + "\uffff")),
                ),
              ),
            ),
          )
          .all()
          .pipe(Effect.orDie)
        yield* Effect.forEach(
          rows,
          (row) => {
            const directory = event.data.adopted?.includes(row.projectID)
              ? row.canonical
              : AbsolutePath.make(path.resolve(row.directory))
            if (!FSUtil.contains(event.data.directory, directory)) return Effect.void
            return setSession(db, row.id, {
              project_id: event.data.projectID,
              path: RelativePath.make(path.relative(event.data.directory, directory).replaceAll("\\", "/")),
              // Self-assignment suppresses the column's $onUpdate: adoption is not activity.
              time_updated: sql`${SessionTable.time_updated}`,
            })
          },
          { discard: true },
        )
        // Automations follow the same way, or every run fails because its session moved to another project.
        const automations = yield* db
          .select({ id: AutomationTable.id, directory: AutomationTable.directory })
          .from(AutomationTable)
          .where(
            and(
              inArray(AutomationTable.project_id, candidates),
              gte(AutomationTable.directory, event.data.directory),
              lte(AutomationTable.directory, event.data.directory + "\uffff"),
            ),
          )
          .all()
          .pipe(Effect.orDie)
        const moved = automations
          .filter((row) => FSUtil.contains(event.data.directory, path.resolve(row.directory)))
          .map((row) => row.id)
        if (moved.length === 0) return
        yield* db
          .update(AutomationTable)
          .set({ project_id: event.data.projectID, time_updated: sql`${AutomationTable.time_updated}` })
          .where(inArray(AutomationTable.id, moved))
          .run()
          .pipe(Effect.orDie)
      }),
    )
    yield* Effect.forEach(
      SessionEvent.DurableDefinitions,
      (definition) => bus.project(definition, (event) => projectSession(db, repl, event)),
      { discard: true },
    )
    yield* bus.subscribe([SessionEvent.Step.Ended, SessionEvent.Step.Failed, SessionEvent.UsageRecorded]).pipe(
      Stream.runForEach((event) => {
        if (
          event.type === SessionEvent.Step.Failed.type &&
          (event.data.cost === undefined || event.data.tokens === undefined)
        )
          return Effect.void
        return publishSessionUsage(db, bus, event.data.sessionID)
      }),
      Effect.forkScoped({ startImmediately: true }),
    )
  }),
)

function projectSession(
  db: DatabaseService,
  repl: CodeModeRepl.Interface,
  event: SessionEvent.DurableEvent,
): Effect.Effect<void> {
  switch (event.type) {
    case SessionEvent.Created.type:
      return Effect.gen(function* () {
        const stored = yield* db
          .insert(SessionTable)
          .values({
            id: event.data.sessionID,
            project_id: event.data.projectID,
            workspace_id: event.data.location.workspaceID ?? null,
            parent_id: event.data.parentID,
            slug: event.data.slug,
            directory: event.data.location.directory,
            path: event.data.subpath,
            title: event.data.title,
            agent: event.data.agent,
            model: event.data.model,
            metadata: SessionCwdStore.writeStored(event.data.metadata, undefined),
            permission: event.data.permissions,
            version: event.data.version,
            time_created: event.created,
            time_updated: event.created,
          })
          .onConflictDoNothing()
          .returning({ sessionID: SessionTable.id })
          .get()
          .pipe(Effect.orDie)
        if (!stored) return yield* Effect.die(new SessionAlreadyProjected())
      })
    case SessionEvent.Moved.type:
      return Effect.gen(function* () {
        yield* run(db, event)
        yield* setSession(db, event.data.sessionID, {
          directory: event.data.location.directory,
          path: event.data.subpath,
          ...(event.data.projectID ? { project_id: event.data.projectID } : {}),
          workspace_id: event.data.location.workspaceID ?? null,
          time_updated: event.created,
        })
      })
    case SessionEvent.Deleted.type:
      return Effect.gen(function* () {
        yield* SessionBlob.releaseSession(db, event.data.sessionID)
        yield* repl.releaseSession(db, event.data.sessionID)
        yield* db.delete(SessionTable).where(eq(SessionTable.id, event.data.sessionID)).run().pipe(Effect.orDie)
      })
    case SessionEvent.AgentSelected.type:
      return Effect.gen(function* () {
        yield* run(db, event)
        yield* setSession(db, event.data.sessionID, { agent: event.data.agent, time_updated: event.created })
      })
    case SessionEvent.ModelSelected.type:
      return Effect.gen(function* () {
        yield* run(db, event)
        yield* setSession(db, event.data.sessionID, { model: event.data.model, time_updated: event.created })
      })
    case SessionEvent.Renamed.type:
      return setSession(db, event.data.sessionID, { title: event.data.title, time_updated: event.created })
    case SessionEvent.MetadataUpdated.type:
      return Effect.gen(function* () {
        const existing = yield* SessionCwdStore.read(db, event.data.sessionID)
        yield* setSession(db, event.data.sessionID, {
          metadata: SessionCwdStore.writeStored(event.data.metadata, existing),
          time_updated: event.created,
        })
      })
    case SessionEvent.Permissions.type:
      return setSession(db, event.data.sessionID, { permission: event.data.permissions, time_updated: event.created })
    case SessionEvent.Viewed.type: {
      const idle = event.data.idle
      return setSession(db, event.data.sessionID, {
        // Monotone watermark: a duplicate or stale view never regresses, and a terminal event
        // committing after the viewer's observation keeps the newer idle transition unread.
        time_viewed: sql`max(${idle}, coalesce(${SessionTable.time_viewed}, ${idle}))`,
        time_updated: sql`${SessionTable.time_updated}`,
      })
    }
    case SessionEvent.Archived.type:
      return setSession(db, event.data.sessionID, { time_archived: event.created, time_updated: event.created })
    case SessionEvent.Unarchived.type:
      return setSession(db, event.data.sessionID, { time_archived: null, time_updated: event.created })
    case SessionEvent.UsageRecorded.type:
      return applyUsage(db, event.data.sessionID, event.data)
    case SessionEvent.Forked.type:
      return projectFork(db, repl, event)
    case SessionEvent.InboxDelivered.type:
      return Effect.gen(function* () {
        const input = yield* SessionInbox.projectDelivered(db, {
          id: event.data.inboxID,
          sessionID: event.data.sessionID,
        })
        const time = { created: DateTime.makeUnsafe(event.created) }
        if (input.type === "user")
          yield* insertMessage(db, event, {
            id: input.id,
            type: "user",
            metadata: input.payload.metadata,
            text: input.payload.text,
            files: input.payload.files,
            agents: input.payload.agents,
            skills: input.payload.skills,
            time,
          })
        if (input.type === "synthetic")
          yield* insertMessage(db, event, {
            id: input.id,
            type: "synthetic",
            text: input.payload.text,
            description: input.payload.description,
            metadata: input.payload.metadata,
            time,
          })
      })
    case SessionEvent.InboxEnqueued.type:
      return Effect.gen(function* () {
        yield* SessionInbox.projectAdmitted(db, {
          enqueuedSeq: event.durable.seq,
          id: event.data.inboxID,
          sessionID: event.data.sessionID,
          item: event.data.item,
          timeCreated: event.created,
        })
        yield* touch(db, event)
      })
    case SessionEvent.InboxCancelled.type:
      return SessionInbox.projectCancelled(db, {
        id: event.data.inboxID,
        sessionID: event.data.sessionID,
      })
    case SessionEvent.InboxDeliveryChanged.type:
      return SessionInbox.projectDeliveryChanged(db, {
        id: event.data.inboxID,
        sessionID: event.data.sessionID,
        delivery: event.data.delivery,
      })
    case SessionEvent.Execution.Started.type:
      return setSession(db, event.data.sessionID, {
        time_busy: event.created,
        time_updated: sql`${SessionTable.time_updated}`,
      })
    case SessionEvent.Execution.Succeeded.type:
    case SessionEvent.Execution.Failed.type:
    case SessionEvent.Execution.Interrupted.type:
      return projectIdle(db, event)
    case SessionEvent.InstructionsUpdated.type:
      return Effect.gen(function* () {
        yield* run(db, event)
        yield* InstructionState.apply(db, event.data.sessionID, event.durable.seq, event.data.delta)
      })
    case SessionEvent.Step.Started.type:
      return Effect.gen(function* () {
        yield* run(db, event)
        yield* touch(db, event)
      })
    case SessionEvent.Step.Ended.type:
      return Effect.gen(function* () {
        yield* run(db, event)
        yield* applyUsage(db, event.data.sessionID, event.data, event.created)
      })
    case SessionEvent.Step.Failed.type:
      return Effect.gen(function* () {
        yield* run(db, event)
        if (event.data.cost !== undefined && event.data.tokens !== undefined)
          yield* applyUsage(
            db,
            event.data.sessionID,
            { cost: event.data.cost, tokens: event.data.tokens },
            event.created,
          )
        else yield* touch(db, event)
      })
    case SessionEvent.Compaction.Ended.type:
      return Effect.gen(function* () {
        const replaying = yield* Bus.Replay
        if (event.data.candidateID === undefined) {
          if (event.data.summaryID !== undefined)
            return yield* Effect.die(new Error("Compaction summary identity requires a candidate"))
          if (!SessionHistory.isUsableCompactionContent({ text: event.data.text, native: event.data.native }))
            return yield* Effect.die(new Error("Compaction completion has no usable summary content"))
          const legacy = yield* db
            .select({ seq: SessionMessageTable.seq })
            .from(SessionMessageTable)
            .where(
              and(
                eq(SessionMessageTable.session_id, event.data.sessionID),
                eq(SessionMessageTable.type, "compaction"),
                sql`json_type(${SessionMessageTable.data}, '$.status') = 'running'`,
                sql`json_type(${SessionMessageTable.data}, '$.candidateID') is null`,
                sql`json_type(${SessionMessageTable.data}, '$.summaryID') is null`,
                sql`json_type(${SessionMessageTable.data}, '$.published') is null`,
              ),
            )
            .orderBy(desc(SessionMessageTable.seq))
            .limit(1)
            .get()
            .pipe(Effect.orDie)
          yield* validateCompactionMetadata(db, event, legacy?.seq ?? event.durable.seq, replaying)
        }
        const evidence = endedEvidence(event)
        yield* run(db, event)
        // A candidate-bearing Ended is preparation only. A genuine legacy completion is terminal, but an
        // old event-only replay without retained-range evidence is not allowed to promote its cutoff.
        if (event.data.candidateID === undefined && (!replaying || evidence !== "none"))
          yield* InstructionState.advanceEpoch(db, event.data.sessionID, event.durable.seq)
      })
    case SessionEvent.Compaction.Published.type:
      return Effect.gen(function* () {
        yield* run(db, event)
        const row = yield* db
          .select({ data: SessionMessageTable.data })
          .from(SessionMessageTable)
          .where(
            and(
              eq(SessionMessageTable.session_id, event.data.sessionID),
              eq(SessionMessageTable.id, event.data.candidateID),
              eq(SessionMessageTable.type, "compaction"),
            ),
          )
          .get()
          .pipe(Effect.orDie)
        const metadata = row && isRecord(row.data) && isRecord(row.data.metadata) ? row.data.metadata : undefined
        // The historical evidence-unproven pair records consumption without establishing authority.
        if ((yield* Bus.Replay) && metadata?.checkpointEvidence === SessionHistory.UNPROVEN_LEGACY_EVIDENCE) return
        yield* InstructionState.advanceEpoch(db, event.data.sessionID, event.durable.seq)
      })
    case SessionEvent.RevertEvent.Staged.type:
      repl.forget(event.data.sessionID)
      return setSession(db, event.data.sessionID, { revert: event.data.revert, time_updated: event.created })
    case SessionEvent.RevertEvent.Cleared.type:
      repl.forget(event.data.sessionID)
      return setSession(db, event.data.sessionID, { revert: null, time_updated: event.created })
    case SessionEvent.RevertEvent.Committed.type:
      return Effect.gen(function* () {
        const boundary = yield* db
          .select({ seq: SessionMessageTable.seq })
          .from(SessionMessageTable)
          .where(
            and(eq(SessionMessageTable.session_id, event.data.sessionID), eq(SessionMessageTable.id, event.data.to)),
          )
          .get()
          .pipe(Effect.orDie)
        if (!boundary) return yield* Effect.die(new Error(`Revert boundary message not found: ${event.data.to}`))
        yield* db
          .delete(SessionMessageTable)
          .where(
            and(eq(SessionMessageTable.session_id, event.data.sessionID), gte(SessionMessageTable.seq, boundary.seq)),
          )
          .run()
          .pipe(Effect.orDie)
        yield* db
          .delete(SessionInboxTable)
          .where(
            and(
              eq(SessionInboxTable.session_id, event.data.sessionID),
              gte(SessionInboxTable.enqueued_seq, boundary.seq),
            ),
          )
          .run()
          .pipe(Effect.orDie)
        // The boundary took the terminal messages with it, so the summary follows the newest one left.
        const terminal = yield* latestTerminal(db, event.data.sessionID)
        // The discarded history takes its owed drains with it; new work rings again.
        yield* setSession(db, event.data.sessionID, {
          ...terminalSummary(terminal, false),
          revert: null,
          doorbell: false,
          time_updated: event.created,
        })
        yield* InstructionState.rewind(db, event.data.sessionID, boundary.seq)
        yield* SessionBlob.releaseFrom(db, event.data.sessionID, boundary.seq)
        yield* repl.releaseFrom(db, event.data.sessionID, boundary.seq)
      })
    case SessionEvent.MessageContentUpdated.type:
    case SessionEvent.Synthetic.type:
    case SessionEvent.Skill.Activated.type:
    case SessionEvent.Shell.Started.type:
    case SessionEvent.Shell.Ended.type:
    case SessionEvent.Step.FirstToken.type:
    case SessionEvent.Step.Streamed.type:
    case SessionEvent.Text.Started.type:
    case SessionEvent.Text.Ended.type:
    case SessionEvent.Tool.Input.Started.type:
    case SessionEvent.Tool.Input.Ended.type:
    case SessionEvent.Tool.Called.type:
    case SessionEvent.Tool.Durable.type:
    case SessionEvent.Tool.Success.type:
    case SessionEvent.Tool.Failed.type:
    case SessionEvent.Reasoning.Started.type:
    case SessionEvent.Reasoning.Ended.type:
    case SessionEvent.RetryScheduled.type:
    case SessionEvent.Compaction.Started.type:
    case SessionEvent.Compaction.Failed.type:
      return run(db, event)
    default: {
      const exhaustive: never = event
      return exhaustive
    }
  }
}

export const node = makeGlobalNode({
  name: "session-projector",
  layer,
  deps: [Bus.node, Database.node, CodeModeRepl.node],
})
