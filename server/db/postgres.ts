import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Pool, PoolClient } from 'pg';
import { config } from '../config';
import { pgSslOptionsFromEnv } from './pg-ssl-options.cjs';
import { migrateLegacyGlobalMigrationHistory } from './legacy-compat.cjs';

const MIGRATION_LOCK_NAMESPACE = 1111901778; // Stable signed int32 namespace retained across upgrades.
const MIGRATION_LOCK_ID = 1;

function destructiveMigration(sql: string): boolean {
  return /\bDROP\s+(?:TABLE|SCHEMA|DATABASE|INDEX|TYPE)\b|\bTRUNCATE\b|\bALTER\s+TABLE\b[\s\S]*?\bDROP\s+COLUMN\b/i.test(sql);
}

export class PostgresRuntime {
  private pool: Pool | null = null;
  private initialized = false;
  private isolatedEditorConnections = 0;

  private requirePool(): Pool {
    if (!this.pool) throw new Error('[BRISABASE DATABASE ERROR] PostgreSQL has not been initialized.');
    return this.pool;
  }

  public async initialize(): Promise<void> {
    if (this.initialized) return;
    if (!config.databaseUrl) throw new Error('[BRISABASE DATABASE ERROR] DATABASE_URL is required.');
    this.pool = new Pool({
      connectionString: config.databaseUrl,
      min: config.database.poolMin,
      max: config.database.poolMax,
      ssl: pgSslOptionsFromEnv(config.databaseUrl),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
    try {
      await this.pool.query('SELECT 1');
      if (config.production) {
        const role = await this.pool.query<{ current_user: string; rolsuper: boolean }>('SELECT current_user, rolsuper FROM pg_roles WHERE rolname=current_user');
        if (role.rows[0]?.rolsuper) throw new Error('The application DATABASE_URL must use a non-superuser PostgreSQL role.');
      }
      // Opt-in for a separately provisioned schema owner. Runtime never
      // receives migration credentials or executes global migrations in this mode.
      if(process.env.BRISABASE_EXTERNAL_MIGRATIONS==='true'){
        if(process.env.DATABASE_MIGRATION_URL)throw new Error('External migration mode forbids migration credentials in runtime.');
        await this.verifyExternalMigrations();
      }else await this.migrate();
      this.initialized = true;
    } catch (error) {
      await this.pool.end().catch(() => undefined);
      this.pool = null;
      throw new Error(`[BRISABASE DATABASE ERROR] ${error instanceof Error ? error.message : 'Unable to connect to PostgreSQL.'}`);
    }
  }

  public async query<T = Record<string, unknown>>(text: string, values: unknown[] = []): Promise<T[]> {
    const result = await this.requirePool().query(text, values);
    return result.rows as T[];
  }

  public async execute(text: string, values: unknown[] = []): Promise<void> {
    await this.requirePool().query(text, values);
  }

  public async transaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.requirePool().connect();
    let discard = false;
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL standard_conforming_strings = on');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); }
      catch { discard = true; }
      throw error;
    } finally {
      // A broken transaction must never return an uncertain connection to the pool.
      client.release(discard);
    }
  }

  /** Dedicated credentials are provisioned by an operator, never by the API.
   * When configured, missing or unsafe credentials fail closed. No owner fallback.
   */
  public sqlEditorIsolationEnabled():boolean {
    return process.env.BRISABASE_SQL_EDITOR_ISOLATION==='true';
  }

  private editorConnectionString(schema:string):{url:string;role:string}{
    if(!/^bb_[a-f0-9]{24}$/.test(schema))throw new Error('Invalid restricted SQL editor scope.');
    const role='bb_sql_'+schema.slice(3);
    let value:unknown;
    try{
      const entries=JSON.parse(process.env.BRISABASE_SQL_EDITOR_CONNECTIONS||'{}');
      if(!entries||typeof entries!=='object'||Array.isArray(entries)||!Object.hasOwn(entries,schema))throw new Error();
      value=entries[schema];
      if(typeof value!=='string'||value.length>4096)throw new Error();
      const target=new URL(value), runtime=new URL(config.databaseUrl);
      if(!['postgres:','postgresql:'].includes(target.protocol)||target.host!==runtime.host||target.pathname!==runtime.pathname||target.hash||decodeURIComponent(target.username)!==role||!target.password||target.search)throw new Error();
      // TLS is inherited from the runtime configuration, never downgraded by a tenant URL.
      if(decodeURIComponent(runtime.username)===role)throw new Error();
      return {url:value,role};
    }catch{throw new Error('Restricted SQL editor credentials are missing or invalid for this environment.');}
  }

  /** PostgreSQL itself verifies the dedicated login's privileges before any user SQL.
   * The role cannot create objects, change identities or use another tenant namespace.
   * Provisioners must also review trusted schema definitions and dependencies.
   */
  private async verifyEditorRole(client:PoolClient,schema:string,role:string):Promise<void>{
    const check=await client.query<{safe:boolean}>(`
      SELECT current_user=$2 AND session_user=$2 AND r.rolcanlogin
        AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls)
        AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid)
        AND NOT pg_catalog.has_database_privilege(current_user,current_database(),'CREATE')
        AND NOT pg_catalog.has_database_privilege(current_user,current_database(),'TEMP')
        AND NOT pg_catalog.pg_has_role(current_user,d.datdba,'MEMBER')
        AND pg_catalog.has_schema_privilege(current_user,$1,'USAGE')
        AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_namespace n
          WHERE pg_catalog.has_schema_privilege(current_user,n.oid,'CREATE')
            OR (n.nspname<>$1 AND n.nspname NOT IN ('pg_catalog','information_schema')
              AND pg_catalog.has_schema_privilege(current_user,n.oid,'USAGE')))
        AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname=$1 AND (c.relowner=r.oid OR c.relkind='f'
            OR (c.relkind='v' AND NOT COALESCE('security_invoker=true'=ANY(c.reloptions),false))))
        AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
          WHERE n.nspname=$1 AND (p.prosecdef OR p.proowner=r.oid))
        AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid
          JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace JOIN pg_catalog.pg_proc p ON p.oid=t.tgfoid
          WHERE n.nspname=$1 AND p.prosecdef)
        AS safe
      FROM pg_catalog.pg_roles r JOIN pg_catalog.pg_database d ON d.datname=current_database()
      WHERE r.rolname=current_user`,[schema,role]);
    if(check.rows[0]?.safe!==true)throw new Error('Restricted SQL editor role failed the least-privilege checks.');
  }

  /** A separate authenticated connection, not SET ROLE on the shared runtime pool.
   * Bounded disposable pools ensure that connection state cannot cross projects.
   */
  public async sqlEditorTransaction<T>(schema:string,isolated:boolean,callback:(client:PoolClient)=>Promise<T>):Promise<T>{
    if(!isolated){
      if(this.sqlEditorIsolationEnabled())throw new Error('Restricted SQL editor mode cannot fall back to the runtime role.');
      return this.transaction(callback);
    }
    const {url,role}=this.editorConnectionString(schema);
    if(this.isolatedEditorConnections>=8)throw new Error('Restricted SQL editor connection limit reached.');
    this.isolatedEditorConnections++;
    let pool:Pool|undefined,client:PoolClient|undefined;
    try{
      try{
        pool=new Pool({connectionString:url,ssl:pgSslOptionsFromEnv(config.databaseUrl),max:1,connectionTimeoutMillis:5000,idleTimeoutMillis:1000});
        client=await pool.connect();
      }catch{throw new Error('Restricted SQL editor connection unavailable.');}
      await client.query('BEGIN');
      await client.query('SET LOCAL standard_conforming_strings = on');
      await client.query("SET LOCAL statement_timeout = '5000ms'");
      await this.verifyEditorRole(client,schema,role);
      const result=await callback(client);
      await client.query('COMMIT');
      return result;
    }catch(error){
      if(client)await client.query('ROLLBACK').catch(()=>undefined);
      throw error;
    }finally{
      try{if(client)client.release(true);if(pool)await pool.end();}
      finally{this.isolatedEditorConnections--;}
    }
  }

  private async verifyExternalMigrations():Promise<void>{
    const pool=this.requirePool();
    const result=await pool.query<{safe:boolean}>(`
      SELECT NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls)
        AND current_user=session_user
        AND NOT pg_has_role(current_user,d.datdba,'MEMBER')
        AND NOT has_schema_privilege(current_user,'public','CREATE')
        AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f') AND pg_has_role(current_user,c.relowner,'MEMBER'))
        AND NOT has_table_privilege(current_user,'public.brisabase_schema_migrations','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        AS safe
      FROM pg_catalog.pg_roles r JOIN pg_catalog.pg_database d ON d.datname=current_database() WHERE r.rolname=current_user`);
    if(result.rows[0]?.safe!==true)throw new Error('External migration mode requires a restricted non-owner runtime role.');
    const directory=path.join(process.cwd(),'server','db','migrations');
    const files=(await fs.readdir(directory)).filter(file=>/^\d+_.+\.sql$/.test(file)).sort();
    const history=await pool.query<{version:string;checksum:string}>('SELECT version,checksum FROM public.brisabase_schema_migrations');
    const checksums=new Map(history.rows.map(row=>[row.version,row.checksum]));
    if(checksums.size!==files.length)throw new Error('External migration history does not match this release.');
    for(const file of files){
      const checksum=crypto.createHash('sha256').update(await fs.readFile(path.join(directory,file),'utf8')).digest('hex');
      if(checksums.get(file)!==checksum)throw new Error('External migration checksum mismatch: '+file);
    }
  }

  public async migrate(): Promise<void> {
    if(process.env.BRISABASE_EXTERNAL_MIGRATIONS==='true')throw new Error('Global migrations are disabled in the runtime process.');
    // Runtime traffic may use a pooled Neon/PgBouncer URL, while schema work
    // uses a direct connection when DATABASE_MIGRATION_URL is provided. Neon
    // recommends direct connections for migration tooling.
    const migrationUrl = config.databaseMigrationUrl || config.databaseUrl;
    const migrationPool = new Pool({
      connectionString: migrationUrl,
      min: 0,
      max: 1,
      ssl: pgSslOptionsFromEnv(migrationUrl),
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
    });
    const client = await migrationPool.connect();
    try {
      if (config.production) {
        const migrationRole = await client.query<{ current_user: string; rolsuper: boolean }>('SELECT current_user, rolsuper FROM pg_roles WHERE rolname=current_user');
        if (migrationRole.rows[0]?.rolsuper) throw new Error('DATABASE_MIGRATION_URL must use a non-superuser PostgreSQL role.');
      }
      await migrateLegacyGlobalMigrationHistory(client, MIGRATION_LOCK_NAMESPACE, MIGRATION_LOCK_ID);
      const migrationsPath = path.join(process.cwd(), 'server', 'db', 'migrations');
      const files = (await fs.readdir(migrationsPath)).filter((file) => /^\d+_.+\.sql$/.test(file)).sort();
      for (const file of files) {
        const sql = await fs.readFile(path.join(migrationsPath, file), 'utf8');
        const checksum = crypto.createHash('sha256').update(sql).digest('hex');
        const existing = await client.query<{ checksum: string }>('SELECT checksum FROM brisabase_schema_migrations WHERE version = $1', [file]);
        if (existing.rows[0]) {
          if (existing.rows[0].checksum !== checksum) throw new Error(`Migration checksum mismatch: ${file}`);
          continue;
        }
        if (destructiveMigration(sql) && process.env.BRISABASE_ALLOW_DESTRUCTIVE_MIGRATIONS !== 'true') {
          throw new Error(`Migration ${file} contains a destructive operation. Explicit approval is required via BRISABASE_ALLOW_DESTRUCTIVE_MIGRATIONS=true.`);
        }
        try {
          await client.query('BEGIN');
          // Transaction-scoped locks are safe behind PgBouncer transaction pooling
          // (including Neon pooled endpoints): the backend connection is pinned for
          // the explicit transaction and the lock is released automatically at COMMIT.
          await client.query('SELECT pg_advisory_xact_lock($1, $2)', [MIGRATION_LOCK_NAMESPACE, MIGRATION_LOCK_ID]);
          // Re-check while holding the migration lock so a manual runner and an
          // application replica cannot race the insert.
          const lockedExisting = await client.query<{ checksum: string }>('SELECT checksum FROM brisabase_schema_migrations WHERE version = $1', [file]);
          if (lockedExisting.rows[0]) {
            if (lockedExisting.rows[0].checksum !== checksum) throw new Error(`Migration checksum mismatch: ${file}`);
            await client.query('COMMIT');
            continue;
          }
          await client.query(sql);
          await client.query('INSERT INTO brisabase_schema_migrations(version, checksum) VALUES($1, $2)', [file, checksum]);
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw error;
        }
      }
    } finally {
      client.release();
      await migrationPool.end();
    }
  }

  public async healthCheck(): Promise<{ status: 'ok' | 'degraded'; latencyMs: number }> {
    const start = performance.now();
    try {
      await this.requirePool().query('SELECT 1');
      return { status: 'ok', latencyMs: Math.round(performance.now() - start) };
    } catch {
      return { status: 'degraded', latencyMs: Math.round(performance.now() - start) };
    }
  }

  public async close(): Promise<void> {
    if (this.pool) await this.pool.end();
    this.pool = null;
    this.initialized = false;
  }
}

export const postgres = new PostgresRuntime();
