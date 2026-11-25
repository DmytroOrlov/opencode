import type { DatabaseMigration } from "../migration.js"

const migration: DatabaseMigration.Migration = {
  id: "20261202122935_compaction_identity",
  statements: [
    `
        CREATE TABLE \`session_compaction_identity\` (
          \`id\` text PRIMARY KEY,
          \`session_id\` text NOT NULL,
          \`candidate_id\` text NOT NULL,
          \`role\` text NOT NULL
        );
      `,
    `CREATE INDEX \`session_compaction_identity_owner_idx\` ON \`session_compaction_identity\` (\`session_id\`,\`candidate_id\`);`,
    // Retained message rows can prove a candidate only when the row itself is that candidate. A row without
    // markers cannot be upgraded by inventing an ID that never existed.
    `
      INSERT OR IGNORE INTO \`session_compaction_identity\` (\`id\`, \`session_id\`, \`candidate_id\`, \`role\`)
      SELECT m.\`id\`, m.\`session_id\`, m.\`id\`, 'candidate'
      FROM \`session_message\` m
      WHERE m.\`type\` = 'compaction'
        AND json_type(m.\`data\`, '$.candidateID') = 'text'
        AND json_extract(m.\`data\`, '$.candidateID') = m.\`id\`
        AND m.\`id\` LIKE 'msg_%'
    `,
    `
      INSERT OR IGNORE INTO \`session_compaction_identity\` (\`id\`, \`session_id\`, \`candidate_id\`, \`role\`)
      SELECT json_extract(m.\`data\`, '$.summaryID'), m.\`session_id\`, m.\`id\`, 'summary'
      FROM \`session_message\` m
      WHERE m.\`type\` = 'compaction'
        AND json_type(m.\`data\`, '$.candidateID') = 'text'
        AND json_extract(m.\`data\`, '$.candidateID') = m.\`id\`
        AND m.\`id\` LIKE 'msg_%'
        AND json_type(m.\`data\`, '$.summaryID') = 'text'
        AND json_extract(m.\`data\`, '$.summaryID') LIKE 'msg_%'
        AND json_extract(m.\`data\`, '$.summaryID') <> m.\`id\`
        AND json_type(m.\`data\`, '$.status') = 'text'
        AND json_extract(m.\`data\`, '$.status') = 'completed'
        AND EXISTS (
          SELECT 1 FROM \`session_compaction_identity\` candidate
          WHERE candidate.\`id\` = m.\`id\`
            AND candidate.\`session_id\` = m.\`session_id\`
            AND candidate.\`role\` = 'candidate'
        )
        AND NOT EXISTS (
          SELECT 1 FROM \`session_message\` live
          WHERE live.\`id\` = json_extract(m.\`data\`, '$.summaryID')
        )
        AND NOT EXISTS (
          SELECT 1 FROM \`session_compaction_identity\` existing
          WHERE existing.\`id\` = json_extract(m.\`data\`, '$.summaryID')
        )
    `,
    // Optional event retention may still hold identities whose message rows no longer exist, for example after a
    // revert or deletion. Preserve only exact marker evidence and never overwrite a live message identity.
    `
      INSERT OR IGNORE INTO \`session_compaction_identity\` (\`id\`, \`session_id\`, \`candidate_id\`, \`role\`)
      SELECT json_extract(e.\`data\`, '$.candidateID'), e.\`aggregate_id\`, json_extract(e.\`data\`, '$.candidateID'), 'candidate'
      FROM \`event\` e
      WHERE e.\`type\` LIKE 'session.compaction.%'
        AND e.\`aggregate_id\` LIKE 'ses_%'
        AND json_type(e.\`data\`, '$.candidateID') = 'text'
        AND json_extract(e.\`data\`, '$.candidateID') LIKE 'msg_%'
        AND NOT EXISTS (
          SELECT 1 FROM \`session_compaction_identity\` existing
          WHERE existing.\`id\` = json_extract(e.\`data\`, '$.candidateID')
        )
        AND NOT EXISTS (
          SELECT 1 FROM \`session_message\` live
          WHERE live.\`id\` = json_extract(e.\`data\`, '$.candidateID')
        )
    `,
    `
      INSERT OR IGNORE INTO \`session_compaction_identity\` (\`id\`, \`session_id\`, \`candidate_id\`, \`role\`)
      SELECT json_extract(e.\`data\`, '$.summaryID'), e.\`aggregate_id\`, json_extract(e.\`data\`, '$.candidateID'), 'summary'
      FROM \`event\` e
      WHERE (e.\`type\` LIKE 'session.compaction.ended.%' OR e.\`type\` LIKE 'session.compaction.published.%')
        AND e.\`aggregate_id\` LIKE 'ses_%'
        AND json_type(e.\`data\`, '$.candidateID') = 'text'
        AND json_type(e.\`data\`, '$.summaryID') = 'text'
        AND json_extract(e.\`data\`, '$.candidateID') LIKE 'msg_%'
        AND json_extract(e.\`data\`, '$.summaryID') LIKE 'msg_%'
        AND json_extract(e.\`data\`, '$.candidateID') <> json_extract(e.\`data\`, '$.summaryID')
        AND EXISTS (
          SELECT 1 FROM \`session_compaction_identity\` candidate
          WHERE candidate.\`id\` = json_extract(e.\`data\`, '$.candidateID')
            AND candidate.\`session_id\` = e.\`aggregate_id\`
            AND candidate.\`role\` = 'candidate'
        )
        AND NOT EXISTS (
          SELECT 1 FROM \`session_compaction_identity\` existing
          WHERE existing.\`id\` = json_extract(e.\`data\`, '$.summaryID')
        )
        AND NOT EXISTS (
          SELECT 1 FROM \`session_message\` live
          WHERE live.\`id\` = json_extract(e.\`data\`, '$.summaryID')
        )
    `,
  ],
}

export default migration
