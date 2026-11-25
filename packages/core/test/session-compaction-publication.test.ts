import { expect, test } from "bun:test"
import { and, asc, eq } from "drizzle-orm"
import { Message } from "@opencode/ai/effect"
import { DateTime, Effect, Exit, Layer, Schema } from "effect"
import path from "path"
import { Agent } from "@opencode/core/agent"
import { Model } from "@opencode/core/model"
import { Provider } from "@opencode/core/provider"
import { AppNodeBuilder } from "@opencode/core/effect/app-node-builder"
import { Bus } from "@opencode/core/bus"
import { Database } from "@opencode/core/database/database"
import { Event } from "@opencode/schema/event"
import { EventTable } from "@opencode/core/event/sql"
import { InstructionState } from "@opencode/core/session/instruction-state"
import { Project } from "@opencode/core/project"
import { ProjectTable } from "@opencode/core/project/sql"
import { Session } from "@opencode/core/session"
import { SessionEvent } from "@opencode/core/session/event"
import { SessionHistory } from "@opencode/core/session/history"
import { SessionMessage } from "@opencode/core/session/message"
import { SessionProjector } from "@opencode/core/session/projector"
import {
  InstructionStateTable,
  SessionCompactionIdentityTable,
  SessionMessageTable,
  SessionTable,
} from "@opencode/core/session/sql"
import { SessionStore } from "@opencode/core/session/store"
import { AbsolutePath } from "@opencode/core/schema"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { testEffect } from "./lib/effect"
import { tmpdir } from "./fixture/tmpdir"

const layer = (persist: boolean) =>
  AppNodeBuilder.build(LayerNode.group([Database.node, Bus.node, SessionProjector.node, SessionStore.node]), [
    Bus.node.replace(Bus.configured({ persist })),
  ])

const it = testEffect(layer(true))
const unpersisted = testEffect(layer(false))

const insertSession = (id: Session.ID) =>
  Effect.gen(function* () {
    const db = (yield* Database.Service).db
    yield* db
      .insert(ProjectTable)
      .values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] })
      .onConflictDoNothing()
      .run()
      .pipe(Effect.orDie)
    yield* db
      .insert(SessionTable)
      .values({
        id,
        project_id: Project.ID.global,
        slug: id,
        directory: "/project",
        title: id,
        version: "test",
      })
      .run()
      .pipe(Effect.orDie)
  })

const storeMessages = (sessionID: Session.ID, messages: readonly SessionMessage.Info[], firstSeq = 1) =>
  Effect.gen(function* () {
    const db = (yield* Database.Service).db
    yield* db
      .insert(SessionMessageTable)
      .values(
        messages.map((message, index) => {
          const { id, type, ...data } = Schema.encodeSync(SessionMessage.Info)(message)
          return {
            id: SessionMessage.ID.make(id),
            session_id: sessionID,
            type,
            seq: firstSeq + index,
            time_created: 0,
            data,
          }
        }),
      )
      .run()
      .pipe(Effect.orDie)
    yield* Bus.reserveSequence(db, sessionID, firstSeq + messages.length - 1)
  })

const user = (id: SessionMessage.ID, text: string) =>
  SessionMessage.User.make({
    id,
    type: "user",
    text,
    time: { created: DateTime.makeUnsafe(0) },
  })

const readCompaction = (sessionID: Session.ID, id: SessionMessage.ID) =>
  Effect.gen(function* () {
    const db = (yield* Database.Service).db
    const row = yield* db
      .select()
      .from(SessionMessageTable)
      .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.id, id)))
      .get()
      .pipe(Effect.orDie)
    if (!row) return undefined
    return Schema.decodeUnknownSync(SessionMessage.Compaction)({ ...row.data, id: row.id, type: row.type })
  })

const identities = Effect.gen(function* () {
  const db = (yield* Database.Service).db
  return yield* db
    .select()
    .from(SessionCompactionIdentityTable)
    .orderBy(asc(SessionCompactionIdentityTable.id))
    .all()
    .pipe(Effect.orDie)
})

const epoch = (sessionID: Session.ID) =>
  Effect.gen(function* () {
    const db = (yield* Database.Service).db
    const row = yield* db
      .select()
      .from(InstructionStateTable)
      .where(eq(InstructionStateTable.session_id, sessionID))
      .get()
      .pipe(Effect.orDie)
    return row?.epoch_start
  })

const initializeEpoch = (sessionID: Session.ID) =>
  Effect.gen(function* () {
    const db = (yield* Database.Service).db
    yield* InstructionState.initialize(db, sessionID, 0, {})
  })

const eventTypes = (sessionID: Session.ID) =>
  Effect.gen(function* () {
    const db = (yield* Database.Service).db
    return (yield* db
      .select({ type: EventTable.type })
      .from(EventTable)
      .where(eq(EventTable.aggregate_id, sessionID))
      .orderBy(asc(EventTable.seq))
      .all()
      .pipe(Effect.orDie)).map((row) => row.type)
  })

it.effect("Ended prepares the exact pair and Published alone advances authority", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const sessionID = Session.ID.make("ses_publication_pair")
    const candidateID = SessionMessage.ID.make("msg_publication_candidate")
    const summaryID = SessionMessage.ID.make("msg_publication_summary")
    yield* insertSession(sessionID)
    yield* initializeEpoch(sessionID)

    yield* bus.publish(SessionEvent.Compaction.Started, { sessionID, reason: "auto", candidateID })
    expect((yield* identities).map((row) => [row.id, row.role])).toEqual([[candidateID, "candidate"]])

    yield* bus.publish(SessionEvent.Compaction.Ended, {
      sessionID,
      reason: "auto",
      text: "summary",
      candidateID,
      summaryID,
      checkpointMetadata: {},
    })
    expect(yield* readCompaction(sessionID, candidateID)).toMatchObject({
      status: "completed",
      candidateID,
      summaryID,
      published: false,
      summary: "summary",
    })
    expect((yield* identities).map((row) => [row.id, row.role])).toEqual([
      [candidateID, "candidate"],
      [summaryID, "summary"],
    ])
    expect(yield* epoch(sessionID)).toBe(0)
    expect((yield* eventTypes(sessionID)).map((type) => type.replace(/\.\d+$/, ""))).toEqual([
      "session.compaction.started",
      "session.compaction.ended",
    ])

    yield* bus.publish(SessionEvent.Compaction.Published, { sessionID, candidateID, summaryID })
    const published = yield* readCompaction(sessionID, candidateID)
    expect(published).toMatchObject({ status: "completed", published: true, candidateID, summaryID })
    const latest = yield* Bus.latestSequence(db, sessionID)
    expect(yield* epoch(sessionID)).toBe(latest)
    expect((yield* eventTypes(sessionID)).map((type) => type.replace(/\.\d+$/, ""))).toEqual([
      "session.compaction.started",
      "session.compaction.ended",
      "session.compaction.published",
    ])
  }),
)

it.effect("a second-projector rejection rolls back the whole terminal batch and notifies nothing", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const sessionID = Session.ID.make("ses_publication_rollback")
    const candidateID = SessionMessage.ID.make("msg_rollback_candidate")
    const summaryID = SessionMessage.ID.make("msg_rollback_summary")
    yield* insertSession(sessionID)
    yield* initializeEpoch(sessionID)
    yield* bus.publish(SessionEvent.Compaction.Started, { sessionID, reason: "auto", candidateID })

    const observed: string[] = []
    yield* bus.listen((event) =>
      Effect.sync(() => {
        observed.push(event.type)
      }),
    )
    let fault = true
    yield* bus.project(SessionEvent.Compaction.Published, () =>
      fault ? Effect.die(new Error("second projector rejected")) : Effect.void,
    )

    const beforeSeq = yield* Bus.latestSequence(db, sessionID)
    const beforeRow = yield* readCompaction(sessionID, candidateID)
    const beforeEpoch = yield* epoch(sessionID)
    const beforeEvents = yield* eventTypes(sessionID)

    const rejected = yield* Effect.exit(
      bus.publishAll([
        [
          SessionEvent.Compaction.Ended,
          {
            sessionID,
            reason: "auto",
            text: "summary",
            candidateID,
            summaryID,
            checkpointMetadata: {},
          },
        ],
        [SessionEvent.Compaction.Published, { sessionID, candidateID, summaryID }],
      ]),
    )
    expect(Exit.isFailure(rejected)).toBe(true)

    expect(yield* Bus.latestSequence(db, sessionID)).toBe(beforeSeq)
    expect(yield* readCompaction(sessionID, candidateID)).toEqual(beforeRow)
    expect(yield* epoch(sessionID)).toBe(beforeEpoch)
    expect(yield* eventTypes(sessionID)).toEqual(beforeEvents)
    expect((yield* identities).map((row) => row.role)).toEqual(["candidate"])
    expect(
      observed.filter((type) => type.includes("compaction.ended") || type.includes("compaction.published")),
    ).toEqual([])

    fault = false
    yield* bus.publishAll([
      [
        SessionEvent.Compaction.Ended,
        {
          sessionID,
          reason: "auto",
          text: "summary",
          candidateID,
          summaryID,
          checkpointMetadata: {},
        },
      ],
      [SessionEvent.Compaction.Published, { sessionID, candidateID, summaryID }],
    ])
    expect(yield* readCompaction(sessionID, candidateID)).toMatchObject({ published: true, summary: "summary" })
    expect((yield* identities).map((row) => row.role).sort()).toEqual(["candidate", "summary"])
  }),
)

it.effect("serialized replay reconstructs the retained range and is idempotent", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const store = yield* SessionStore.Service
    const sessionID = Session.ID.make("ses_replay_pair")
    const keepID = SessionMessage.ID.make("msg_replay_keep")
    const candidateID = SessionMessage.ID.make("msg_replay_candidate")
    const summaryID = SessionMessage.ID.make("msg_replay_summary")
    yield* insertSession(sessionID)
    yield* storeMessages(sessionID, [user(keepID, "Kept question")], 1)
    yield* Bus.reserveSequence(db, sessionID, 1)
    yield* initializeEpoch(sessionID)

    const versioned = (type: string) => Bus.versionedType(type, 1)
    const events = [
      {
        id: Event.ID.create(),
        type: versioned(SessionEvent.Compaction.Started.type),
        created: 1,
        seq: 2,
        aggregateID: sessionID,
        data: { sessionID, reason: "auto", candidateID },
      },
      {
        id: Event.ID.create(),
        type: versioned(SessionEvent.Compaction.Ended.type),
        created: 2,
        seq: 3,
        aggregateID: sessionID,
        data: {
          sessionID,
          reason: "auto",
          text: "summary",
          candidateID,
          summaryID,
          checkpointMetadata: { keepID },
        },
      },
      {
        id: Event.ID.create(),
        type: versioned(SessionEvent.Compaction.Published.type),
        created: 3,
        seq: 4,
        aggregateID: sessionID,
        data: { sessionID, candidateID, summaryID },
      },
    ] as const

    for (const event of events) yield* bus.replay(event)
    expect(yield* readCompaction(sessionID, candidateID)).toMatchObject({
      status: "completed",
      published: true,
      metadata: { keepID },
    })
    expect(yield* epoch(sessionID)).toBe(4)
    const identityRows = (yield* identities).map((row) => [row.id, row.role] as const)
    expect(identityRows.sort()).toEqual([[candidateID, "candidate"] as const, [summaryID, "summary"] as const].sort())
    expect((yield* store.context(sessionID))[0]).toMatchObject({
      type: "compaction",
      status: "completed",
      published: true,
      metadata: { keepID, recent: "[User]: Kept question" },
    })

    for (const event of events) yield* bus.replay(event)
    expect(yield* eventTypes(sessionID)).toHaveLength(3)
    expect(yield* identities).toHaveLength(2)
    expect((yield* store.context(sessionID)).filter((message) => message.type === "compaction")).toHaveLength(1)
  }),
)

it.effect("a separate Ended replay is preparation; Published replay promotes the same row", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const sessionID = Session.ID.make("ses_replay_separate")
    const keepID = SessionMessage.ID.make("msg_replay_separate_keep")
    const candidateID = SessionMessage.ID.make("msg_replay_separate_candidate")
    const summaryID = SessionMessage.ID.make("msg_replay_separate_summary")
    yield* insertSession(sessionID)
    yield* storeMessages(sessionID, [user(keepID, "Kept")], 1)
    yield* Bus.reserveSequence(db, sessionID, 1)
    yield* initializeEpoch(sessionID)
    const versioned = (type: string) => Bus.versionedType(type, 1)
    const started = {
      id: Event.ID.create(),
      type: versioned(SessionEvent.Compaction.Started.type),
      created: 1,
      seq: 2,
      aggregateID: sessionID,
      data: { sessionID, reason: "auto", candidateID },
    }
    const ended = {
      id: Event.ID.create(),
      type: versioned(SessionEvent.Compaction.Ended.type),
      created: 2,
      seq: 3,
      aggregateID: sessionID,
      data: { sessionID, reason: "auto", text: "summary", candidateID, summaryID, checkpointMetadata: { keepID } },
    }
    const published = {
      id: Event.ID.create(),
      type: versioned(SessionEvent.Compaction.Published.type),
      created: 3,
      seq: 4,
      aggregateID: sessionID,
      data: { sessionID, candidateID, summaryID },
    }
    yield* bus.replay(started)
    yield* bus.replay(ended)
    expect(yield* readCompaction(sessionID, candidateID)).toMatchObject({ status: "completed", published: false })
    expect(yield* epoch(sessionID)).toBe(0)
    yield* bus.replay(published)
    expect(yield* readCompaction(sessionID, candidateID)).toMatchObject({ status: "completed", published: true })
    expect(yield* epoch(sessionID)).toBe(4)
  }),
)

it.effect("a replayed legacy native checkpoint restores its model-qualified window and epoch", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const store = yield* SessionStore.Service
    const sessionID = Session.ID.make("ses_replay_legacy_native")
    const keepID = SessionMessage.ID.make("msg_replay_legacy_native_keep")
    const model = { providerID: "test", id: "native-model" }
    const window = Schema.encodeSync(SessionHistory.NativeWindow)([Message.user("native retained")])
    yield* insertSession(sessionID)
    yield* storeMessages(sessionID, [user(keepID, "Prior transcript")], 1)
    yield* Bus.reserveSequence(db, sessionID, 2)
    yield* initializeEpoch(sessionID)

    yield* bus.replay({
      id: Event.ID.create(),
      type: Bus.versionedType(SessionEvent.Compaction.Ended.type, 1),
      created: 1,
      seq: 3,
      aggregateID: sessionID,
      data: { sessionID, reason: "auto", model, text: "", native: { messages: window } },
    })

    const [checkpoint] = yield* store.context(sessionID)
    expect(checkpoint).toMatchObject({ type: "compaction", status: "completed", summary: "", model })
    if (checkpoint?.type !== "compaction") return yield* Effect.die("missing native checkpoint")
    expect(SessionHistory.isNativeCompaction(checkpoint)).toBe(true)
    expect((checkpoint as Extract<typeof checkpoint, { status: "completed" }>).native?.messages).toEqual(window)
    expect((yield* SessionHistory.load(db, sessionID, { ref: model } as never)).map((message) => message.type)).toEqual([
      "compaction",
    ])
    expect(yield* epoch(sessionID)).toBe(3)
  }),
)

it.effect("a replayed candidate native pair stays preparation until Published", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const store = yield* SessionStore.Service
    const sessionID = Session.ID.make("ses_replay_candidate_native")
    const keepID = SessionMessage.ID.make("msg_replay_candidate_native_keep")
    const candidateID = SessionMessage.ID.make("msg_replay_candidate_native_candidate")
    const summaryID = SessionMessage.ID.make("msg_replay_candidate_native_summary")
    const model = { providerID: "test", id: "native-model" }
    const window = Schema.encodeSync(SessionHistory.NativeWindow)([Message.user("candidate native")])
    yield* insertSession(sessionID)
    yield* storeMessages(sessionID, [user(keepID, "Prior transcript")], 1)
    yield* Bus.reserveSequence(db, sessionID, 1)
    yield* initializeEpoch(sessionID)

    yield* bus.replay({
      id: Event.ID.create(),
      type: Bus.versionedType(SessionEvent.Compaction.Started.type, 1),
      created: 1,
      seq: 2,
      aggregateID: sessionID,
      data: { sessionID, reason: "auto", candidateID },
    })
    yield* bus.replay({
      id: Event.ID.create(),
      type: Bus.versionedType(SessionEvent.Compaction.Ended.type, 1),
      created: 2,
      seq: 3,
      aggregateID: sessionID,
      data: {
        sessionID,
        reason: "auto",
        model,
        text: "",
        native: { messages: window },
        candidateID,
        summaryID,
      },
    })
    expect(yield* readCompaction(sessionID, candidateID)).toMatchObject({
      status: "completed",
      published: false,
      candidateID,
      summaryID,
    })
    expect((yield* store.context(sessionID)).map((message) => message.type)).toEqual(["user"])
    expect(yield* epoch(sessionID)).toBe(0)

    yield* bus.replay({
      id: Event.ID.create(),
      type: Bus.versionedType(SessionEvent.Compaction.Published.type, 1),
      created: 3,
      seq: 4,
      aggregateID: sessionID,
      data: { sessionID, candidateID, summaryID },
    })
    const [checkpoint] = yield* store.context(sessionID)
    expect(checkpoint).toMatchObject({ type: "compaction", status: "completed", published: true, model })
    if (checkpoint?.type !== "compaction") return yield* Effect.die("missing published native checkpoint")
    expect(SessionHistory.isNativeCompaction(checkpoint)).toBe(true)
    expect((checkpoint as Extract<typeof checkpoint, { status: "completed" }>).native?.messages).toEqual(window)
    expect(yield* epoch(sessionID)).toBe(4)
  }),
)

it.effect("a historical textual pair is consumed without authority or epoch, and later events replay", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const store = yield* SessionStore.Service
    const sessionID = Session.ID.make("ses_replay_textual_unproven")
    const keepID = SessionMessage.ID.make("msg_replay_textual_keep")
    const candidateID = SessionMessage.ID.make("msg_replay_textual_candidate")
    const summaryID = SessionMessage.ID.make("msg_replay_textual_summary")
    const checkpoint = SessionMessage.CompactionCompleted.make({
      id: SessionMessage.ID.make("msg_replay_textual_checkpoint"),
      type: "compaction",
      status: "completed",
      reason: "auto",
      summary: "Existing checkpoint",
      time: { created: DateTime.makeUnsafe(0) },
    })
    yield* insertSession(sessionID)
    yield* storeMessages(sessionID, [user(keepID, "Prior transcript"), checkpoint], 1)
    yield* Bus.reserveSequence(db, sessionID, 2)
    yield* initializeEpoch(sessionID)

    const events = [
      {
        id: Event.ID.create(),
        type: Bus.versionedType(SessionEvent.Compaction.Started.type, 1),
        created: 1,
        seq: 3,
        aggregateID: sessionID,
        data: { sessionID, reason: "auto", candidateID },
      },
      {
        id: Event.ID.create(),
        type: Bus.versionedType(SessionEvent.Compaction.Ended.type, 1),
        created: 2,
        seq: 4,
        aggregateID: sessionID,
        data: { sessionID, reason: "auto", text: "Uncertain historical summary", candidateID, summaryID },
      },
      {
        id: Event.ID.create(),
        type: Bus.versionedType(SessionEvent.Compaction.Published.type, 1),
        created: 3,
        seq: 5,
        aggregateID: sessionID,
        data: { sessionID, candidateID, summaryID },
      },
    ] as const
    for (const event of events) yield* bus.replay(event)

    expect(yield* readCompaction(sessionID, candidateID)).toMatchObject({
      status: "completed",
      published: true,
      candidateID,
      summaryID,
      metadata: { checkpointEvidence: SessionHistory.UNPROVEN_LEGACY_EVIDENCE },
    })
    expect(yield* epoch(sessionID)).toBe(0)
    let context = yield* store.context(sessionID)
    expect(context[0]).toMatchObject({ type: "compaction", summary: "Existing checkpoint" })
    expect(
      context.some(
        (message) => message.type === "compaction" && (message as { summary?: string }).summary?.includes("Uncertain"),
      ),
    ).toBe(false)

    const after = {
      id: Event.ID.create(),
      type: Bus.versionedType(SessionEvent.Synthetic.type, 1),
      created: 4,
      seq: 6,
      aggregateID: sessionID,
      data: { sessionID, text: "after historical pair" },
    }
    yield* bus.replay(after)
    context = yield* store.context(sessionID)
    expect(context[0]).toMatchObject({ type: "compaction", summary: "Existing checkpoint" })
    expect(context).toMatchObject([{ type: "compaction" }, { type: "synthetic", text: "after historical pair" }])

    for (const event of events) yield* bus.replay(event)
    expect((yield* eventTypes(sessionID)).filter((type) => type.includes("compaction"))).toHaveLength(3)
    expect((yield* readCompaction(sessionID, candidateID))?.published).toBe(true)

    expect(
      Exit.isFailure(
        yield* Effect.exit(bus.publish(SessionEvent.Compaction.Published, { sessionID, candidateID, summaryID })),
      ),
    ).toBe(true)
    expect(
      Exit.isFailure(
        yield* Effect.exit(
          bus.publish(SessionEvent.Compaction.Published, {
            sessionID,
            candidateID,
            summaryID: SessionMessage.ID.make("msg_replay_textual_wrong"),
          }),
        ),
      ),
    ).toBe(true)
    const next = {
      ...after,
      id: Event.ID.create(),
      seq: 7,
      data: { sessionID, text: "next sequence" },
    }
    yield* bus.replay(next)
    expect(yield* Bus.latestSequence(db, sessionID)).toBe(7)
    expect((yield* store.context(sessionID)).at(-1)).toMatchObject({ type: "synthetic", text: "next sequence" })
  }),
)

it.effect("strict live new-format completion still requires durable retained-range evidence", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const sessionID = Session.ID.make("ses_live_native_without_checkpoint")
    const candidateID = SessionMessage.ID.make("msg_live_native_candidate")
    const summaryID = SessionMessage.ID.make("msg_live_native_summary")
    const window = Schema.encodeSync(SessionHistory.NativeWindow)([Message.user("live native")])
    yield* insertSession(sessionID)
    yield* initializeEpoch(sessionID)
    yield* bus.publish(SessionEvent.Compaction.Started, { sessionID, reason: "auto", candidateID })

    expect(
      Exit.isFailure(
        yield* Effect.exit(
          bus.publish(SessionEvent.Compaction.Ended, {
            sessionID,
            reason: "auto",
            model: Model.Ref.make({ providerID: Provider.ID.make("test"), id: Model.ID.make("native-model") }),
            text: "",
            native: { messages: window },
            candidateID,
            summaryID,
          }),
        ),
      ),
    ).toBe(true)
    expect(yield* readCompaction(sessionID, candidateID)).toMatchObject({ status: "running", published: false })
    expect(yield* epoch(sessionID)).toBe(0)
    expect((yield* identities).map((row) => row.role)).toEqual(["candidate"])
  }),
)

it.effect("wrong, missing and deleted identities reject at fresh sequences", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const sessionID = Session.ID.make("ses_publication_reject")
    const candidateID = SessionMessage.ID.make("msg_reject_candidate")
    const summaryID = SessionMessage.ID.make("msg_reject_summary")
    const wrongSummary = SessionMessage.ID.make("msg_reject_wrong_summary")
    yield* insertSession(sessionID)
    yield* initializeEpoch(sessionID)
    yield* bus.publish(SessionEvent.Compaction.Started, { sessionID, reason: "auto", candidateID })
    yield* bus.publish(SessionEvent.Compaction.Ended, {
      sessionID,
      reason: "auto",
      text: "summary",
      candidateID,
      summaryID,
      checkpointMetadata: {},
    })

    expect(
      Exit.isFailure(
        yield* Effect.exit(
          bus.publish(SessionEvent.Compaction.Published, {
            sessionID,
            candidateID,
            summaryID: wrongSummary,
          }),
        ),
      ),
    ).toBe(true)
    expect(yield* readCompaction(sessionID, candidateID)).toMatchObject({ published: false })

    expect(
      Exit.isFailure(
        yield* Effect.exit(bus.publish(SessionEvent.Compaction.Published, { sessionID, candidateID, summaryID })),
      ),
    ).toBe(false)
    expect(yield* readCompaction(sessionID, candidateID)).toMatchObject({ published: true })

    // Late cancellation cleanup cannot downgrade a committed published pair.
    expect(
      Exit.isFailure(
        yield* Effect.exit(
          bus.publish(SessionEvent.Compaction.Failed, {
            sessionID,
            reason: "auto",
            candidateID,
            error: { type: "compaction.interrupted", message: "late" },
          }),
        ),
      ),
    ).toBe(true)
    expect(yield* readCompaction(sessionID, candidateID)).toMatchObject({ published: true })

    yield* db
      .delete(SessionMessageTable)
      .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.id, candidateID)))
      .run()
      .pipe(Effect.orDie)
    expect(
      Exit.isFailure(
        yield* Effect.exit(bus.publish(SessionEvent.Compaction.Published, { sessionID, candidateID, summaryID })),
      ),
    ).toBe(true)
    expect(yield* readCompaction(sessionID, candidateID)).toBeUndefined()
    expect((yield* identities).map((row) => row.role).sort()).toEqual(["candidate", "summary"])
  }),
)

it.effect("an identity cannot collide with a live ordinary message", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const sessionID = Session.ID.make("ses_identity_collision")
    const candidateID = SessionMessage.ID.make("msg_collision_candidate")
    const summaryID = SessionMessage.ID.make("msg_collision_summary")
    yield* insertSession(sessionID)
    yield* storeMessages(sessionID, [user(candidateID, "Already ordinary")], 1)
    expect(
      Exit.isFailure(
        yield* Effect.exit(bus.publish(SessionEvent.Compaction.Started, { sessionID, reason: "auto", candidateID })),
      ),
    ).toBe(true)
    expect(yield* identities).toEqual([])

    const secondSession = Session.ID.make("ses_identity_collision_two")
    const secondCandidate = SessionMessage.ID.make("msg_collision_candidate_two")
    yield* insertSession(secondSession)
    yield* bus.publish(SessionEvent.Compaction.Started, {
      sessionID: secondSession,
      reason: "auto",
      candidateID: secondCandidate,
    })
    yield* storeMessages(secondSession, [user(summaryID, "Summary ID is live")], 1)
    expect(
      Exit.isFailure(
        yield* Effect.exit(
          bus.publish(SessionEvent.Compaction.Ended, {
            sessionID: secondSession,
            reason: "auto",
            text: "summary",
            candidateID: secondCandidate,
            summaryID,
            checkpointMetadata: {},
          }),
        ),
      ),
    ).toBe(true)
    expect((yield* identities).map((row) => row.role)).toEqual(["candidate"])
    expect(yield* readCompaction(secondSession, secondCandidate)).toMatchObject({ status: "running" })
  }),
)

it.effect("a reserved identity cannot become an ordinary assistant row", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const sessionID = Session.ID.make("ses_publication_retype")
    const candidateID = SessionMessage.ID.make("msg_retype_candidate")
    yield* insertSession(sessionID)
    yield* initializeEpoch(sessionID)
    yield* bus.publish(SessionEvent.Compaction.Started, { sessionID, reason: "auto", candidateID })

    const rejected = yield* Effect.exit(
      bus.publish(SessionEvent.Step.Started, {
        sessionID,
        assistantMessageID: candidateID,
        agent: Agent.defaultID,
        model: Model.Ref.make({ providerID: Provider.ID.make("test"), id: Model.ID.make("model") }),
        started: 1,
      }),
    )
    expect(Exit.isFailure(rejected)).toBe(true)
    // A content update may rewrite assistant parts, never retype the reserved compaction row.
    yield* bus.publish(SessionEvent.MessageContentUpdated, { sessionID, messageID: candidateID, content: [] })
    const db = (yield* Database.Service).db
    const rows = yield* db
      .select()
      .from(SessionMessageTable)
      .where(eq(SessionMessageTable.session_id, sessionID))
      .all()
      .pipe(Effect.orDie)
    expect(rows.map((row) => row.type)).toEqual(["compaction"])
  }),
)

it.effect("reusing a deleted candidate at a fresh sequence rejects and keeps the reservation", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const sessionID = Session.ID.make("ses_publication_deleted")
    const candidateID = SessionMessage.ID.make("msg_deleted_candidate")
    yield* insertSession(sessionID)
    yield* bus.publish(SessionEvent.Compaction.Started, { sessionID, reason: "auto", candidateID })
    yield* db
      .delete(SessionMessageTable)
      .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.id, candidateID)))
      .run()
      .pipe(Effect.orDie)
    yield* bus.remove(sessionID)

    const reused = yield* Effect.exit(
      bus.publish(SessionEvent.Compaction.Started, { sessionID, reason: "auto", candidateID }),
    )
    expect(Exit.isFailure(reused)).toBe(true)
    expect((yield* identities).map((row) => row.id)).toEqual([candidateID])
    expect(
      yield* db
        .select()
        .from(SessionMessageTable)
        .where(eq(SessionMessageTable.session_id, sessionID))
        .all()
        .pipe(Effect.orDie),
    ).toEqual([])
  }),
)

it.effect("a failed deletion transaction neither removes the row nor releases its identity", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const sessionID = Session.ID.make("ses_publication_delete_rollback")
    const candidateID = SessionMessage.ID.make("msg_delete_rollback_candidate")
    yield* insertSession(sessionID)
    yield* bus.publish(SessionEvent.Compaction.Started, { sessionID, reason: "auto", candidateID })

    const failed = yield* Effect.exit(
      db.transaction(() =>
        Effect.gen(function* () {
          yield* db
            .delete(SessionMessageTable)
            .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.id, candidateID)))
            .run()
            .pipe(Effect.orDie)
          return yield* Effect.fail(new Error("deletion transaction rejected"))
        }),
      ),
    )
    expect(Exit.isFailure(failed)).toBe(true)
    expect(yield* readCompaction(sessionID, candidateID)).toMatchObject({ status: "running" })
    expect((yield* identities).map((row) => row.role)).toEqual(["candidate"])
    expect(
      Exit.isFailure(
        yield* Effect.exit(bus.publish(SessionEvent.Compaction.Started, { sessionID, reason: "auto", candidateID })),
      ),
    ).toBe(true)
  }),
)

unpersisted.effect("persist:false removal cannot resurrect a claimed identity", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const sessionID = Session.ID.make("ses_publication_unpersisted")
    const candidateID = SessionMessage.ID.make("msg_unpersisted_candidate")
    yield* insertSession(sessionID)
    yield* bus.publish(SessionEvent.Compaction.Started, { sessionID, reason: "auto", candidateID })
    yield* db
      .delete(SessionMessageTable)
      .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.id, candidateID)))
      .run()
      .pipe(Effect.orDie)
    yield* bus.remove(sessionID)

    expect(
      Exit.isFailure(
        yield* Effect.exit(bus.publish(SessionEvent.Compaction.Started, { sessionID, reason: "auto", candidateID })),
      ),
    ).toBe(true)
    expect((yield* identities).map((row) => row.id)).toEqual([candidateID])
  }),
)

it.effect("history rejects malformed markers without hiding the prior transcript", () =>
  Effect.gen(function* () {
    const db = (yield* Database.Service).db
    const store = yield* SessionStore.Service
    const sessionID = Session.ID.make("ses_history_markers")
    const keep = user(SessionMessage.ID.make("msg_history_keep"), "Visible question")
    const legacy = SessionMessage.CompactionCompleted.make({
      id: SessionMessage.ID.make("msg_history_legacy"),
      type: "compaction",
      status: "completed",
      reason: "auto",
      summary: "Legacy full summary",
      time: { created: DateTime.makeUnsafe(0) },
    })
    const unpublished = SessionMessage.CompactionCompleted.make({
      id: SessionMessage.ID.make("msg_history_unpublished"),
      type: "compaction",
      status: "completed",
      reason: "auto",
      summary: "Unpublished candidate",
      candidateID: SessionMessage.ID.make("msg_history_unpublished"),
      summaryID: SessionMessage.ID.make("msg_history_unpublished_summary"),
      published: false,
      time: { created: DateTime.makeUnsafe(0) },
    })
    const failed = SessionMessage.CompactionFailed.make({
      id: SessionMessage.ID.make("msg_history_failed"),
      type: "compaction",
      status: "failed",
      reason: "auto",
      error: { type: "unknown", message: "failed" },
      time: { created: DateTime.makeUnsafe(0) },
    })
    yield* insertSession(sessionID)
    yield* storeMessages(sessionID, [keep], 1)
    const { id: _legacyID, type: _legacyType, ...legacyData } = Schema.encodeSync(SessionMessage.Info)(legacy)
    const {
      id: _unpublishedID,
      type: _unpublishedType,
      ...unpublishedData
    } = Schema.encodeSync(SessionMessage.Info)(unpublished)
    const { id: _failedID, type: _failedType, ...failedData } = Schema.encodeSync(SessionMessage.Info)(failed)
    yield* db
      .insert(SessionMessageTable)
      .values([
        {
          id: legacy.id,
          session_id: sessionID,
          type: "compaction",
          seq: 2,
          time_created: 0,
          data: legacyData,
        },
        {
          id: unpublished.id,
          session_id: sessionID,
          type: "compaction",
          seq: 3,
          time_created: 0,
          data: {
            ...unpublishedData,
            candidateID: null,
            summaryID: null,
            published: true,
          } as unknown as typeof unpublishedData,
        },
        {
          id: failed.id,
          session_id: sessionID,
          type: "compaction",
          seq: 4,
          time_created: 0,
          data: failedData,
        },
        {
          id: SessionMessage.ID.make("msg_history_empty"),
          session_id: sessionID,
          type: "compaction",
          seq: 5,
          time_created: 0,
          data: {
            status: "completed",
            reason: "auto",
            summary: "\u00a0\u2003",
            time: { created: 0 },
          },
        },
      ])
      .run()
      .pipe(Effect.orDie)
    yield* Bus.reserveSequence(db, sessionID, 5)

    const context = yield* store.context(sessionID)
    expect(context[0]).toMatchObject({ type: "compaction", summary: "Legacy full summary" })
    expect(
      context.some(
        (message) =>
          message.type === "compaction" && (message as { summary?: string }).summary === "Unpublished candidate",
      ),
    ).toBe(false)
    expect(context.some((message) => message.type === "compaction" && message.status === "failed")).toBe(true)
  }),
)

it.effect("the malformed marker matrix never becomes a checkpoint", () =>
  Effect.gen(function* () {
    const db = (yield* Database.Service).db
    const store = yield* SessionStore.Service
    const sessionID = Session.ID.make("ses_history_malformed_matrix")
    const keep = user(SessionMessage.ID.make("msg_matrix_keep"), "Still visible")
    yield* insertSession(sessionID)
    yield* storeMessages(sessionID, [keep], 1)
    const base = {
      status: "completed",
      reason: "auto",
      summary: "candidate text",
      time: { created: 0 },
    }
    const rows = [
      { candidateID: "msg_matrix_candidate", published: true },
      { summaryID: "msg_matrix_summary", published: true },
      { candidateID: "msg_matrix_other", summaryID: "msg_matrix_summary_2", published: true },
      { candidateID: "msg_matrix_same", summaryID: "msg_matrix_same", published: true },
      { candidateID: null, summaryID: "msg_matrix_summary_3", published: true },
      { candidateID: "msg_matrix_unpublished", summaryID: "msg_matrix_summary_4", published: false },
      { published: true },
    ]
    yield* db
      .insert(SessionMessageTable)
      .values(
        rows.map((markers, index) => ({
          id: SessionMessage.ID.make(`msg_matrix_row_${index}`),
          session_id: sessionID,
          type: "compaction",
          seq: index + 2,
          time_created: 0,
          data: { ...base, ...markers },
        })) as never,
      )
      .run()
      .pipe(Effect.orDie)
    yield* Bus.reserveSequence(db, sessionID, rows.length + 1)

    expect((yield* store.context(sessionID)).map((message) => message.type)).toEqual(["user"])
    expect(yield* SessionHistory.load(db, sessionID, "latest")).toMatchObject([{ type: "user", text: "Still visible" }])
  }),
)

it.effect("legacy replay without retained-range evidence stays nonauthoritative", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const store = yield* SessionStore.Service
    const sessionID = Session.ID.make("ses_history_legacy_replay")
    const keep = user(SessionMessage.ID.make("msg_legacy_replay_keep"), "Prior transcript")
    yield* insertSession(sessionID)
    yield* storeMessages(sessionID, [keep], 1)
    yield* bus.replay({
      id: Event.ID.create(),
      type: Bus.versionedType(SessionEvent.Compaction.Ended.type, 1),
      created: 1,
      seq: 2,
      aggregateID: sessionID,
      data: { sessionID, reason: "manual", text: "Unproven cutoff" },
    })
    const context = yield* store.context(sessionID)
    expect(context).toMatchObject([{ type: "user", text: "Prior transcript" }])
    expect(context).not.toMatchObject([{ type: "compaction" }])
  }),
)

it.effect("fork copies the exact published pair, remaps keepID and strips parent-only lists", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const store = yield* SessionStore.Service
    const parentID = Session.ID.make("ses_fork_pair_parent")
    const childID = Session.ID.make("ses_fork_pair_child")
    const keepID = SessionMessage.ID.make("msg_fork_pair_keep")
    const candidateID = SessionMessage.ID.make("msg_fork_pair_candidate")
    const summaryID = SessionMessage.ID.make("msg_fork_pair_summary")
    yield* insertSession(parentID)
    yield* storeMessages(parentID, [user(keepID, "Kept question")], 1)
    yield* Bus.reserveSequence(db, parentID, 1)
    yield* bus.publish(SessionEvent.Compaction.Started, { sessionID: parentID, reason: "auto", candidateID })
    yield* bus.publish(SessionEvent.Compaction.Ended, {
      sessionID: parentID,
      reason: "auto",
      text: "summary",
      candidateID,
      summaryID,
      checkpointMetadata: {
        keepID,
        subagents: [{ sessionID: "ses_child" }],
        background: [{ id: "job_1" }],
      },
    })
    yield* bus.publish(SessionEvent.Compaction.Published, { sessionID: parentID, candidateID, summaryID })

    const forkEvent = yield* bus.publish(SessionEvent.Forked, {
      sessionID: childID,
      parentID,
      boundary: { type: "through", messageID: candidateID },
    })
    const forkedID = (seq: number) => SessionMessage.ID.make(`${SessionMessage.ID.fromEvent(forkEvent.id)}_${seq}`)
    const [child] = yield* store.context(childID)
    expect(child).toMatchObject({
      id: forkedID(2),
      type: "compaction",
      status: "completed",
      candidateID: forkedID(2),
      summaryID: SessionMessage.ID.make(`${forkedID(2)}_summary`),
      published: true,
      metadata: { keepID: forkedID(1) },
    })
    expect(child.metadata).not.toHaveProperty("subagents")
    expect(child.metadata).not.toHaveProperty("background")
    const childIdentities = yield* db
      .select()
      .from(SessionCompactionIdentityTable)
      .where(eq(SessionCompactionIdentityTable.session_id, childID))
      .orderBy(asc(SessionCompactionIdentityTable.id))
      .all()
      .pipe(Effect.orDie)
    expect(childIdentities.map((row) => [row.id, row.role])).toEqual([
      [forkedID(2), "candidate"],
      [SessionMessage.ID.make(`${forkedID(2)}_summary`), "summary"],
    ])
  }),
)

it.effect("fork excludes an unresolved keepID and still preserves the ordinary prefix", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const store = yield* SessionStore.Service
    const parentID = Session.ID.make("ses_fork_missing_parent")
    const childID = Session.ID.make("ses_fork_missing_child")
    const candidateID = SessionMessage.ID.make("msg_fork_missing_candidate")
    const summaryID = SessionMessage.ID.make("msg_fork_missing_summary")
    const keep = user(SessionMessage.ID.make("msg_fork_missing_keep"), "Ordinary prefix")
    yield* insertSession(parentID)
    yield* storeMessages(parentID, [keep], 1)
    yield* Bus.reserveSequence(db, parentID, 1)
    // A malformed historical pair whose keepID cannot resolve is not authority in the parent either.
    const {
      id: _candidateID,
      type: _candidateType,
      ...data
    } = Schema.encodeSync(SessionMessage.Info)(
      SessionMessage.CompactionCompleted.make({
        id: candidateID,
        type: "compaction",
        status: "completed",
        reason: "auto",
        summary: "Unprovable summary",
        candidateID,
        summaryID,
        published: true,
        metadata: { keepID: SessionMessage.ID.make("msg_missing_keep") },
        time: { created: DateTime.makeUnsafe(0) },
      }),
    )
    yield* db
      .insert(SessionMessageTable)
      .values({ id: candidateID, session_id: parentID, type: "compaction", seq: 2, time_created: 0, data })
      .run()
      .pipe(Effect.orDie)
    yield* Bus.reserveSequence(db, parentID, 2)
    expect((yield* store.context(parentID)).map((message) => message.type)).toEqual(["user"])

    yield* bus.publish(SessionEvent.Forked, {
      sessionID: childID,
      parentID,
      boundary: { type: "through", messageID: candidateID },
    })
    expect((yield* store.context(childID)).map((message) => message.type)).toEqual(["user"])
  }),
)

it.effect("fork excludes running compactions and rows beyond its boundary", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const store = yield* SessionStore.Service
    const parentID = Session.ID.make("ses_fork_boundary_parent")
    const childID = Session.ID.make("ses_fork_boundary_child")
    const keep = user(SessionMessage.ID.make("msg_fork_boundary_keep"), "Boundary")
    const running = SessionMessage.CompactionRunning.make({
      id: SessionMessage.ID.make("msg_fork_boundary_running"),
      type: "compaction",
      status: "running",
      reason: "auto",
      summary: "",
      time: { created: DateTime.makeUnsafe(0) },
    })
    yield* insertSession(parentID)
    yield* storeMessages(parentID, [keep, running], 1)
    yield* bus.publish(SessionEvent.Forked, {
      sessionID: childID,
      parentID,
      boundary: { type: "before", messageID: running.id },
    })
    expect((yield* store.context(childID)).map((message) => message.type)).toEqual(["user"])
  }),
)

it.effect("fork rejects a reserved destination identity at its copied-row boundary and rolls back", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const parentID = Session.ID.make("ses_fork_collision_parent")
    const childID = Session.ID.make("ses_fork_collision_child")
    const reservationID = Session.ID.make("ses_fork_collision_reservation")
    const keepID = SessionMessage.ID.make("msg_fork_collision_keep")
    const eventID = Event.ID.make("evt_fork_collision")
    const reservedDestination = SessionMessage.ID.make(`${SessionMessage.ID.fromEvent(eventID)}_1`)
    yield* insertSession(parentID)
    yield* storeMessages(parentID, [user(keepID, "Boundary row")], 1)
    yield* insertSession(reservationID)
    yield* bus.publish(SessionEvent.Compaction.Started, {
      sessionID: reservationID,
      reason: "auto",
      candidateID: reservedDestination,
    })

    const forked = yield* Effect.exit(
      bus.publish(
        SessionEvent.Forked,
        {
          sessionID: childID,
          parentID,
          boundary: { type: "through", messageID: keepID },
        },
        { id: eventID },
      ),
    )
    expect(Exit.isFailure(forked)).toBe(true)
    expect(
      yield* db.select().from(SessionTable).where(eq(SessionTable.id, childID)).get().pipe(Effect.orDie),
    ).toBeUndefined()
    expect(
      yield* db
        .select()
        .from(SessionMessageTable)
        .where(eq(SessionMessageTable.session_id, childID))
        .all()
        .pipe(Effect.orDie),
    ).toEqual([])
    expect(
      yield* db
        .select()
        .from(SessionMessageTable)
        .where(eq(SessionMessageTable.id, reservedDestination))
        .get()
        .pipe(Effect.orDie),
    ).toMatchObject({ session_id: reservationID, type: "compaction" })
    expect((yield* identities).map((row) => [row.id, row.role])).toEqual([[reservedDestination, "candidate"]])
  }),
)

it.effect("fork does not remap a keepID to an unsettled row excluded from the child copy", () =>
  Effect.gen(function* () {
    const bus = yield* Bus.Service
    const db = (yield* Database.Service).db
    const store = yield* SessionStore.Service
    const parentID = Session.ID.make("ses_fork_unsettled_parent")
    const childID = Session.ID.make("ses_fork_unsettled_child")
    const keepID = SessionMessage.ID.make("msg_fork_unsettled_keep")
    const unsettledID = SessionMessage.ID.make("msg_fork_unsettled_assistant")
    const candidateID = SessionMessage.ID.make("msg_fork_unsettled_candidate")
    const summaryID = SessionMessage.ID.make("msg_fork_unsettled_summary")
    const unsettled = SessionMessage.Assistant.make({
      id: unsettledID,
      type: "assistant",
      agent: Agent.defaultID,
      model: Model.Ref.make({ providerID: Provider.ID.make("test"), id: Model.ID.make("model") }),
      content: [],
      time: { created: DateTime.makeUnsafe(0) },
    })
    yield* insertSession(parentID)
    yield* storeMessages(parentID, [user(keepID, "Copied prefix"), unsettled], 1)
    yield* Bus.reserveSequence(db, parentID, 2)
    yield* bus.publish(SessionEvent.Compaction.Started, { sessionID: parentID, reason: "auto", candidateID })
    yield* bus.publish(SessionEvent.Compaction.Ended, {
      sessionID: parentID,
      reason: "auto",
      text: "Summary needs the unsettled row",
      candidateID,
      summaryID,
      checkpointMetadata: { keepID: unsettledID },
    })
    yield* bus.publish(SessionEvent.Compaction.Published, { sessionID: parentID, candidateID, summaryID })
    expect((yield* store.context(parentID)).map((message) => message.type)).toEqual(["compaction"])
    expect(
      yield* db
        .select({ type: SessionMessageTable.type })
        .from(SessionMessageTable)
        .where(eq(SessionMessageTable.session_id, parentID))
        .orderBy(asc(SessionMessageTable.seq))
        .all()
        .pipe(Effect.orDie),
    ).toEqual([{ type: "user" }, { type: "assistant" }, { type: "compaction" }])

    yield* bus.publish(SessionEvent.Forked, {
      sessionID: childID,
      parentID,
      boundary: { type: "through", messageID: candidateID },
    })
    const childRows = yield* db
      .select()
      .from(SessionMessageTable)
      .where(eq(SessionMessageTable.session_id, childID))
      .all()
      .pipe(Effect.orDie)
    const copiedCompaction = childRows.find((row) => row.type === "compaction")
    expect(copiedCompaction?.data.metadata).toMatchObject({ keepID: unsettledID })
    expect(childRows.some((row) => row.type === "assistant")).toBe(false)
    expect((yield* store.context(childID)).map((message) => message.type)).toEqual(["user"])
  }),
)

test("persist:false deletion and a real process reopen cannot resurrect a claimed identity", async () => {
  await using tmp = await tmpdir()
  const filename = path.join(tmp.path, "publication.sqlite")
  const sessionID = Session.ID.make("ses_publication_reopen")
  const candidateID = SessionMessage.ID.make("msg_reopen_candidate")

  const build = () =>
    AppNodeBuilder.build(LayerNode.group([Database.node, Bus.node, SessionProjector.node]), [
      Database.node.replace(Database.configured({ path: filename })),
      Bus.node.replace(Bus.configured({ persist: false })),
    ])
  const run = <A, E>(effect: Effect.Effect<A, E, unknown>) =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const context = yield* Layer.build(build())
          return yield* effect.pipe(Effect.provide(context))
        }),
      ) as Effect.Effect<A, E, never>,
    )

  await run(
    Effect.gen(function* () {
      const bus = yield* Bus.Service
      const db = (yield* Database.Service).db
      yield* insertSession(sessionID)
      yield* bus.publish(SessionEvent.Compaction.Started, { sessionID, reason: "auto", candidateID })
      yield* db
        .delete(SessionMessageTable)
        .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.id, candidateID)))
        .run()
        .pipe(Effect.orDie)
      yield* bus.remove(sessionID)
    }),
  )

  const reopened = await run(
    Effect.exit(
      Effect.gen(function* () {
        const bus = yield* Bus.Service
        yield* bus.publish(SessionEvent.Compaction.Started, { sessionID, reason: "auto", candidateID })
      }),
    ),
  )
  expect(Exit.isFailure(reopened)).toBe(true)

  const stored = await run(
    Effect.gen(function* () {
      const db = (yield* Database.Service).db
      return yield* db.select().from(SessionCompactionIdentityTable).all().pipe(Effect.orDie)
    }),
  )
  expect(stored.map((row) => [row.id, row.role])).toEqual([[candidateID, "candidate"]])
})
