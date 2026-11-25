export * as SessionCompactionIdentity from "./compaction-identity.js"

import { and, eq } from "drizzle-orm"
import { Effect } from "effect"
import { Database } from "../database/database.js"
import { SessionMessage } from "./message.js"
import type { SessionSchema } from "./schema.js"
import { SessionCompactionIdentityTable, SessionMessageTable } from "./sql.js"

type DatabaseService = Database.Interface["db"]
type Role = "candidate" | "summary"

const conflict = (id: SessionMessage.ID) => Effect.die(new Error(`Compaction identity ${id} was already claimed`))

const collision = (id: SessionMessage.ID) =>
  Effect.die(new Error(`Compaction identity ${id} collides with a live message`))

/**
 * Reserves one identity for exactly one session, candidate and role. The caller runs inside the projection
 * transaction, so a failed projection rolls the reservation back with the row it was reserving for.
 */
export const claim = Effect.fnUntraced(function* (
  db: DatabaseService,
  input: {
    readonly id: SessionMessage.ID
    readonly sessionID: SessionSchema.ID
    readonly candidateID: SessionMessage.ID
    readonly role: Role
  },
) {
  const existing = yield* db
    .select({ id: SessionCompactionIdentityTable.id })
    .from(SessionCompactionIdentityTable)
    .where(eq(SessionCompactionIdentityTable.id, input.id))
    .get()
    .pipe(Effect.orDie)
  if (existing) return yield* conflict(input.id)
  const live = yield* db
    .select({ id: SessionMessageTable.id })
    .from(SessionMessageTable)
    .where(eq(SessionMessageTable.id, input.id))
    .get()
    .pipe(Effect.orDie)
  if (live) return yield* collision(input.id)
  yield* db
    .insert(SessionCompactionIdentityTable)
    .values({
      id: input.id,
      session_id: input.sessionID,
      candidate_id: input.candidateID,
      role: input.role,
    })
    .run()
    .pipe(Effect.orDie)
})

export const claimCandidate = Effect.fnUntraced(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  candidateID: SessionMessage.ID,
) {
  yield* claim(db, { id: candidateID, sessionID, candidateID, role: "candidate" })
})

export const claimSummary = Effect.fnUntraced(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  candidateID: SessionMessage.ID,
  summaryID: SessionMessage.ID,
) {
  if (summaryID === candidateID)
    return yield* Effect.die(new Error("A compaction summary cannot reuse its candidate identity"))
  yield* claim(db, { id: summaryID, sessionID, candidateID, role: "summary" })
})

export const find = Effect.fnUntraced(function* (db: DatabaseService, id: SessionMessage.ID) {
  return yield* db
    .select()
    .from(SessionCompactionIdentityTable)
    .where(eq(SessionCompactionIdentityTable.id, id))
    .get()
    .pipe(Effect.orDie)
})

/** A candidate identity is used when either the registry or a live message row already holds it. */
export const used = Effect.fnUntraced(function* (db: DatabaseService, candidateID: SessionMessage.ID) {
  return yield* Effect.gen(function* () {
    const [identity, message] = yield* Effect.all([
      db
        .select({ id: SessionCompactionIdentityTable.id })
        .from(SessionCompactionIdentityTable)
        .where(eq(SessionCompactionIdentityTable.id, candidateID))
        .get()
        .pipe(Effect.orDie),
      db
        .select({ id: SessionMessageTable.id })
        .from(SessionMessageTable)
        .where(eq(SessionMessageTable.id, candidateID))
        .get()
        .pipe(Effect.orDie),
    ])
    return identity !== undefined || message !== undefined
  })
})

/** Requires the exact candidate/summary pair reserved for this session. */
export const pair = Effect.fnUntraced(function* (
  db: DatabaseService,
  input: {
    readonly sessionID: SessionSchema.ID
    readonly candidateID: SessionMessage.ID
    readonly summaryID: SessionMessage.ID
  },
) {
  const rows = yield* db
    .select()
    .from(SessionCompactionIdentityTable)
    .where(
      and(
        eq(SessionCompactionIdentityTable.session_id, input.sessionID),
        eq(SessionCompactionIdentityTable.candidate_id, input.candidateID),
      ),
    )
    .all()
    .pipe(Effect.orDie)
  const candidate = rows.find((row) => row.id === input.candidateID && row.role === "candidate")
  const summary = rows.find((row) => row.id === input.summaryID && row.role === "summary")
  if (!candidate || !summary || input.candidateID === input.summaryID)
    return yield* Effect.die(new Error("Compaction publication does not match a reserved identity pair"))
})

/** Rejects an ordinary message taking a reserved identity, except the Started event's own candidate insert. */
export const assertUnreserved = Effect.fnUntraced(function* (db: DatabaseService, id: SessionMessage.ID) {
  const identity = yield* find(db, id)
  if (identity) return yield* conflict(id)
})
