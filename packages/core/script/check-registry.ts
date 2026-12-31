// Exercise the consumer's existing-database path. Loading either implementation
// directly here would also pass when its generated registration is missing.
import { strict as assert } from "node:assert"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { SqliteClient } from "@effect/sql-sqlite-bun"
import { EffectDrizzleSqlite } from "@opencode/core/database/drizzle"
import { DatabaseMigration } from "@opencode/core/database/migration"
import { Global } from "@opencode/util/global"
import { sql } from "drizzle-orm"
import { Effect } from "effect"

// The selected upstream, not the generated registry under test, determines
// whether the env_secrets experiment has already been retired.
const policy = process.env.OPENCODE_TEST_ENV_SECRET
assert(policy === "retained" || policy === "cleared", "Use script/n.py to select the upstream database contract")
const secrets = policy === "cleared" ? [] : [{ value: "disposable" }]
const dir = mkdtempSync(join(tmpdir(), "registry-"))
const run = (prepare: boolean) => Effect.runPromise(
  Effect.gen(function* () {
    const db = yield* EffectDrizzleSqlite.makeWithDefaults()
    if (prepare) {
      // Start with the project's schema, roll back just these two effects
      // and journal entries, then close and reopen the database.
      yield* DatabaseMigration.apply(db, { legacyCredentials: false })
      yield* db.run(sql`DROP TABLE session_compaction_identity`)
      yield* db.run(sql`DELETE FROM migration WHERE id IN
        ('20261202122935_compaction_identity', '20261220221803_clear_env_secret')`)
      yield* db.run(sql`INSERT INTO env_secret (id,name,scope,scope_key,value,time_created,time_updated)
        VALUES ('one','API_KEY','global','global','disposable',1,1)`)
      yield* db.run(sql`INSERT INTO project (id,worktree,time_created,time_updated,sandboxes) VALUES ('p','/',0,0,'[]')`)
      yield* db.run(sql`INSERT INTO session_v2 (id,project_id,slug,directory,version,time_created,time_updated)
        VALUES ('ses_live','p','live','/','1',0,0)`)
      yield* db.run(sql`INSERT INTO session_message (id,session_id,type,seq,time_created,time_updated,data) VALUES
        ('msg_live','ses_live','compaction',1,0,0,'{"candidateID":"msg_live","summaryID":"msg_summary","status":"completed","published":true}'),
        ('msg_old','ses_live','compaction',2,0,0,'{"status":"completed","summary":"legacy"}'),
        ('msg_wrong','ses_live','compaction',3,0,0,'{"candidateID":"msg_other","summaryID":"msg_fake","status":"completed"}')`)
      yield* db.run(sql`INSERT INTO event_sequence (aggregate_id,seq) VALUES ('ses_deleted',3)`)
      yield* db.run(sql`INSERT INTO event (id,aggregate_id,seq,type,data) VALUES
        ('ev1','ses_deleted',1,'session.compaction.ended.1','{"candidateID":"msg_gone","summaryID":"msg_saved"}'),
        ('ev2','ses_deleted',2,'session.compaction.ended.1','{"summaryID":"msg_orphan"}'),
        ('ev3','ses_deleted',3,'session.compaction.ended.1','{"candidateID":"msg_old","summaryID":"msg_collision"}')`)
      return
    }

    assert.deepEqual(yield* db.all(sql`SELECT value FROM env_secret`), [{ value: "disposable" }])
    yield* DatabaseMigration.apply(db)
    assert.deepEqual(yield* db.all(sql`SELECT value FROM env_secret`), secrets)
    const recorded = yield* db.all(sql`SELECT id FROM migration WHERE id = '20261220221803_clear_env_secret'`)
    assert.equal(recorded.length, policy === "cleared" ? 1 : 0)
    console.log("existing database env_secret " + policy)
    const identities = sql`SELECT id,session_id,candidate_id,role FROM session_compaction_identity ORDER BY id`
    const expected = [
      { id: "msg_gone", session_id: "ses_deleted", candidate_id: "msg_gone", role: "candidate" },
      { id: "msg_live", session_id: "ses_live", candidate_id: "msg_live", role: "candidate" },
      { id: "msg_saved", session_id: "ses_deleted", candidate_id: "msg_gone", role: "summary" },
      { id: "msg_summary", session_id: "ses_live", candidate_id: "msg_live", role: "summary" },
    ]
    assert.deepEqual(yield* db.all(identities), expected, "compaction identities differ")
    console.log("compaction retained=2 deleted=2 fabricated=0")
    const journal = sql`SELECT id,time_completed FROM migration ORDER BY id`
    const before = yield* db.all(journal)
    const changes = sql`SELECT total_changes() AS writes`
    const writes = yield* db.get(changes)
    yield* DatabaseMigration.apply(db)
    assert.deepEqual(yield* db.get(changes), writes)
    assert.deepEqual(yield* db.all(journal), before)
    assert.deepEqual(yield* db.all(identities), expected)
    assert.deepEqual(yield* db.all(sql`SELECT value FROM env_secret`), secrets)
    console.log("registry reapply writes=0")
  }).pipe(
    Effect.provideService(Global.Service, Global.make({ data: dir })),
    Effect.provide(SqliteClient.layer({ filename: join(dir, "existing.sqlite"), disableWAL: true })),
    Effect.scoped,
  ),
)

try {
  await run(true)
  await run(false)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
