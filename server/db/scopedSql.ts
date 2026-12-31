import { escapeIdentifier, escapeLiteral } from 'pg';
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


/**
 * Reconstruct the SQL editor's supported token vocabulary instead of passing
 * the request's SQL string to the driver. This is a bounded lexer/serializer,
 * not a full PostgreSQL parser or a substitute for tenant-role isolation.
 * Syntax tokens are selected from constants; names and literal data have
 * separate encoders. Unsupported lexical forms have no raw-text fallback.
 */
const EDITOR_KEYWORDS=new Map<string,string>((
  'SELECT FROM WHERE AS DISTINCT ALL ON JOIN INNER LEFT RIGHT FULL OUTER CROSS NATURAL USING LATERAL ONLY '+
  'WITH RECURSIVE UNION INTERSECT EXCEPT VALUES ORDER BY GROUP HAVING LIMIT OFFSET FETCH FIRST NEXT ROW ROWS '+
  'ASC DESC NULLS LAST AND OR NOT IS NULL TRUE FALSE UNKNOWN BETWEEN IN LIKE ILIKE SIMILAR TO ESCAPE EXISTS '+
  'CASE WHEN THEN ELSE END CAST EXTRACT POSITION SUBSTRING TRIM BOTH LEADING TRAILING OVERLAY PLACING FOR '+
  'COALESCE NULLIF GREATEST LEAST ARRAY ANY SOME FILTER OVER PARTITION RANGE GROUPS UNBOUNDED PRECEDING FOLLOWING '+
  'CURRENT ROW CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP LOCALTIME LOCALTIMESTAMP AT TIME ZONE '+
  'INSERT INTO UPDATE SET DELETE RETURNING DEFAULT CONFLICT DO NOTHING EXCLUDED '+
  'CREATE TABLE IF ALTER ADD COLUMN DROP TRUNCATE INDEX UNIQUE PRIMARY KEY FOREIGN REFERENCES CHECK CONSTRAINT '+
  'GENERATED ALWAYS STORED IDENTITY BY START INCREMENT MINVALUE MAXVALUE CACHE CYCLE NO RESTART '+
  'RESTRICT CASCADE MATCH SIMPLE ACTION DEFERRABLE INITIALLY DEFERRED IMMEDIATE RENAME TYPE '+
  'SMALLINT INT INTEGER BIGINT DECIMAL NUMERIC REAL DOUBLE PRECISION FLOAT BOOLEAN BOOL TEXT VARCHAR CHAR '+
  'CHARACTER VARYING TIMESTAMP TIMESTAMPTZ DATE INTERVAL JSON JSONB UUID BYTEA SERIAL BIGSERIAL SMALLSERIAL '+
  'BIT VARBIT WITHOUT COLLATE USING BTREE HASH GIN GIST SPGIST BRIN INCLUDE NULLIF DISTINCT WINDOW '+
  'YEAR MONTH DAY HOUR MINUTE SECOND'
).split(/\s+/).map(word=>[word,word] as const));
const EDITOR_OPERATORS=new Map<string,string>([
  '=', '<', '>', '<=', '>=', '<>', '!=', '+', '-', '*', '/', '%', '^', '||', '::',
  '->', '->>', '#>', '#>>', '@>', '<@', '&&', '?', '?|', '?&', '~', '~*', '!~', '!~*', '&', '|', '#', '<<', '>>'
].map(op=>[op,op] as const));
const EDITOR_PUNCTUATION=new Map<string,string>(['(',')',',','.','[',']',':'].map(symbol=>[symbol,symbol] as const));
const EDITOR_NUMERIC_CHARS=new Map<string,string>(Array.from('0123456789.eE+-',c=>[c,c] as const));
const EDITOR_BOUND_COMPARISONS=new Set(['=','<>','!=','<','>','<=','>=','LIKE','ILIKE']);
export interface CompiledScopedEditorSql {
  text:string;
  values:string[];
  kind:ScopedSqlKind;
  readOnly:boolean;
}

export function compileScopedEditorSql(input:string, bindComparisons=true):CompiledScopedEditorSql {
  const prepared=prepareScopedSql(input);
  const source=prepared.sql;
  const tokens:string[]=[];
  const validation:string[]=[];
  const values:string[]=[];
  let offset=0,previous='',previousWasLiteral=false;
  const whitespace=/[ \t\r\n\f]+/y;
  const word=/[A-Za-z_][A-Za-z0-9_]*/y;
  const number=/(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?/y;
  const operator=/[~!@#%^&|`?+\-*\/<>=:]+/y;
  const match=(pattern:RegExp):string|null=>{
    pattern.lastIndex=offset;
    return pattern.exec(source)?.[0]??null;
  };
  const append=(canonical:string,executable=canonical,literal=false)=>{
    validation.push(canonical);
    tokens.push(executable);
    previous=canonical;
    previousWasLiteral=literal;
    if(tokens.length>32768)throw new Error('SQL editor token limit exceeded.');
  };
  while(offset<source.length){
    const space=match(whitespace);
    if(space){offset+=space.length;continue;}
    const c=source[offset];
    if(c==="'"){
      // Do not reinterpret adjacent or escape-prefixed literals.
      if(previousWasLiteral||/^(?:E|B|X|N|U)$/i.test(previous.replace(/"/g,'')))throw new Error('Unsupported SQL editor literal syntax.');
      let value='',closed=false;
      offset++;
      while(offset<source.length){
        const ch=source[offset++];
        if(ch!=="'"){value+=ch;continue;}
        if(source[offset]==="'"){value+="'";offset++;continue;}
        closed=true;break;
      }
      if(!closed)throw new Error('Unterminated SQL editor literal.');
      const canonical=escapeLiteral(value);
      // Plain comparison operands are values, never executable SQL. Other
      // contexts (DDL defaults, typed literals, etc.) retain SQL literal typing.
      if(bindComparisons&&prepared.kind!=='ddl'&&EDITOR_BOUND_COMPARISONS.has(previous)){
        if(values.length>=1024)throw new Error('SQL editor parameter limit exceeded.');
        values.push(value);
        append(canonical,String.fromCharCode(36)+values.length,true);
      }else append(canonical,canonical,true);
      continue;
    }
    if(c==='"'){
      const end=source.indexOf('"',offset+1);
      const name=end<0?'':source.slice(offset+1,end);
      if(!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(name)||source[end+1]==='"')throw new Error('Unsupported SQL editor identifier.');
      append(escapeIdentifier(name));offset=end+1;continue;
    }
    const numeric=match(number);
    if(numeric){
      if(numeric.length>128||/[A-Za-z_]/.test(source[offset+numeric.length]??''))throw new Error('Unsupported SQL editor numeric literal.');
      // Emit digits, exponent and decimal symbols from a fixed alphabet;
      // preserve arbitrary-precision decimal spelling without JS rounding.
      const pieces:string[]=[];
      for(const ch of numeric){
        const symbol=EDITOR_NUMERIC_CHARS.get(ch);
        if(symbol===undefined)throw new Error('Unsupported SQL editor numeric literal.');
        pieces.push(symbol);
      }
      append(pieces.join(''));offset+=numeric.length;continue;
    }
    const name=match(word);
    if(name){
      if(name.length>63)throw new Error('SQL editor identifier exceeds 63 characters.');
      const keyword=EDITOR_KEYWORDS.get(name.toUpperCase());
      append(keyword??escapeIdentifier(name.toLowerCase()));
      offset+=name.length;continue;
    }
    const op=match(operator);
    if(op){
      const canonical=EDITOR_OPERATORS.get(op)??EDITOR_PUNCTUATION.get(op);
      if(canonical===undefined)throw new Error('Unsupported SQL editor operator.');
      append(canonical);offset+=op.length;continue;
    }
    const punctuation=EDITOR_PUNCTUATION.get(c);
    if(punctuation===undefined)throw new Error('Unsupported SQL editor token.');
    append(punctuation);offset++;
  }
  const checked=prepareScopedSql(validation.join(' '));
  if(checked.kind!==prepared.kind||checked.readOnly!==prepared.readOnly)throw new Error('SQL editor statement classification changed.');
  return {text:tokens.join(' '),values,kind:checked.kind,readOnly:checked.readOnly};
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


/** Persisted definitions cannot retain bind placeholders. Reconstruct names,
 * operators and escaped literals using the same vocabulary as the editor. */
export function compileScopedStoredQuery(input:string):string{
  const compiled=compileScopedEditorSql(input,false);
  if(!compiled.readOnly||compiled.values.length!==0)throw new Error('Stored view requires a read-only SQL definition.');
  return compiled.text;
}

const FUNCTION_TYPES=new Map<string,string>([
  'trigger','event_trigger','void','boolean','bool','smallint','int','integer','bigint','numeric','decimal','real','double precision',
  'text','varchar','character varying','char','character','uuid','json','jsonb','bytea','date','timestamp','timestamptz','time','interval','record'
].map(type=>[type,type.toUpperCase()] as const));
function functionType(input:unknown,allowSet:boolean):string{
  if(typeof input!=='string'||input.length>80)throw new Error('Unsupported function type.');
  let name=input.trim().toLowerCase().replace(/\s+/g,' ');
  const set=allowSet&&name.startsWith('setof ');
  if(set)name=name.slice(6);
  const array=name.endsWith('[]');
  if(array)name=name.slice(0,-2);
  const type=FUNCTION_TYPES.get(name);
  if(!type||(!allowSet&&['trigger','event_trigger','void'].includes(name))||((set||array)&&['trigger','event_trigger','void'].includes(name)))throw new Error('Unsupported function type.');
  return (set?'SETOF ':'')+type+(array?'[]':'');
}
export function compileScopedFunctionSignature(args:unknown,returns:unknown,language:unknown):{args:string;returns:string;language:string}{
  if(args!==undefined&&typeof args!=='string')throw new Error('Unsupported function arguments.');
  const raw=(args??'') as string;
  if(raw.length>4096)throw new Error('Unsupported function arguments.');
  const parts=raw.trim()?raw.split(','):[];
  if(parts.length>64)throw new Error('Too many function arguments.');
  const names=new Set<string>();
  const argumentsSql=parts.map(part=>{
    const m=/^\s*([A-Za-z_][A-Za-z0-9_]{0,62})\s+([A-Za-z_][A-Za-z0-9_]*(?:\s+[A-Za-z_][A-Za-z0-9_]*)?(?:\[\])?)\s*$/.exec(part);
    if(!m)throw new Error('Unsupported function argument.');
    const name=m[1].toLowerCase();
    if(names.has(name))throw new Error('Duplicate function argument.');
    names.add(name);
    return escapeIdentifier(name)+' '+functionType(m[2],false);
  }).join(', ');
  let lang:string;
  switch(language){case undefined:case 'plpgsql':lang='plpgsql';break;case 'sql':lang='sql';break;default:throw new Error('Unsupported function language.');}
  return {args:argumentsSql,returns:functionType(returns??'trigger',true),language:lang};
}

/** A function body is a single escaped PostgreSQL string literal, never
 * interpolated into a dollar-quoted SQL template. The body itself remains
 * subject to the existing scoped function restrictions. */
export function compileScopedFunctionLiteral(body:unknown):string{
  if(typeof body!=='string')throw new Error('Function body must be a string.');
  assertScopedSqlInput(body);
  return escapeLiteral(validateScopedFunctionBody(body));
}
