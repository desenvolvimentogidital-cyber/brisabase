import { ensureReleaseScope, resetReleaseAdminCache } from './helpers/releaseAdmin';
import { mkdtemp, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

export default async function globalSetup(): Promise<() => Promise<void>> {
  // Every Playwright invocation receives one real administrative session and
  // one isolated project scope. Worker processes reuse the short-lived cache
  // instead of competing with the production brute-force limits.
  const directory=await mkdtemp(join(tmpdir(),'brisabase-release-'));
  // Workers inherit the exact directory created for this invocation.
  const previous=process.env.BRISABASE_E2E_SESSION_DIR;
  const previousKey=process.env.BRISABASE_E2E_SESSION_KEY;
  const cleanup=async()=>{
    try{await resetReleaseAdminCache();}
    finally{
      await rm(directory,{recursive:true,force:true});
      if(previous===undefined)delete process.env.BRISABASE_E2E_SESSION_DIR;
      else process.env.BRISABASE_E2E_SESSION_DIR=previous;
      if(previousKey===undefined)delete process.env.BRISABASE_E2E_SESSION_KEY;
      else process.env.BRISABASE_E2E_SESSION_KEY=previousKey;
    }
  };
  process.env.BRISABASE_E2E_SESSION_DIR=directory;
  process.env.BRISABASE_E2E_SESSION_KEY=randomBytes(32).toString('hex');
  try { if(process.platform!=='win32')await chmod(directory,0o700); await ensureReleaseScope(); }
  catch(error){await cleanup();throw error;}
  return cleanup;
}
