import { and, asc, desc, eq, gte, inArray, lt, or, sql } from "drizzle-orm"
import { Message } from "@opencode/ai/effect"
import { Effect, Option, Schema, SchemaGetter } from "effect"
import type { Credential } from "@opencode/schema/credential"
import type { Model } from "@opencode/schema/model"
import { SessionLegacy } from "@opencode/schema/session-legacy"
import { isRecord } from "@opencode/util/record"
import { Database } from "../database/database.js"
import { DatabaseBatch } from "../database/batch.js"
import { MessageDecodeError } from "./error.js"
import { SessionMessage } from "./message.js"
import type { SessionSchema } from "./schema.js"
import { Instructions } from "../instructions/index.js"
import { InstructionState } from "./instruction-state.js"
import { SessionBlob } from "./blob.js"
import { SessionRecentText } from "./recent-text.js"
import { SessionMessageTable, SessionPartTable } from "./sql.js"
import { SessionStored } from "./stored.js"

type DatabaseService = Database.Interface["db"]

const decode = Schema.decodeUnknownEffect(SessionMessage.Info)
const decodeSync = Schema.decodeUnknownSync(SessionMessage.Info)
const decodeStoredUser = Schema.decodeUnknownEffect(SessionStored.User)
const decodeMedia = Schema.decodeUnknownEffect(SessionMessage.MediaInfo)
const decodePartSync = Schema.decodeUnknownSync(SessionMessage.AssistantContent)
export const encodePart = Schema.encodeSync(SessionMessage.AssistantContent)

/**
 * Which completed compactions bound a history read. Local summaries always do. Native
 * windows do for model-neutral readers (`latest`), never for the original transcript
 * (`local`), and only when the target model and its credential can replay them.
 */
export type Boundary = "latest" | "local" | { readonly ref: Model.Ref; readonly credentialID?: Credential.ID }

/**
 * Provider state (item IDs, encrypted reasoning, signatures, native windows) belongs to the account that produced it,
 * so it is withheld only when both credentials are known and differ. A record from before credentials were recorded,
 * and a request served by an environment key or an identity token, replay as they always have.
 */
export const sameCredential = (recorded: Credential.ID | undefined, current: Credential.ID | undefined) =>
  recorded === undefined || current === undefined || recorded === current

/**
 * A native compaction's window: canonical AI messages, stored as JSON. Windows stored before `@opencode/ai` named
 * provider metadata `native` keep it as `providerMetadata`, so it moves before decoding; stored rows stay as written.
 */
export const NativeWindow = Schema.Unknown.pipe(
  Schema.decodeTo(Schema.Unknown, {
    decode: SchemaGetter.transform((messages) => (Array.isArray(messages) ? messages.map(upgradeMessage) : messages)),
    encode: SchemaGetter.passthrough({ strict: false }),
  }),
  Schema.decodeTo(Schema.toCodecJson(Schema.Array(Message))),
)
const decodeNativeWindow = Schema.decodeUnknownOption(NativeWindow)
const decodesWindow = (messages: unknown) => Option.isSome(decodeNativeWindow(messages))

function upgradeMessage(message: unknown) {
  if (!isRecord(message) || !Array.isArray(message.content)) return message
  return { ...renameMetadata(message), content: message.content.map(upgradePart) }
}

function upgradePart(part: unknown) {
  if (!isRecord(part)) return part
  const renamed = renameMetadata(part)
  return part.type === "media" && isRecord(part.media) ? { ...renamed, media: renameMetadata(part.media) } : renamed
}

// The current name wins when a value carries both.
function renameMetadata(value: Record<string, unknown>) {
  if (!("providerMetadata" in value)) return value
  const { providerMetadata, ...rest } = value
  return "native" in rest ? rest : { ...rest, native: providerMetadata }
}

/** Only a nonempty textual summary or a valid native window can become a checkpoint. */
export const isUsableCompactionContent = (input: {
  readonly text: string
  readonly native?: SessionMessage.Native | undefined
}) => {
  const window = input.native?.messages
  return window === undefined ? input.text.trim() !== "" : decodesWindow(window)
}

/** Local projection evidence written only when an old event-only replay cannot prove its retained range. */
export const UNPROVEN_LEGACY_EVIDENCE = "legacy-replay-unproven"

/**
 * Decoded-object authority. Raw rows are classified before decoding as well, because an optional decoder
 * must not turn an explicitly persisted null into an absent marker.
 */
export const isAuthoritativeCompaction = (
  message: SessionMessage.Info,
): message is SessionMessage.CompactionCompleted => {
  if (message.type !== "compaction" || message.status !== "completed") return false
  if (message.metadata?.checkpointEvidence === UNPROVEN_LEGACY_EVIDENCE) return false
  const legacy = message.candidateID === undefined && message.summaryID === undefined && message.published === undefined
  if (legacy) return true
  return (
    message.candidateID !== undefined &&
    message.summaryID !== undefined &&
    message.candidateID !== message.summaryID &&
    message.candidateID === message.id &&
    message.published === true
  )
}

/** A completed provider compaction, which replays `native.messages` instead of a summary. */
export const isNativeCompaction = (
  message: SessionMessage.Info,
): message is SessionMessage.CompactionCompleted & { readonly native: { readonly messages: unknown } } =>
  isAuthoritativeCompaction(message) &&
  message.native?.messages !== undefined &&
  isUsableCompactionContent({ text: message.summary, native: message.native })

type RecordValue = Record<string, unknown>
const hasOwn = (value: RecordValue, key: string) => Object.prototype.hasOwnProperty.call(value, key)

type RawCompaction =
  | { readonly kind: "legacy" }
  | { readonly kind: "published"; readonly candidateID: SessionMessage.ID; readonly summaryID: SessionMessage.ID }
  | { readonly kind: "nonauthoritative" }

const rawCompaction = (value: unknown): RawCompaction => {
  if (!isRecord(value)) return { kind: "nonauthoritative" }
  const hasCandidate = hasOwn(value, "candidateID")
  const hasSummary = hasOwn(value, "summaryID")
  const hasPublished = hasOwn(value, "published")
  if (!hasCandidate && !hasSummary && !hasPublished) return { kind: "legacy" }
  if (!hasCandidate || !hasSummary || value.published !== true) return { kind: "nonauthoritative" }
  const candidateID = value.candidateID
  const summaryID = value.summaryID
  if (!Schema.is(SessionMessage.ID)(candidateID) || !Schema.is(SessionMessage.ID)(summaryID))
    return { kind: "nonauthoritative" }
  if (candidateID === summaryID) return { kind: "nonauthoritative" }
  return { kind: "published", candidateID, summaryID }
}

const rawMetadata = (value: unknown) => {
  if (!isRecord(value) || !isRecord(value.metadata)) return undefined
  return value.metadata
}

const keepID = (metadata: RecordValue | undefined) => {
  if (!metadata || !hasOwn(metadata, "keepID")) return { present: false } as const
  const value = metadata.keepID
  return Schema.is(SessionMessage.ID)(value)
    ? ({ present: true, id: value } as const)
    : ({ present: true, id: undefined } as const)
}

const decodeMessageRowOption = (row: typeof SessionMessageTable.$inferSelect) =>
  Schema.decodeUnknownOption(SessionMessage.Info)(rowInput(row))

/** True when the referenced retained range exists, is earlier, and is not another checkpoint. */
export const retainedRangeEligible = Effect.fnUntraced(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  beforeSeq: number,
  metadata: RecordValue | undefined,
) {
  if (!metadata) return true
  if (metadata.checkpointEvidence === UNPROVEN_LEGACY_EVIDENCE) return false
  const kept = keepID(metadata)
  if (!kept.present) return true
  if (kept.id === undefined) return false
  const row = yield* db
    .select({ seq: SessionMessageTable.seq, type: SessionMessageTable.type })
    .from(SessionMessageTable)
    .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.id, kept.id)))
    .get()
    .pipe(Effect.orDie)
  return row !== undefined && row.seq < beforeSeq && row.type !== "compaction"
})

/**
 * The single compaction eligibility rule used by history, runner selection and direct readers. A genuine
 * legacy row has none of the three markers. An authoritative new row has the exact published pair whose
 * candidate is the row itself. Every other marker shape is nonauthoritative, including explicit nulls.
 */
export const eligibleCompactionRow = Effect.fnUntraced(function* (
  db: DatabaseService,
  row: typeof SessionMessageTable.$inferSelect,
  boundary?: Boundary,
) {
  if (row.type !== "compaction") return Option.none<SessionMessage.CompactionCompleted>()
  if (isRecord(row.data) && hasOwn(row.data, "metadata") && !isRecord(row.data.metadata))
    return Option.none<SessionMessage.CompactionCompleted>()
  const markers = rawCompaction(row.data)
  if (markers.kind === "nonauthoritative") return Option.none<SessionMessage.CompactionCompleted>()
  const message = Option.getOrUndefined(decodeMessageRowOption(row))
  if (message?.type !== "compaction" || message.status !== "completed")
    return Option.none<SessionMessage.CompactionCompleted>()
  if (markers.kind === "legacy") {
    if (message.candidateID !== undefined || message.summaryID !== undefined || message.published !== undefined)
      return Option.none<SessionMessage.CompactionCompleted>()
  } else {
    if (
      message.candidateID !== markers.candidateID ||
      message.summaryID !== markers.summaryID ||
      message.candidateID !== row.id ||
      message.published !== true
    )
      return Option.none<SessionMessage.CompactionCompleted>()
  }
  if (!isUsableCompactionContent({ text: message.summary, native: message.native }))
    return Option.none<SessionMessage.CompactionCompleted>()
  if (!(yield* retainedRangeEligible(db, row.session_id, row.seq, rawMetadata(row.data))))
    return Option.none<SessionMessage.CompactionCompleted>()
  if (boundary && !replayable(message, boundary)) return Option.none<SessionMessage.CompactionCompleted>()
  return Option.some(message)
})

// Like other native data, a window only replays on the model that made it. One that no longer decodes, for example
// a malformed one from a compaction hook, is skipped the same way instead of failing the session.
const replayable = (message: SessionMessage.Info, boundary: Boundary) =>
  !isNativeCompaction(message) ||
  boundary === "latest" ||
  (boundary !== "local" &&
    message.model?.providerID === boundary.ref.providerID &&
    message.model.id === boundary.ref.id &&
    sameCredential(message.credentialID, boundary.credentialID) &&
    decodesWindow(message.native.messages))

const latestCompaction = Effect.fnUntraced(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  boundary: Boundary,
  before?: number,
) {
  // Only compaction rows are inspected, newest first. A malformed or unpublished candidate cannot hide an
  // earlier valid checkpoint, and the scan stays bounded by the number of checkpoints rather than transcript size.
  let cursor = before
  while (true) {
    const rows = yield* db
      .select()
      .from(SessionMessageTable)
      .where(
        and(
          eq(SessionMessageTable.session_id, sessionID),
          eq(SessionMessageTable.type, "compaction"),
          cursor === undefined ? undefined : lt(SessionMessageTable.seq, cursor),
        ),
      )
      .orderBy(desc(SessionMessageTable.seq))
      .limit(32)
      .all()
      .pipe(Effect.orDie)
    if (rows.length === 0) return
    for (const row of rows) {
      const message = yield* eligibleCompactionRow(db, row, boundary)
      if (Option.isSome(message)) return { seq: row.seq, message: message.value }
    }
    cursor = rows.at(-1)!.seq
    if (rows.length < 32) return
  }
})

/**
 * Puts each assistant row's `session_part` rows into its `data.content`, in ordinal order. Rows without parts keep
 * their inline content, so legacy rows read unchanged. A row an older build wrote inline content to after its parts
 * were split reads as the parts followed by that content, the order the projector moves them in. Runs before blob
 * hydration so media in parts restores too.
 */
export const withParts = Effect.fnUntraced(function* (
  db: DatabaseService,
  rows: ReadonlyArray<typeof SessionMessageTable.$inferSelect>,
) {
  const assistantIDs = rows.flatMap((row) => (row.type === "assistant" ? [row.id] : []))
  if (assistantIDs.length === 0) return rows
  const partsByMessage = new Map<SessionMessage.ID, Array<(typeof SessionPartTable.$inferSelect)["data"]>>()
  for (const ids of DatabaseBatch.batches(assistantIDs, 1)) {
    const partRows = yield* db
      .select()
      .from(SessionPartTable)
      .where(inArray(SessionPartTable.message_id, ids))
      .orderBy(asc(SessionPartTable.message_id), asc(SessionPartTable.ordinal))
      .all()
      .pipe(Effect.orDie)
    for (const part of partRows) {
      const list = partsByMessage.get(part.message_id)
      if (list) list.push(part.data)
      else partsByMessage.set(part.message_id, [part.data])
    }
  }
  if (partsByMessage.size === 0) return rows
  return rows.map((row) => {
    const parts = partsByMessage.get(row.id)
    if (!parts) return row
    const inline = "content" in row.data ? row.data.content : undefined
    return { ...row, data: { ...row.data, content: Array.isArray(inline) ? [...parts, ...inline] : parts } }
  })
})

// Every stored message row decodes through here, so rows written in older shapes are upgraded in one place.
const rowInput = (row: typeof SessionMessageTable.$inferSelect) => ({
  ...SessionLegacy.message(row.type, row.data),
  id: row.id,
  type: row.type,
})

export const decodePartRowSync = (row: typeof SessionPartTable.$inferSelect) =>
  decodePartSync(SessionLegacy.part({ ...row.data, type: row.type }))

export const decodeMessageRowSync = (row: typeof SessionMessageTable.$inferSelect) => decodeSync(rowInput(row))

const decodeError = (row: typeof SessionMessageTable.$inferSelect) => () =>
  new MessageDecodeError({
    sessionID: row.session_id,
    messageID: row.id,
  })

export const decodeMessageRow = (row: typeof SessionMessageTable.$inferSelect) =>
  decode(rowInput(row)).pipe(Effect.mapError(decodeError(row)))

/** Decodes a row without its blobs, so user files may stay refs. Only for readers that never use file bytes. */
const decodeStoredRow = (
  row: typeof SessionMessageTable.$inferSelect,
): Effect.Effect<SessionMessage.Info | SessionStored.User, MessageDecodeError> =>
  row.type === "user" ? decodeStoredUser(rowInput(row)).pipe(Effect.mapError(decodeError(row))) : decodeMessageRow(row)

/** Decodes rows after restoring media stored in `blob`. Reads that return media must use this. */
export const decodeMessageRows = Effect.fnUntraced(function* (
  db: DatabaseService,
  rows: ReadonlyArray<typeof SessionMessageTable.$inferSelect>,
) {
  const stored = yield* withParts(db, rows)
  return yield* Effect.forEach(
    yield* SessionBlob.hydrate(db, stored),
    (row, index) =>
      decodeMessageRow(row).pipe(
        Effect.tap((message) => Effect.sync(() => SessionBlob.noteStored(stored[index]!.data, message))),
      ),
    { concurrency: 1 },
  )
})

/** {@link decodeMessageRows} for one row. */
export const loadMessageRow = Effect.fnUntraced(function* (
  db: DatabaseService,
  row: typeof SessionMessageTable.$inferSelect,
) {
  const [stored = row] = yield* withParts(db, [row])
  const [hydrated = stored] = yield* SessionBlob.hydrate(db, [stored])
  const message = yield* decodeMessageRow(hydrated)
  SessionBlob.noteStored(stored.data, message)
  return message
})

/** Decodes rows for clients that fetch media themselves, so files stored in `blob` stay `media:` refs. */
export const decodeMessageRowsWithRefs = Effect.fnUntraced(function* (
  db: DatabaseService,
  rows: ReadonlyArray<typeof SessionMessageTable.$inferSelect>,
) {
  const kept = yield* SessionBlob.keepRefs(db, yield* withParts(db, rows))
  return yield* Effect.forEach(
    kept.rows,
    (row) =>
      decodeMedia(rowInput(row)).pipe(
        Effect.mapError(decodeError(row)),
        Effect.map((message) =>
          message.type === "user" && message.files
            ? { ...message, files: SessionBlob.describe(message.files, kept.meta) }
            : message,
        ),
      ),
    { concurrency: 1 },
  )
})

const messageEntries = Effect.fnUntraced(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  boundary: Boundary,
  before?: number,
): Effect.fn.Return<
  ReadonlyArray<{ readonly seq: number; readonly message: SessionMessage.Info }>,
  MessageDecodeError
> {
  const compaction = yield* latestCompaction(db, sessionID, boundary, before)
  const rows = yield* db
    .select()
    .from(SessionMessageTable)
    .where(
      and(
        eq(SessionMessageTable.session_id, sessionID),
        compaction ? gte(SessionMessageTable.seq, compaction.seq) : undefined,
      ),
    )
    .orderBy(asc(SessionMessageTable.seq))
    .all()
    .pipe(Effect.orDie)
  const stored = yield* withParts(db, rows)
  const hydrated = yield* SessionBlob.hydrate(db, stored)
  const decoded: Array<{ readonly seq: number; readonly message: SessionMessage.Info }> = []
  for (let index = 0; index < hydrated.length; index++) {
    const row = hydrated[index]!
    if (row.type === "compaction") {
      // Physical history may hold a completed but unpublished, failed or malformed candidate. A completed
      // nonauthoritative row is skipped so it cannot suppress an earlier checkpoint; unsettled/failed rows stay
      // visible as non-summary entries, and malformed rows are skipped instead of breaking the whole read.
      const eligible = yield* eligibleCompactionRow(db, row)
      if (Option.isSome(eligible)) {
        SessionBlob.noteStored(stored[index]!.data, eligible.value)
        decoded.push({ seq: row.seq, message: eligible.value })
        continue
      }
      const message = Option.getOrUndefined(decodeMessageRowOption(row))
      if (message?.type === "compaction" && message.status !== "completed") {
        SessionBlob.noteStored(stored[index]!.data, message)
        decoded.push({ seq: row.seq, message })
      }
      continue
    }
    const message = yield* decodeMessageRow(row)
    SessionBlob.noteStored(stored[index]!.data, message)
    decoded.push({ seq: row.seq, message })
  }
  // A window that cannot replay leaves nothing to start from, so read from the compaction before it.
  const start = decoded[0]
  if (compaction && start?.seq !== compaction.seq) return yield* messageEntries(db, sessionID, boundary, compaction.seq)
  const entries = compaction ? yield* withRecentText(db, sessionID, decoded) : decoded
  // Re-expansion may cross a native checkpoint whose completion already advanced the instruction
  // epoch: the baseline supersedes the chronological updates before it. Forks seed their baseline
  // at sequence 0 but retain parent sequences, so the copied checkpoint still retires them.
  const native = entries.findLast((entry) => isNativeCompaction(entry.message))
  // The instruction baseline covers every update before its epoch. A committed revert that removes an
  // update clears the state, so the next baseline is rendered fresh and covers every surviving update.
  const epoch = (yield* InstructionState.epochStart(db, sessionID)) ?? Number.POSITIVE_INFINITY
  // Skipped native checkpoints are not textual summaries. Their original transcript remains available.
  return entries.filter(
    (entry) =>
      !(entry.message.type === "system" && native && entry.seq < native.seq) &&
      !(entry.message.type === "system" && entry.message.metadata?.notice === "instructions" && entry.seq < epoch) &&
      replayable(entry.message, boundary),
  )
})

/**
 * A summary compaction references its kept messages by `metadata.keepID` instead of storing them, so
 * history rebuilds their text from the messages between that one and the compaction, in memory only (see
 * `SessionRecentText.kept`). Compactions written before the reference have none and keep the text they stored.
 */
const withRecentText = Effect.fnUntraced(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  entries: ReadonlyArray<{ readonly seq: number; readonly message: SessionMessage.Info }>,
) {
  const first = entries[0]
  const compaction = first?.message
  if (compaction?.type !== "compaction" || compaction.status !== "completed") return entries
  const keepID = compaction.metadata?.keepID
  if (!Schema.is(SessionMessage.ID)(keepID)) return entries
  const start = yield* db
    .select({ seq: SessionMessageTable.seq })
    .from(SessionMessageTable)
    .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.id, keepID)))
    .get()
    .pipe(Effect.orDie)
  if (!start) return entries
  const rows = yield* db
    .select()
    .from(SessionMessageTable)
    .where(
      and(
        eq(SessionMessageTable.session_id, sessionID),
        gte(SessionMessageTable.seq, start.seq),
        lt(SessionMessageTable.seq, first.seq),
      ),
    )
    .orderBy(asc(SessionMessageTable.seq))
    .all()
    .pipe(Effect.orDie)
  // The recent text names attachments by mime and name only, so their bytes are never read. Compactions
  // contribute no recent text, and a malformed one between the kept row and the checkpoint must not break it.
  const kept = yield* Effect.forEach(
    yield* withParts(
      db,
      rows.filter((row) => row.type !== "compaction"),
    ),
    decodeStoredRow,
    { concurrency: 1 },
  )
  const recent = kept.map(SessionRecentText.messageToText).filter(Boolean).join("\n\n")
  return [{ ...first, message: { ...compaction, metadata: { ...compaction.metadata, recent } } }, ...entries.slice(1)]
})

export const load = Effect.fn("SessionHistory.load")(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  boundary: Boundary,
) {
  return (yield* messageEntries(db, sessionID, boundary)).map((entry) => entry.message)
})

/** Message-only replay skips loading and rendering the instruction baseline. */
export const entriesForRunner = Effect.fn("SessionHistory.entriesForRunner")(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  instructions: Instructions.List | undefined,
  boundary: Boundary,
) {
  return yield* db
    .transaction(() =>
      Effect.gen(function* () {
        const messages = yield* messageEntries(db, sessionID, boundary)
        return {
          initial: instructions ? yield* InstructionState.initial(db, sessionID, instructions) : [],
          entries: messages,
        }
      }),
    )
    .pipe(Effect.orDie)
})

export const preview = Effect.fn("SessionHistory.preview")(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  instructions: Instructions.List,
  boundary: Boundary,
) {
  const observed = yield* Instructions.read(instructions)
  return yield* db
    .transaction(() =>
      Effect.gen(function* () {
        const messages = yield* messageEntries(db, sessionID, boundary)
        // An active assistant may contain an unresolved tool call, so only preview the settled prefix.
        const unsettled = messages.findIndex(
          (entry) => entry.message.type === "assistant" && entry.message.time.completed === undefined,
        )
        const settled = unsettled === -1 ? messages : messages.slice(0, unsettled)
        const assembled = yield* InstructionState.preview(db, sessionID, instructions, observed)
        return {
          initial: assembled.initial,
          messages: settled.map((entry) => entry.message),
          instructionUpdate: assembled.update,
        }
      }),
    )
    .pipe(Effect.catch((error) => (error instanceof Instructions.InitializationBlocked ? error : Effect.die(error))))
})

/**
 * The synthetic messages `load(db, sessionID, "latest")` would return, read without the rest of the transcript. Under
 * that boundary every row from the latest completed compaction on is kept, and synthetic rows carry no media.
 */
export const synthetics = Effect.fn("SessionHistory.synthetics")(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
) {
  const compaction = yield* latestCompaction(db, sessionID, "latest")
  const rows = yield* db
    .select()
    .from(SessionMessageTable)
    .where(
      and(
        eq(SessionMessageTable.session_id, sessionID),
        eq(SessionMessageTable.type, "synthetic"),
        compaction ? gte(SessionMessageTable.seq, compaction.seq) : undefined,
      ),
    )
    .orderBy(asc(SessionMessageTable.seq))
    .all()
    .pipe(Effect.orDie)
  return yield* Effect.forEach(rows, decodeMessageRow, { concurrency: 1 })
})

/**
 * The unfinished assistant messages `load(db, sessionID, "latest")` would return, read without the rest of the
 * transcript. Only these can hold a tool call that is still streaming or running.
 */
export const incompleteAssistants = Effect.fn("SessionHistory.incompleteAssistants")(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
) {
  const compaction = yield* latestCompaction(db, sessionID, "latest")
  const rows = yield* db
    .select()
    .from(SessionMessageTable)
    .where(
      and(
        eq(SessionMessageTable.session_id, sessionID),
        eq(SessionMessageTable.type, "assistant"),
        sql`json_extract(${SessionMessageTable.data}, '$.time.completed') is null`,
        compaction ? gte(SessionMessageTable.seq, compaction.seq) : undefined,
      ),
    )
    .orderBy(asc(SessionMessageTable.seq))
    .all()
    .pipe(Effect.orDie)
  return yield* decodeMessageRows(db, rows)
})

/** The latest completed compaction, only if no assistant message has followed it. */
export const compactionBeforeStep = Effect.fn("SessionHistory.compactionBeforeStep")(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
) {
  const row = yield* db
    .select({ id: SessionMessageTable.id, type: SessionMessageTable.type })
    .from(SessionMessageTable)
    .where(
      and(
        eq(SessionMessageTable.session_id, sessionID),
        or(
          eq(SessionMessageTable.type, "assistant"),
          and(
            eq(SessionMessageTable.type, "compaction"),
            sql`json_extract(${SessionMessageTable.data}, '$.status') = 'completed'`,
          ),
        ),
      ),
    )
    .orderBy(desc(SessionMessageTable.seq))
    .limit(1)
    .get()
    .pipe(Effect.orDie)
  return row?.type === "compaction" ? row.id : undefined
})

/** The id and text of the session's first user message. */
export const firstUserMessage = Effect.fn("SessionHistory.firstUserMessage")(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
) {
  const row = yield* db
    .select({
      id: SessionMessageTable.id,
      text: sql<unknown>`json_extract(${SessionMessageTable.data}, '$.text')`,
    })
    .from(SessionMessageTable)
    .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.type, "user")))
    .orderBy(asc(SessionMessageTable.seq))
    .limit(1)
    .get()
    .pipe(Effect.orDie)
  return row && Schema.is(Schema.String)(row.text) ? { id: row.id, text: row.text } : undefined
})

export * as SessionHistory from "./history.js"
