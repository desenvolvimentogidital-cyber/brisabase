import assert from 'node:assert/strict';
import { compileScopedEditorSql, compileScopedStoredQuery, compileScopedFunctionSignature, compileScopedFunctionLiteral, prepareScopedSql, validateScopedFunctionBody, assertScopedSqlInput, scopedColumnDefault } from '../db/scopedSql';

function expectReject(sql: string, pattern: RegExp): void {
  assert.throws(() => prepareScopedSql(sql), pattern);
}

console.log('DATABASE TOOLS - SCOPED SQL SAFETY');

{
  const prepared = prepareScopedSql(`CREATE TABLE IF NOT EXISTS notes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title text NOT NULL
  );`);
  assert.equal(prepared.kind, 'ddl');
  assert.equal(prepared.readOnly, false);
  assert.equal(prepared.sql.endsWith(';'), false);
  console.log('✓ trailing semicolon is accepted and table DDL stays scoped');
}

{
  const prepared = prepareScopedSql('SELECT t.id, t.title FROM notes t ORDER BY t.id DESC;');
  assert.equal(prepared.kind, 'read');
  assert.equal(prepared.readOnly, true);
  console.log('✓ read queries with normal table aliases remain supported');
}

{
  assert.equal(prepareScopedSql("INSERT INTO notes (title) VALUES ('hello') RETURNING id").kind, 'write');
  assert.equal(prepareScopedSql("UPDATE notes SET title='updated' WHERE id IS NOT NULL").kind, 'write');
  assert.equal(prepareScopedSql('DELETE FROM notes WHERE id IS NULL').kind, 'write');
  console.log('✓ scoped DML is accepted');
}

{
  assert.equal(prepareScopedSql('CREATE TABLE users (id uuid PRIMARY KEY)').kind, 'ddl');
  assert.equal(prepareScopedSql('CREATE TABLE sql_contract (id text PRIMARY KEY)').kind, 'ddl');
  assert.equal(prepareScopedSql('SELECT * FROM sql_contract').kind, 'read');
  console.log('✓ ordinary tenant names, including users and sql_ prefixes, are allowed');
}

expectReject('CREATE TABLE a(id int); DROP TABLE a;', /one SQL statement/i);
expectReject('SELECT * FROM pg_catalog.pg_roles', /protected/i);
expectReject('SELECT * FROM pg_roles', /protected/i);
expectReject('ALTER TABLE pg_authid ADD COLUMN unsafe text', /protected/i);
expectReject('CREATE INDEX idx_unsafe ON pg_class (oid)', /protected/i);
expectReject('TRUNCATE TABLE pg_authid', /protected/i);
expectReject('SELECT * FROM other_schema.customer', /Schema-qualified relations/i);
expectReject('SELECT * FROM public.users', /Schema-qualified relations/);
expectReject('SELECT * FROM "public".users', /Schema-qualified relations/);
expectReject('GRANT SELECT ON notes TO public', /not permitted/i);
expectReject('CREATE EXTENSION pgcrypto', /not permitted/i);
expectReject('WITH deleted AS (DELETE FROM notes RETURNING *) SELECT * FROM deleted', /Data-changing CTEs/i);
expectReject('SELECT pg_read_file(\'/etc/passwd\')', /not permitted|protected/i);
expectReject("SELECT query_to_xml('SELECT * FROM public.users', true, false, '')", /not permitted/i);
expectReject("SELECT query_to_xmlschema('SELECT * FROM public.users', false, '')", /not permitted/i);
expectReject("SELECT nextval('public.control_sequence')", /not permitted/i);
expectReject("SELECT setval('public.control_sequence', 500)", /not permitted/i);
expectReject("SELECT has_database_privilege(current_database(), 'CREATE')", /not permitted/i);
expectReject('SELECT current_schema', /not permitted/i);
expectReject('SELECT current_schema()', /not permitted/i);
expectReject('SELECT current_schemas(true)', /not permitted/i);
expectReject("SELECT 'public.users'::regclass", /registry casts/i);
expectReject('CREATE TABLE copied AS SELECT * FROM notes', /CREATE TABLE AS\/LIKE/i);
expectReject('ALTER TABLE notes DISABLE ROW LEVEL SECURITY', /protected/i);
expectReject('ALTER TABLE notes NO FORCE ROW LEVEL SECURITY', /protected/i);
expectReject('CREATE TABLE copied (id int) INHERITS (notes)', /protected/i);
expectReject('DROP POLICY "__brisabase_project_scope" ON notes', /protected/i);
expectReject('SELECT * FROM notes, bb_0123456789abcdef01234567.notes', /protected/i);
console.log('✓ multi-statement, system catalogs/DDL, physical schema introspection, indirect SQL, sequences, cross-schema and privileged operations are blocked');

{
  const body = validateScopedFunctionBody(`BEGIN
    NEW.updated_at = now();
    RETURN NEW;
  END;`);
  assert.match(body, /NEW\.updated_at/);
  console.log('✓ ordinary trigger function bodies are accepted');
}

assert.throws(() => validateScopedFunctionBody('BEGIN EXECUTE \'DROP TABLE notes\'; RETURN NEW; END;'), /not permitted/i);
assert.throws(() => validateScopedFunctionBody('BEGIN PERFORM pg_catalog.pg_sleep(10); RETURN NEW; END;'), /protected/i);
assert.throws(() => validateScopedFunctionBody('BEGIN PERFORM pg_sleep(10); RETURN NEW; END;'), /protected|not permitted/i);
assert.throws(() => validateScopedFunctionBody("BEGIN PERFORM nextval('public.control_sequence'); RETURN NEW; END;"), /protected|not permitted/i);
assert.throws(() => validateScopedFunctionBody('BEGIN PERFORM current_schema(); RETURN NEW; END;'), /protected|not permitted/i);
assert.throws(() => validateScopedFunctionBody('BEGIN UPDATE other_schema.notes SET title = \'x\'; RETURN NEW; END;'), /Schema-qualified relations/i);
console.log('✓ dynamic, system-schema, physical-schema, sequence and cross-schema function access are blocked');

console.log('SCOPED SQL SAFETY PASS');

assert.doesNotThrow(() => assertScopedSqlInput("'normal literal'"));
assert.throws(() => assertScopedSqlInput('a'.repeat(262145)), /input format/);
assert.throws(() => assertScopedSqlInput(String.fromCharCode(0)), /input format/);
assert.throws(() => assertScopedSqlInput(String.fromCharCode(92)), /input format/);
assert.throws(() => validateScopedFunctionBody('BEGIN RETURN '+String.fromCharCode(92)+'; END;'), /input format/);

// Quoted identifiers cannot bypass protected-name checks, but ordinary names keep their spelling.
assert.equal(prepareScopedSql('SELECT "t"."title" FROM "notes" "t"').sql,'SELECT "t"."title" FROM "notes" "t"');
assert.equal(prepareScopedSql("SELECT 'a \"quoted\" value'").kind,'read');
expectReject('SELECT "pg_read_file"(\'/fixture\')', /not permitted|protected/i);
expectReject('SELECT "set_config"(\'brisabase.project_schema\',\'other\',true)', /not permitted|protected/i);
expectReject('SELECT * FROM "pg_catalog"."pg_roles"', /protected/i);
expectReject('SELECT * FROM "pg_temp"."notes"', /protected/i);
expectReject('SELECT \'public.notes\'::"regclass"', /registry casts/i);
expectReject('SELECT * FROM "not a simple identifier"', /simple quoted identifiers/i);
expectReject('SELECT $1', /bind placeholders/i);
expectReject('CREATE TABLE copied AS VALUES (1)', /CREATE TABLE AS\/LIKE/i);
expectReject('CREATE TABLE copied AS WITH q AS (SELECT 1) SELECT * FROM q', /CREATE TABLE AS\/LIKE/i);
assert.throws(()=>validateScopedFunctionBody('BEGIN PERFORM "set_config"(\'x\',\'y\',true); RETURN NEW; END;'),/protected|not permitted/i);
assert.throws(()=>validateScopedFunctionBody('BEGIN RETURN $$fixture$$; END;'),/Dollar-quoted/i);

expectReject('CREATE TABLE copied AS ((SELECT 1))',/CREATE TABLE AS\/LIKE/i);
expectReject('CREATE TABLE copied AS'+' '.repeat(100000)+'(',/CREATE TABLE AS\/LIKE/i);
assert.equal(prepareScopedSql('CREATE TABLE notes (id integer, doubled integer GENERATED ALWAYS AS (id * 2) STORED)').kind,'ddl');
assert.equal(scopedColumnDefault("  'it''s safe' ")," 'it''s safe'".trim());
assert.equal(scopedColumnDefault(' TrUe '),'TRUE');
assert.equal(scopedColumnDefault(' -123.45 '),'-123.45');
assert.equal(scopedColumnDefault('NOW()'),'now()');
assert.equal(scopedColumnDefault(''),null);
assert.throws(()=>scopedColumnDefault("'broken' extra 'value'"),/Unsupported column default/);
assert.throws(()=>scopedColumnDefault({}),/Unsupported column default/);
assert.throws(()=>scopedColumnDefault("nextval('x')"),/Unsupported column default/);

expectReject("SELECT CAST('notes' AS regclass)",/registry casts/i);
expectReject("SELECT 'notes'::regproc",/registry casts/i);
expectReject('ALTER TABLE notes DISABLE TRIGGER ALL',/trigger enforcement/i);
expectReject('TRUNCATE TABLE notes CASCADE',/Cascading removal/i);
expectReject('DROP TABLE notes CASCADE',/Cascading removal/i);
assert.throws(()=>validateScopedFunctionBody('BEGIN CREATE TEMP TABLE scratch(id int); RETURN NEW; END;'),/not permitted/i);

assert.equal(scopedColumnDefault("'a; DROP TABLE x; --'"),"'a; DROP TABLE x; --'");
assert.equal(scopedColumnDefault("'a''b''c'"),"'a''b''c'");
assert.throws(()=>scopedColumnDefault("'a' || 'b'"),/Unsupported column default/);

// Reject registry type references in all syntactic forms, including function bodies.
for(const sql of ["SELECT regclass('notes')", "SELECT 'notes'::regclass[]", 'SELECT "regnamespace"(\'public\')'])expectReject(sql,/registry casts/i);
assert.throws(()=>validateScopedFunctionBody("BEGIN RETURN regclass('notes'); END;"),/registry casts/i);
assert.equal(prepareScopedSql("SELECT 'regclass'").kind,'read');

assert.throws(()=>prepareScopedSql({toString:()=> 'SELECT 1'} as any),/input format/);
assert.throws(()=>prepareScopedSql(' '.repeat(262145)+'SELECT 1'),/input format/);

/* Reject catalog references regardless of FROM/JOIN syntax, and preserve ordinary SQL. */
for(const statement of [
  'SELECT * FROM notes, pg_roles',
  'SELECT * FROM notes, "pg_class"',
  'WITH q AS (SELECT * FROM notes, pg_user) SELECT * FROM q',
  'SELECT id FROM notes ORDER BY title COLLATE other_schema.custom',
  'SELECT 1 OPERATOR(other_schema.+) 2',
])expectReject(statement,/protected|not permitted/i);
expectReject('ALTER TABLE notes DROP COLUMN title CASCADE',/Cascading removal/i);
expectReject('DROP INDEX idx_notes CASCADE',/Cascading removal/i);
expectReject('ALTER TABLE notes DISABLE RULE rewrite_notes',/rule enforcement/i);
assert.throws(()=>validateScopedFunctionBody('BEGIN PERFORM id FROM notes, pg_user; RETURN NEW; END;'),/protected/i);
assert.equal(prepareScopedSql("SELECT 'pg_roles' AS label FROM notes").kind,'read');
assert.equal(prepareScopedSql('SELECT t.id FROM notes t JOIN tags x ON t.id=x.note_id').kind,'read');
assert.equal(prepareScopedSql('CREATE TABLE child_notes (id int REFERENCES notes(id) ON DELETE CASCADE)').kind,'ddl');

/* The raw editor recompiles all supported syntax instead of forwarding input. */
const compiledRead=compileScopedEditorSql("select T.ID from Notes T where T.Title = 'it''s safe; --'");
assert.equal(compiledRead.text,'SELECT "t" . "id" FROM "notes" "t" WHERE "t" . "title" = $1');
assert.deepEqual(compiledRead.values,["it's safe; --"]);
assert.equal(compiledRead.kind,'read');
const compiledWrite=compileScopedEditorSql("UPDATE notes SET title='first' WHERE id='second'");
assert.equal(compiledWrite.text,'UPDATE "notes" SET "title" = $1 WHERE "id" = $2');
assert.deepEqual(compiledWrite.values,['first','second']);
assert.equal(compileScopedEditorSql('SELECT current_timestamp AS server_time;').text,'SELECT CURRENT_TIMESTAMP AS "server_time"');
assert.equal(compileScopedEditorSql('SELECT "MixedCase" FROM "Notes"').text,'SELECT "MixedCase" FROM "Notes"');
assert.equal(compileScopedEditorSql('SELECT 9007199254740993, 1.25e-3').text,'SELECT 9007199254740993 , 1.25e-3');
assert.equal(compileScopedEditorSql("SELECT interval '1 day'").text,"SELECT INTERVAL '1 day'");
assert.equal(compileScopedEditorSql("CREATE TABLE notes (id int PRIMARY KEY, title text DEFAULT 'x')").kind,'ddl');
assert.equal(compileScopedEditorSql("INSERT INTO notes (title) VALUES ('a''b')").text,"INSERT INTO "+'"notes" ( "title" )'+" VALUES ( 'a''b' )");
assert.equal(compileScopedEditorSql('SELECT t.id FROM notes t JOIN tags x ON t.id=x.note_id').kind,'read');
for(const query of ['SELECT * FROM notes; SELECT 1','SELECT * FROM public.users','SELECT * FROM notes, pg_roles',"SELECT E'abc'","SELECT 'a' 'b'",'SELECT 1 ## 2','SELECT 1$abc','SELECT 1foo','SELECT '+ 'x'.repeat(64)])assert.throws(()=>compileScopedEditorSql(query),/SQL|protected|not accepted/i);

assert.equal(compileScopedStoredQuery("SELECT id FROM notes WHERE title='a''b'"),'SELECT "id" FROM "notes" WHERE "title" = '+ "'a''b'");
assert.throws(()=>compileScopedStoredQuery('DELETE FROM notes'),/read-only/);
assert.throws(()=>compileScopedStoredQuery('SELECT * FROM public.users'),/protected|Schema-qualified/i);
assert.deepEqual(compileScopedFunctionSignature('value text, ids uuid[]','integer','sql'),{args:'"value" TEXT, "ids" UUID[]',returns:'INTEGER',language:'sql'});
assert.deepEqual(compileScopedFunctionSignature(undefined,'trigger','plpgsql'),{args:'',returns:'TRIGGER',language:'plpgsql'});
assert.throws(()=>compileScopedFunctionSignature('x text, X text','text','sql'),/Duplicate/);
assert.throws(()=>compileScopedFunctionSignature('x pg_catalog','text','sql'),/Unsupported/);
assert.throws(()=>compileScopedFunctionSignature('','text','sql; DROP TABLE notes'),/Unsupported/);
assert.equal(compileScopedFunctionLiteral("BEGIN RETURN 'it''s safe'; END;"),"'BEGIN RETURN ''it''''s safe''; END;'");
assert.throws(()=>compileScopedFunctionLiteral("BEGIN EXECUTE 'DROP TABLE notes'; END;"),/not permitted/);
assert.throws(()=>compileScopedFunctionLiteral("BEGIN RETURN $brisabase$; END;"),/Dollar-quoted/);
