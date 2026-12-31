import { ensureReleaseScope, resetReleaseAdminCache } from './helpers/releaseAdmin';
import { mkdtemp, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export default async function globalSetup(): Promise<() => Promise<void>> {
  // Every Playwright invocation receives one real administrative session and
  // one isolated project scope. Worker processes reuse the short-lived cache
  // instead of competing with the production brute-force limits.
  const directory=await mkdtemp(join(tmpdir(),'brisabase-release-'));
  // Workers inherit the exact directory created for this invocation.
  const previous=process.env.BRISABASE_E2E_SESSION_DIR;
  const cleanup=async()=>{
    try{await resetReleaseAdminCache();}
    finally{
      await rm(directory,{recursive:true,force:true});
      if(previous===undefined)delete process.env.BRISABASE_E2E_SESSION_DIR;
      else process.env.BRISABASE_E2E_SESSION_DIR=previous;
    }
  };
  process.env.BRISABASE_E2E_SESSION_DIR=directory;
  try { if(process.platform!=='win32')await chmod(directory,0o700); await ensureReleaseScope(); }
  catch(error){await cleanup();throw error;}
  return cleanup;
}
