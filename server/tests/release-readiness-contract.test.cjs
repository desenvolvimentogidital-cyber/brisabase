const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const { compareSemVer, isSemVerAtLeast, parseSemVer } = require('../../scripts/semver.cjs');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const cliPackage = JSON.parse(read('developer/cli/package.json'));
const sdkPackage = JSON.parse(read('developer/sdk/package.json'));

assert.equal(pkg.version, '1.0.1-beta.1');
assert.equal(lock.version, pkg.version);
assert.equal(lock.packages[''].version, pkg.version);
assert.equal(lock.packages[''].bin.brisabase, 'developer/cli/brisabase-entry.mjs');
assert.equal(cliPackage.version, pkg.version);
assert.equal(sdkPackage.version, pkg.version);
assert.match(read('developer/cli/brisabase.mjs'), /const VERSION = '1\.0\.1-beta\.1';/);

assert.deepEqual(parseSemVer('1.0.1-beta.1+gate.7')?.prerelease, ['beta', '1']);
assert.equal(parseSemVer('1.0.1-01'), null, 'Numeric prerelease identifiers with leading zeroes must be rejected.');
assert.equal(compareSemVer('1.0.1-beta.1', '1.0.1'), -1);
assert.equal(isSemVerAtLeast(pkg.version, '1.0.0'), true, 'The beta candidate must remain newer than the Phase 8 baseline.');
assert.equal(isSemVerAtLeast('0.3.0-beta.1', '0.3.0'), false, 'A prerelease of a phase baseline must not satisfy the stable baseline.');
for (let phase = 1; phase <= 8; phase += 1) {
  assert.match(read(`scripts/verify-phase${phase}.cjs`), /isSemVerAtLeast/, `Phase ${phase} must use the prerelease-safe SemVer comparator.`);
}

assert.equal(pkg.scripts['release:manifest:generate'], 'node scripts/release-source-manifest.cjs generate');
assert.equal(pkg.scripts['release:manifest:verify'], 'node scripts/release-source-manifest.cjs verify');
assert.equal(pkg.scripts['release:evidence'], 'node scripts/generate-release-evidence.cjs');
assert.equal(pkg.scripts['release:package'], 'node scripts/package-release-artifacts.cjs');
assert.match(pkg.scripts.build, /check-bundle-budget\.cjs/, 'Production build must enforce the initial JavaScript budget.');

// Certified RustFS digest is shared by the server and its rc initializer.
const storageImage = 'rustfs/rustfs:1.0.7@sha256:69bd3c4d8d79b74723bfd68c9fbd9085155d4d4b44a5a136d87502f3075cc68c';
for (const file of ['docker-compose.local.yml', 'scripts/lock-container-images.cjs', '.env.production.example']) {
  const content = read(file);
  assert.ok(content.includes(storageImage), file + ' must retain the qualified storage image.');
  assert.doesNotMatch(content, /(?:quay\.io\/)?minio\/(?:minio|mc):/, file + ' must not reference the unavailable legacy registry.');
}
for (const file of ['docker-compose.local.yml', 'docker-compose.production.yml']) {
  const content = read(file);
  assert.match(content, /rustfs_data:\/data/);
  assert.doesNotMatch(content, /minio_data:\/data/, 'Legacy MinIO data must not be mounted into RustFS.');
  assert.match(content, /rustfs-permissions:[\s\S]*?service_completed_successfully/);
}

const productionGate = read('.github/workflows/brisabase-production-gate.yml');
const pushBranches = productionGate.match(/^  push:\s*\n    branches:\s*\[([^\]\n]+)\]/m);
assert.ok(pushBranches, 'Production gate must define push branches explicitly.');
const branches = pushBranches[1].split(',').map((branch) => branch.trim());
assert.ok(branches.includes('main'), 'Production gate must run for every main SHA.');
assert.doesNotMatch(productionGate, /^    (?:paths|paths-ignore|branches-ignore):/m, 'Production gate must not filter out main commits.');
assert.match(productionGate, /npm run release:manifest:verify/, 'Production gate must verify source integrity.');
assert.match(productionGate, /npm run release:validate:docker/, 'Production gate must run Docker release certification.');
assert.match(productionGate, /if: always\(\)/, 'Production gate must retain evidence after failures.');
assert.match(productionGate, /brisabase-release-evidence-\$\{\{ github\.sha \}\}/, 'Evidence must be named by immutable commit SHA.');

for (const file of ['scripts/run-docker-release-gates.sh', 'scripts/run-docker-release-gates.ps1']) {
  const script = read(file);
  assert.match(script, /npm run test:browser/, `${file} must execute the complete Playwright matrix.`);
  assert.doesNotMatch(script, /playwright test e2e\/admin-ui-smoke\.spec\.ts --project=desktop/, `${file} must not certify only desktop smoke.`);
  assert.match(script, /container-images\.txt/, `${file} must preserve immutable image evidence.`);
}

const playwright = read('playwright.config.ts');
for (const project of ['desktop', 'tablet', 'mobile']) assert.match(playwright, new RegExp(`name: '${project}'`));
assert.match(playwright, /globalSetup: '\.\/e2e\/global-setup\.ts'/, 'Browser certification must initialize one shared release session.');
assert.match(playwright, /workers: process\.env\.CI \? 1 : undefined/, 'Stateful browser certification must be serialized in CI.');
for (const spec of ['admin-ui-smoke.spec.ts', 'public-auth-smoke.spec.ts', 'user-password-reset.spec.ts']) {
  assert.match(playwright, new RegExp(spec.replaceAll('.', '\\.')), `${spec} must run in the responsive tablet/mobile matrix.`);
}
assert.match(playwright, /trace: 'retain-on-failure'/, 'Failed browser tests must retain a trace.');
assert.match(playwright, /video: 'retain-on-failure'/, 'Failed browser tests must retain video evidence.');
assert.match(read('e2e/global-setup.ts'), /resetReleaseAdminCache/, 'Each browser run must discard stale release credentials.');
const releaseHelper = read('e2e/helpers/releaseAdmin.ts');
const releaseSetup = read('e2e/global-setup.ts');
assert.ok(releaseSetup.includes("mkdtemp(join(tmpdir(),'brisabase-release-'))"), 'Each browser run must create a private temporary directory.');
assert.ok(releaseSetup.includes('process.env.BRISABASE_E2E_SESSION_DIR=directory'), 'Browser workers must inherit the same per-run session directory.');
assert.ok(releaseHelper.includes('process.env.BRISABASE_E2E_SESSION_DIR') && releaseHelper.includes("path.join(directory,'session.json')"), 'Workers must reuse one session file inside the isolated directory.');
assert.ok(releaseHelper.includes('await readPrivateCache()') && releaseHelper.includes('await writeCache({ apiUrl, session, scope })'), 'Workers must read the shared session and scope.');
assert.ok(releaseHelper.includes('constants.O_NOFOLLOW') && releaseHelper.includes("flag:'wx'"), 'Shared cache must refuse symlinks and create private files exclusively.');
assert.ok(releaseSetup.includes('return cleanup;') && releaseSetup.includes('await rm(directory,{recursive:true,force:true})'), 'Private fixture directory must be cleaned after the run.');

assert.match(read('SECURITY.md'), /security\/advisories\/new/);
assert.match(read('public/.well-known/security.txt'), /^Contact: https:\/\//m);
assert.match(read('public/.well-known/security.txt'), /^Expires: /m);

console.log('Release readiness contract: PASS');

// Shared browser credentials are encrypted before any disk write and authenticated before JSON parsing.
for(const token of ["createCipheriv('aes-256-gcm'","createDecipheriv('aes-256-gcm'","cipher.getAuthTag()","decipher.setAuthTag(","sealCache(Buffer.from(JSON.stringify(cache)","JSON.parse(openCache(","CACHE_LIMIT+CACHE_OVERHEAD"])assert.ok(releaseHelper.includes(token),'Missing release cache envelope control: '+token);
assert.ok(releaseSetup.includes("process.env.BRISABASE_E2E_SESSION_KEY=randomBytes(32).toString('hex')"));
assert.ok(releaseSetup.includes('delete process.env.BRISABASE_E2E_SESSION_KEY'));
const rawSql=read('server/db/realProjectDatabase.ts');
assert.ok(rawSql.includes("queryMode:'extended'")&&rawSql.includes('client.query(singleStatementQuery(executable,'));
assert.ok(rawSql.includes("pg_catalog.set_config('search_path',$1,true)")&&rawSql.includes("quote(schema)+', pg_catalog, pg_temp'"));
assert.ok(rawSql.includes('postgres.sqlEditorTransaction(schema,isolated,'));

assert.ok(rawSql.includes('compileScopedEditorSql(sql)')&&rawSql.includes('...prepared.values,Math.floor(maxRows)+1'));

// Both query parameter numbering and the separately bound limit must retain the PostgreSQL sigil.
assert.ok(read('server/db/scopedSql.ts').includes('append(canonical,String.fromCharCode(36)+values.length,true);'));
assert.ok(rawSql.includes('LIMIT ${String.fromCharCode(36)}${prepared.values.length+1}'));

// Cloud 09 qualification is additive: never replace the original load, restore or browser gate.
for(const file of ['scripts/run-docker-release-gates.sh','scripts/run-docker-release-gates.ps1']){
 const gate=read(file);for(const token of ['test:docker:load','cloud09-mixed.integration.test.ts','cloud09-upgrade.integration.cjs','test:docker:restore','test:docker:restart','test:browser'])assert.ok(gate.includes(token),file+' missing '+token);
}
assert.ok(read('server/tests/cloud09-upgrade.integration.cjs').includes('598f372c0a724197bba17c60151a98475b01c705'));

// The runtime dispatches one-argument handlers with context; HTTP handlers
// need two formal parameters. Keep the actual roundtrip and reconciliation.
const mixed09=read('server/tests/cloud09-mixed.integration.test.ts');
assert.ok(mixed09.includes('export default async (req, ctx)')&&mixed09.includes('Functions HTTP payload preflight mismatch')&&mixed09.includes('Functions HTTP payload mismatch'));
assert.ok(mixed09.includes('const passed=reconciled&&failures.length===0'));
