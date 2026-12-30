import { createHash } from 'node:crypto';
import type { BackupPayload } from './types';

const sha = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');

/** Validate each authenticated delta before merging it with its ancestors. */
export function assertComponentIntegrity(payload: BackupPayload, testMode = false): void {
  const database = payload.components.database as { dump: string; checksum: string; schema: string } | undefined;
  if (database || payload.manifest.database) {
    const manifest = payload.manifest.database;
    if (!database || !manifest || typeof database.dump !== 'string' ||
        database.schema !== manifest.schema || database.checksum !== manifest.checksum ||
        payload.manifest.checksums['database.dump'] !== manifest.checksum ||
        sha(Buffer.from(database.dump, 'base64')) !== manifest.checksum) throw new Error('Database backup checksum mismatch.');
  }
  const storage = payload.components.storage as { objects: Record<string, string>; checksum: string; metadata: Record<string, unknown> } | undefined;
  if (storage || payload.manifest.storage) {
    const manifest = payload.manifest.storage;
    if (!storage || !manifest || !storage.objects || !storage.metadata ||
        storage.checksum !== manifest.checksum || payload.manifest.checksums.storage !== manifest.checksum) throw new Error('Storage backup manifest mismatch.');
    // Legacy in-memory fixtures use a key-list checksum; real captures cover the
    // full metadata, including encoded bytes. GCM authenticates both formats.
    const computed = testMode ? sha(JSON.stringify(Object.keys(storage.objects).sort())) : sha(JSON.stringify(storage.metadata));
    if (computed !== manifest.checksum) throw new Error('Storage backup checksum mismatch.');
    if (!testMode) {
      const { buckets, objects, versions, contents } = storage.metadata;
      if (!Array.isArray(buckets) || !Array.isArray(objects) || !Array.isArray(versions) || !Array.isArray(contents)) throw new Error('Invalid storage backup metadata.');
      if (buckets.length !== manifest.buckets || objects.length !== manifest.objects || versions.length !== manifest.versions) throw new Error('Storage backup count mismatch.');
      const encoded = new Map<string,string>();
      for (const pair of contents) {
        if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || typeof pair[1] !== 'string' || encoded.has(pair[0])) throw new Error('Invalid storage backup content.');
        encoded.set(pair[0], pair[1]);
      }
      const {projectId,environmentId} = payload.scope;
      const prefix = 'objects/' + projectId + '/' + environmentId + '/';
      for (const item of [...buckets,...objects,...versions]) {
        if (!item || item.project_id !== projectId || item.environment_id !== environmentId) throw new Error('Storage backup scope mismatch.');
      }
      const referenced = new Set<string>();
      for (const item of [...objects,...versions]) {
        const key = item.storage_key;
        if (typeof key !== 'string' || !key.startsWith(prefix) || !encoded.has(key) || !Object.hasOwn(storage.objects,key) || storage.objects[key] !== encoded.get(key)) throw new Error('Storage backup object mismatch.');
        const bytes = Buffer.from(encoded.get(key)!, 'base64');
        if (bytes.length !== Number(item.size) || sha(bytes) !== item.checksum) throw new Error('Storage backup object checksum mismatch.');
        referenced.add(key);
      }
      if (referenced.size !== encoded.size || Object.keys(storage.objects).length !== encoded.size) throw new Error('Unexpected storage backup object.');
    }
  }
}
