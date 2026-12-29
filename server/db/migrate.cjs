/* eslint-disable no-console */
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Client } = require('pg');
const { pgSslOptionsFromEnv } = require('./pg-ssl-options.cjs');
const { migrateLegacyGlobalMigrationHistory } = require('./legacy-compat.cjs');

const MIGRATION_LOCK_NAMESPACE = 1111901778;
const MIGRATION_LOCK_ID = 1;

const databaseUrl = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('[BRISABASE DATABASE ERROR] DATABASE_MIGRATION_URL or DATABASE_URL is required.');
  process.exit(1);
}

function destructive(sql) {
  return /\bDROP\s+(?:TABLE|SCHEMA|DATABASE|INDEX|TYPE)\b|\bTRUNCATE\b|\bALTER\s+TABLE\b[\s\S]*?\bDROP\s+COLUMN\b/i.test(sql);
}


async function main() {
  const client = new Client({ connectionString: databaseUrl, ssl: pgSslOptionsFromEnv(databaseUrl) });
  await client.connect();
  try {
    const runtimeRole=process.env.BRISABASE_MIGRATION_RUNTIME_ROLE;
    if(runtimeRole){
      if(!/^[a-z_][a-z0-9_]{0,62}$/.test(runtimeRole))throw new Error('Invalid restricted runtime role.');
      const check=await client.query(`SELECT current_user<>r.rolname AND current_user=session_user
        AND pg_has_role(current_user,d.datdba,'USAGE') AND NOT m.rolsuper
        AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls)
        AND NOT pg_has_role(r.rolname,current_user,'MEMBER')
        AND NOT has_schema_privilege(r.rolname,'public','CREATE') AS safe
        FROM pg_roles r CROSS JOIN pg_roles m CROSS JOIN pg_database d
        WHERE r.rolname=$1 AND m.rolname=current_user AND d.datname=current_database()`,[runtimeRole]);
      if(check.rows[0]?.safe!==true)throw new Error('Migration/runtime role separation is not safe.');
    }
    const legacy = await migrateLegacyGlobalMigrationHistory(client, MIGRATION_LOCK_NAMESPACE, MIGRATION_LOCK_ID);
    if (legacy.removedLegacy) console.log(`[BRISABASE] migrated ${legacy.migrated} legacy migration history row(s).`);
    const directory = path.join(__dirname, 'migrations');
    const files = (await fs.readdir(directory)).filter((file) => /^\d+_.+\.sql$/.test(file)).sort();
    for (const file of files) {
      const sql = await fs.readFile(path.join(directory, file), 'utf8');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex');
      const existing = await client.query('SELECT checksum FROM brisabase_schema_migrations WHERE version = $1', [file]);
      if (existing.rowCount) {
        if (existing.rows[0].checksum !== checksum) throw new Error(`Migration checksum mismatch: ${file}`);
        continue;
      }
      if (destructive(sql) && process.env.BRISABASE_ALLOW_DESTRUCTIVE_MIGRATIONS !== 'true') {
        throw new Error(`Migration ${file} contains a destructive operation. Set BRISABASE_ALLOW_DESTRUCTIVE_MIGRATIONS=true only after a verified backup and explicit review.`);
      }
      await client.query('BEGIN');
      try {
        await client.query('SELECT pg_advisory_xact_lock($1, $2)', [MIGRATION_LOCK_NAMESPACE, MIGRATION_LOCK_ID]);
        const lockedExisting = await client.query('SELECT checksum FROM brisabase_schema_migrations WHERE version = $1', [file]);
        if (lockedExisting.rowCount) {
          if (lockedExisting.rows[0].checksum !== checksum) throw new Error(`Migration checksum mismatch: ${file}`);
          await client.query('COMMIT');
          continue;
        }
        await client.query(sql);
        await client.query('INSERT INTO brisabase_schema_migrations(version, checksum) VALUES($1, $2)', [file, checksum]);
        await client.query('COMMIT');
        console.log(`[BRISABASE] migration applied: ${file}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
    if(runtimeRole){
      // Grant only DML on platform tables and sequence access. Never grant
      // ownership, DDL, TRUNCATE or migration-history mutation to the runtime.
      // Reapply in one transaction after every reviewed migration run.
      const role='"'+runtimeRole+'"';
      await client.query('BEGIN');
      try{
        await client.query('GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO '+role);
        await client.query('GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO '+role);
        await client.query('REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.brisabase_schema_migrations FROM '+role);
        await client.query('COMMIT');
      }catch(e){await client.query('ROLLBACK');throw e;}
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('[BRISABASE DATABASE ERROR]', error.message);
  process.exit(1);
});
