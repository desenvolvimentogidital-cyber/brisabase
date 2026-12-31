import type { Readable } from 'node:stream';

export const MAX_BACKUP_ARTIFACT_BYTES = 64 * 1024 * 1024;
export const MAX_BACKUP_CAPTURE_BYTES = 16 * 1024 * 1024;
export const MAX_BACKUP_CHAIN_BYTES = 128 * 1024 * 1024;

export function assertBackupSize(size: number, limit = MAX_BACKUP_ARTIFACT_BYTES): void {
  if (!Number.isSafeInteger(size) || size < 0 || size > limit) throw new Error('Backup size exceeds the embedded recovery limit.');
}

export async function readBoundedBackupStream(stream: Readable, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of stream) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      assertBackupSize(size, limit);
      chunks.push(bytes);
    }
    return Buffer.concat(chunks, size);
  } finally {
    stream.destroy();
  }
}
