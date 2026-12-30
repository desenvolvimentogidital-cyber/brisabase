import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';

const names = ['projectId','environmentId','organizationId','apiKey','table','bucket','uploadId','oldSession','otherSession','hostingSiteId','hostingSlug','hostingActiveId','hostingRollbackId','hostingPrunedId'] as const;
export type RestartFixture = Record<typeof names[number], string>;
export function validateRestartFixture(value: unknown): RestartFixture {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid restart fixture.');
  const source = value as Record<string, unknown>;
  if (Object.keys(source).length !== names.length) throw new Error('Invalid restart fixture fields.');
  const result = {} as RestartFixture;
  for (const name of names) {
    const field = source[name];
    if (typeof field !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(field)) throw new Error('Invalid restart fixture field: ' + name);
    if (name === 'apiKey' && !/^bb_(?:pub|sec|srv)_[A-Za-z0-9_-]{32}$/.test(field)) throw new Error('Invalid disposable API key.');
    result[name] = field;
  }
  return result;
}
async function privateFixture(file: string, flags: number) {
  if (!file || !path.isAbsolute(file)) throw new Error('An absolute disposable fixture path is required.');
  const handle = await open(file, flags | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.nlink !== 1 || (info.mode & 0o077) !== 0 ||
        (typeof process.getuid === 'function' && info.uid !== process.getuid()) || info.size > 8192) throw new Error('Restart fixture must be a private regular file.');
    return handle;
  } catch (error) { await handle.close(); throw error; }
}
export async function writeRestartFixture(file: string, value: unknown): Promise<void> {
  const validated = validateRestartFixture(value);
  const handle = await privateFixture(file, constants.O_WRONLY);
  try { await handle.truncate(0); await handle.writeFile(JSON.stringify(validated), 'utf8'); }
  finally { await handle.close(); }
}
export async function readRestartFixture(file: string): Promise<RestartFixture> {
  const handle = await privateFixture(file, constants.O_RDONLY);
  try { return validateRestartFixture(JSON.parse(await handle.readFile('utf8'))); }
  finally { await handle.close(); }
}
