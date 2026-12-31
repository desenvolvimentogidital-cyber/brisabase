import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync('server/db/realProjectDatabase.ts', 'utf8');

assert.match(
  source,
  /p\.prosrc AS definition/,
  'Functions UI must expose only the stored function body, not a schema-qualified CREATE FUNCTION statement.',
);
assert.doesNotMatch(
  source,
  /pg_get_functiondef\(p\.oid\) AS definition/,
  'Functions UI must not leak the physical tenant schema through pg_get_functiondef.',
);

console.log('Database function opacity contract passed.');

assert.ok(source.includes('compileScopedFunctionSignature(input.arguments,input.returnType,input.language)'));
assert.ok(source.includes('compileScopedFunctionLiteral(input.definition)'));
assert.ok(source.includes('SECURITY INVOKER SET search_path TO'));
assert.ok(!source.includes('AS $brisabase$'));
assert.ok(source.includes('singleStatementQuery(preparedUp.text,preparedUp.values)'));
assert.ok(source.includes('singleStatementQuery(prepared.text,prepared.values)'));
const phase2=readFileSync('server/db/databasePhase2.ts','utf8');
assert.equal(phase2.split('compileScopedStoredQuery(query)').length-1,2);
assert.ok(phase2.includes('WITH (security_invoker=true)'));
