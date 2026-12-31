import { constants } from 'node:fs';
import { open, lstat } from 'node:fs/promises';
import path from 'node:path';
import { assertBackupSize, MAX_BACKUP_ARTIFACT_BYTES, readBoundedBackupStream } from './backupLimits';

/** Local artifacts are only used by explicit test mode. */
export function localArtifactPath(root: string, id: string): string {
  if (typeof id !== 'string' || !/^bak_[a-f0-9]{20}$/.test(id)) throw new Error('Invalid backup identifier.');
  return path.join(root, id + '.bbbak');
}
export async function readLocalArtifact(root: string, id: string): Promise<Buffer> {
  const file = localArtifactPath(root, id);
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
  try {
    const info = await handle.stat();
    const entry = await lstat(file);
    if (!info.isFile() || !entry.isFile() || info.dev !== entry.dev || info.ino !== entry.ino) throw new Error('Invalid local backup artifact.');
    assertBackupSize(info.size);
    const bytes = await readBoundedBackupStream(handle.createReadStream({autoClose:false}), MAX_BACKUP_ARTIFACT_BYTES);
    if (bytes.length !== info.size) throw new Error('Local backup artifact changed during read.');
    return bytes;
  } finally { await handle.close(); }
}
