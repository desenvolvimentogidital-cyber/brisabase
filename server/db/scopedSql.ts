import { escapeLiteral } from 'pg';
const PROTECTED_RESOURCE = /\b(?:__brisabase_migrations|brisabase_schema_migrations|project_database_registry)\b/i;
const SYSTEM_SCHEMA = /\b(?:pg_[A-Za-z0-9_]+|information_schema)\s*\./i;
const SYSTEM_RELATION = /\b(?:FROM|JOIN|UPDATE|INTO|REFERENCES|DELETE\s+FROM|TABLE|TRUNCATE(?:\s+TABLE)?|ON)\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?(?:ONLY\s+)?"?pg_[A-Za-z0-9_]+"?/i;
const DANGEROUS_SQL = /\b(?:GRANT|REVOKE|COPY|DO|CALL|LISTEN|NOTIFY|LOAD|VACUUM|CLUSTER|REINDEX|CHECKPOINT|DISCARD|RESET)\b|\bALTER\s+(?:SYSTEM|ROLE|USER|DATABASE)\b|\bCREATE\s+(?:DATABASE|ROLE|USER|SCHEMA|EXTENSION|SERVER|FOREIGN\s+DATA\s+WRAPPER|PUBLICATION|SUBSCRIPTION|EVENT\s+TRIGGER|FUNCTION|PROCEDURE|TRIGGER)\b|\bDROP\s+(?:DATABASE|ROLE|USER|SCHEMA|EXTENSION|SERVER|PUBLICATION|SUBSCRIPTION|EVENT\s+TRIGGER|FUNCTION|PROCEDURE|TRIGGER)\b|\bSET\s+(?:ROLE|SESSION\s+AUTHORIZATION|search_path)\b|\bALTER\s+TABLE\b[^;]*\b(?:SET\s+SCHEMA|OWNER\s+TO|SET\s+TABLESPACE|ATTACH\s+PARTITION|DETACH\s+PARTITION)\b/i;
const DANGEROUS_FUNCTION = /\b(?:pg_[A-Za-z0-9_]*|dblink[A-Za-z0-9_]*|lo_[A-Za-z0-9_]*|query_to_xml[A-Za-z0-9_]*|database_to_xml[A-Za-z0-9_]*|schema_to_xml[A-Za-z0-9_]*|table_to_xml[A-Za-z0-9_]*|cursor_to_xml[A-Za-z0-9_]*|current_setting|set_config|to_reg[A-Za-z0-9_]*|has_[A-Za-z0-9_]*_privilege|nextval|currval|setval|lastval)\s*\(/i;
const PHYSICAL_SCHEMA_INTROSPECTION = /\bcurrent_schema(?:s)?\b/i;

export type ScopedSqlKind = 'read' | 'write' | 'ddl';

export interface ScopedSqlStatement {
  sql: string;
  kind: ScopedSqlKind;
  readOnly: boolean;
}

function scrubSingleQuotedStrings(sql: string): string {
  let output = '';
  let inString = false;
  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];
    if (inString) {
      if (char === "'" && sql[i + 1] === "'") {
        output += '  ';
        i += 1;
        continue;
      }
      if (char === "'") {
        inString = false;
        output += "'";
      } else {
        output += ' ';
      }
      continue;
    }
    if (char === '"') {
      const end = sql.indexOf('"', i + 1);
      if (end < 0) throw new Error('SQL contains an unterminated identifier.');
      const name = sql.slice(i + 1, end);
      if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(name) || sql[end + 1] === '"') {
        throw new Error('Only simple quoted identifiers are accepted in scoped SQL.');
      }
      // Quoting must not hide a protected function, schema or operation from
      // the lexical gate. Do not rewrite the actual executable SQL.
      output += name;
      i = end;
      continue;
    }
    if (char === "'") {
      inString = true;
      output += "'";
      continue;
    }
    output += char;
  }
  if (inString) throw new Error('SQL contains an unterminated string literal.');
  return output;
}

/** The lexical gate handles standard SQL strings, not escape-string syntax. */
export function assertScopedSqlInput(value: string): void {
  if (typeof value !== 'string' || value.length > 262144 || value.includes('\u0000') || value.includes('\\')) throw new Error('SQL exceeds the scoped editor input format.');
}

function normalizeSingleStatement(sql: string): { sql: string; scrubbed: string } {
  assertScopedSqlInput(sql);
  let normalized = sql.trim();
  if (!normalized) throw new Error('SQL statement is required.');
  // The lexical gate models standard quoted SQL, not PostgreSQL escape-string
  // or Unicode-escape syntax. Reject those forms before scanning.
  assertScopedSqlInput(normalized);

  let scrubbed = scrubSingleQuotedStrings(normalized);
  if (/(?:--|\/\*|\*\/)/.test(scrubbed)) throw new Error('SQL comments are not accepted in the scoped editor.');
  if (/\$[A-Za-z0-9_]*\$/.test(scrubbed)) throw new Error('Dollar-quoted SQL is not accepted in the scoped editor. Use the Functions editor for function bodies.');

  if (scrubbed.trimEnd().endsWith(';')) {
    normalized = normalized.trimEnd().slice(0, -1).trimEnd();
    scrubbed = scrubSingleQuotedStrings(normalized);
  }
  if (scrubbed.includes(';')) throw new Error('Execute one SQL statement at a time.');
  if (/\$[0-9]+/.test(scrubbed)) throw new Error('Positional bind placeholders are not accepted in the raw SQL editor.');
  if (!normalized) throw new Error('SQL statement is required.');
  return { sql: normalized, scrubbed };
}

function assertNoQualifiedExternalRelations(scrubbed: string): void {
  const patterns = [
    /\b(?:FROM|JOIN|UPDATE|INTO|REFERENCES)\s+(?:ONLY\s+)?"?[A-Za-z_][A-Za-z0-9_]*"?\s*\.\s*"?[A-Za-z_][A-Za-z0-9_]*"?/i,
    /\bDELETE\s+FROM\s+(?:ONLY\s+)?"?[A-Za-z_][A-Za-z0-9_]*"?\s*\.\s*"?[A-Za-z_][A-Za-z0-9_]*"?/i,
    /\b(?:CREATE|ALTER|DROP)\s+TABLE(?:\s+IF\s+(?:NOT\s+)?EXISTS)?\s+(?:ONLY\s+)?"?[A-Za-z_][A-Za-z0-9_]*"?\s*\.\s*"?[A-Za-z_][A-Za-z0-9_]*"?/i,
    /\bTRUNCATE(?:\s+TABLE)?\s+(?:ONLY\s+)?"?[A-Za-z_][A-Za-z0-9_]*"?\s*\.\s*"?[A-Za-z_][A-Za-z0-9_]*"?/i,
    /\bCREATE\s+(?:UNIQUE\s+)?INDEX(?:\s+IF\s+NOT\s+EXISTS)?\s+"?[A-Za-z_][A-Za-z0-9_]*"?\s+ON\s+(?:ONLY\s+)?"?[A-Za-z_][A-Za-z0-9_]*"?\s*\.\s*"?[A-Za-z_][A-Za-z0-9_]*"?/i,
    /\bDROP\s+INDEX(?:\s+IF\s+EXISTS)?\s+"?[A-Za-z_][A-Za-z0-9_]*"?\s*\.\s*"?[A-Za-z_][A-Za-z0-9_]*"?/i,
  ];
  if (patterns.some((pattern) => pattern.test(scrubbed))) {
    throw new Error('Schema-qualified relations are not accepted. Use unqualified names; BrisaBase scopes them to this project environment.');
  }
}

/** Catalog names are reserved in every identifier position, including comma joins
 * and nested statements. String literal contents have already been scrubbed.
 */
function assertNoCatalogIdentifiers(scrubbed:string):void {
  if(/\b(?:pg_[A-Za-z0-9_]*|information_schema)\b/i.test(scrubbed))throw new Error('Protected PostgreSQL catalog identifier is not permitted.');
  if(/\b(?:OPERATOR|COLLATE)\s*(?:\(\s*)?[A-Za-z_][A-Za-z0-9_]*\s*\./i.test(scrubbed))throw new Error('Schema-qualified operators and collations are not permitted.');
}

function assertCommonSafety(scrubbed: string): void {
  assertNoCatalogIdentifiers(scrubbed);
  // Managed guards and physical schemas are not user SQL surfaces.
  if(/\b(?:ROW\s+LEVEL\s+SECURITY|CREATE\s+POLICY|ALTER\s+POLICY|DROP\s+POLICY|INHERITS?|PARTITION\s+OF|SECURITY\s+DEFINER|SET\s+TABLESPACE)\b|\b(?:bb_[a-f0-9]{24}|public)"?\s*\./i.test(scrubbed))throw new Error('Protected project isolation operation or Schema-qualified relations are not permitted.');
  if (PROTECTED_RESOURCE.test(scrubbed) || SYSTEM_SCHEMA.test(scrubbed) || SYSTEM_RELATION.test(scrubbed)) {
    throw new Error('This SQL statement targets a protected BrisaBase or PostgreSQL system resource.');
  }
  if (DANGEROUS_SQL.test(scrubbed) || DANGEROUS_FUNCTION.test(scrubbed) || PHYSICAL_SCHEMA_INTROSPECTION.test(scrubbed)) {
    throw new Error('This SQL operation is not permitted in the scoped Database Editor.');
  }
  if (/\b"?[A-Za-z_][A-Za-z0-9_]*"?\s*\.\s*"?[A-Za-z_][A-Za-z0-9_]*"?\s*\(/.test(scrubbed)) {
    throw new Error('Schema-qualified function calls are not accepted in the scoped Database Editor.');
  }
  if (/\b(?:regclass|regnamespace|regrole|regproc|regprocedure|regtype|regoper|regoperator|regconfig|regdictionary|regcollation)\b/i.test(scrubbed)) {
    throw new Error('PostgreSQL registry casts are not accepted in the scoped Database Editor.');
  }
  if(/\b(?:DISABLE|ENABLE)\s+(?:ALWAYS\s+|REPLICA\s+)?TRIGGER\b/i.test(scrubbed))throw new Error('Changing trigger enforcement is not permitted in the scoped editor.');
  if(/^(?:DROP\s+(?:TABLE|INDEX)|TRUNCATE|ALTER\s+TABLE\b[\s\S]*\bDROP)\b/i.test(scrubbed)&&/\bCASCADE\b/i.test(scrubbed))throw new Error('Cascading removal is not permitted in the scoped editor.');
  if(/\b(?:DISABLE|ENABLE)\s+(?:ALWAYS\s+|REPLICA\s+)?RULE\b/i.test(scrubbed))throw new Error('Changing rule enforcement is not permitted in the scoped editor.');
  assertNoQualifiedExternalRelations(scrubbed);
}

// Only a top-level AS can introduce CREATE TABLE AS. Nested generated
// column expressions may contain AS; LIKE remains forbidden in table DDL.
// Token scanning is linear in the bounded input, including long whitespace.
function hasTableCopyClause(statement:string):boolean {
  let depth=0;
  for(const match of statement.matchAll(/[A-Za-z_][A-Za-z0-9_]*|[()]/g)){
    const token=match[0];
    if(token==='('){depth++;continue;}
    if(token===')'){depth=Math.max(0,depth-1);continue;}
    const word=token.toUpperCase();
    if(word==='LIKE'||(word==='AS'&&depth===0))return true;
  }
  return false;
}

/** Reconstruct allowed visual column defaults; never pass through arbitrary expressions. */
export function scopedColumnDefault(value:unknown):string|null {
  if(value===undefined||value===null)return null;
  if(typeof value!=='string')throw new Error('Unsupported column default expression.');
  assertScopedSqlInput(value);
  const normalized=value.trim();
  if(!normalized)return null;
  switch(normalized.toLowerCase()){
    case 'now()':return 'now()';
    case 'current_timestamp':return 'CURRENT_TIMESTAMP';
    case 'gen_random_uuid()':return 'gen_random_uuid()';
    case 'true':return 'TRUE';
    case 'false':return 'FALSE';
    case 'null':return 'NULL';
  }
  if(/^-?[0-9]+(?:\.[0-9]+)?$/.test(normalized))return normalized;
  if(normalized.startsWith("'")&&normalized.endsWith("'")&&normalized.length>=2){
    let decoded='';
    for(let i=1;i<normalized.length-1;i++){
      const c=normalized[i];
      if(c==="'"){
        if(i+1>=normalized.length-1||normalized[i+1]!=="'")throw new Error('Unsupported column default expression.');
        i++;
      }
      decoded+=c;
    }
    return escapeLiteral(decoded);
  }
  throw new Error('Unsupported column default expression. Use a literal, now(), current_timestamp, or gen_random_uuid().');
}

export function prepareScopedSql(sql: string): ScopedSqlStatement {
  const normalized = normalizeSingleStatement(sql);
  const statement = normalized.scrubbed.trim();
  assertCommonSafety(statement);

  if (/^SELECT\b/i.test(statement) || /^VALUES\b/i.test(statement)) {
    return { sql: normalized.sql, kind: 'read', readOnly: true };
  }
  if (/^WITH\b/i.test(statement)) {
    if (/\b(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE)\b/i.test(statement)) {
      throw new Error('Data-changing CTEs are not accepted in the scoped Database Editor.');
    }
    return { sql: normalized.sql, kind: 'read', readOnly: true };
  }
  if (/^EXPLAIN\b/i.test(statement)) {
    throw new Error('Use the dedicated EXPLAIN / EXPLAIN ANALYZE action for query plans.');
  }
  if (/^(?:INSERT\s+INTO|UPDATE\b|DELETE\s+FROM)\b/i.test(statement)) {
    return { sql: normalized.sql, kind: 'write', readOnly: false };
  }
  if (/^CREATE\s+TABLE\b/i.test(statement) && hasTableCopyClause(statement)) {
    throw new Error('CREATE TABLE AS/LIKE is not accepted in the scoped Database Editor. Create explicit columns instead.');
  }
  if (/^(?:CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE|TRUNCATE(?:\s+TABLE)?|CREATE\s+(?:UNIQUE\s+)?INDEX|DROP\s+INDEX)\b/i.test(statement)) {
    return { sql: normalized.sql, kind: 'ddl', readOnly: false };
  }

  throw new Error('Unsupported SQL statement. Use SELECT/VALUES, INSERT/UPDATE/DELETE, table DDL, or index DDL in the scoped editor.');
}

export function validateScopedFunctionBody(body: string): string {
  const normalized = String(body || '').trim();
  if (!normalized) throw new Error('Function body is required.');
  assertScopedSqlInput(normalized);
  const scrubbed = scrubSingleQuotedStrings(normalized);
  assertNoCatalogIdentifiers(scrubbed);
  if(/\b(?:ROW\s+LEVEL\s+SECURITY|CREATE\s+POLICY|ALTER\s+POLICY|DROP\s+POLICY|INHERITS?|PARTITION\s+OF|SECURITY\s+DEFINER|SET\s+TABLESPACE)\b|\b(?:bb_[a-f0-9]{24}|public)"?\s*\./i.test(scrubbed))throw new Error('Protected project isolation operation or Schema-qualified relations are not permitted.');
  if (/(?:--|\/\*|\*\/)/.test(scrubbed)) throw new Error('Function body comments are not accepted by the scoped Functions editor.');
  if(/\b(?:CREATE|ALTER|DROP|TRUNCATE|REINDEX|CLUSTER|VACUUM|DISCARD|RESET)\b/i.test(scrubbed))throw new Error('DDL and session maintenance are not permitted in scoped function bodies.');
  if (/\$[A-Za-z0-9_]*\$/.test(scrubbed)) throw new Error('Dollar-quoted strings are not accepted in scoped function bodies.');
  if (PROTECTED_RESOURCE.test(scrubbed) || SYSTEM_SCHEMA.test(scrubbed) || SYSTEM_RELATION.test(scrubbed) || DANGEROUS_FUNCTION.test(scrubbed) || PHYSICAL_SCHEMA_INTROSPECTION.test(scrubbed)) {
    throw new Error('Function body targets a protected BrisaBase or PostgreSQL system resource.');
  }
  if (/\b(?:EXECUTE|COPY|DO|CALL|GRANT|REVOKE|LISTEN|NOTIFY|LOAD)\b|\bSET\s+(?:ROLE|SESSION\s+AUTHORIZATION|search_path)\b|\b(?:CREATE|ALTER|DROP)\s+(?:DATABASE|ROLE|USER|SCHEMA|EXTENSION|SERVER|PUBLICATION|SUBSCRIPTION|FUNCTION|PROCEDURE|TRIGGER)\b/i.test(scrubbed)) {
    throw new Error('Function body contains an operation that is not permitted in the scoped Functions editor.');
  }
  if (/\b"?[A-Za-z_][A-Za-z0-9_]*"?\s*\.\s*"?[A-Za-z_][A-Za-z0-9_]*"?\s*\(/.test(scrubbed)) {
    throw new Error('Schema-qualified function calls are not accepted in project functions.');
  }
  if (/\b(?:regclass|regnamespace|regrole|regproc|regprocedure|regtype|regoper|regoperator|regconfig|regdictionary|regcollation)\b/i.test(scrubbed)) {
    throw new Error('PostgreSQL registry casts are not accepted in project functions.');
  }
  assertNoQualifiedExternalRelations(scrubbed);
  return normalized;
}
