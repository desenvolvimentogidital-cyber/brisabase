import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { StorageAdapter } from './storageAdapter';
import { logger } from '../logger';
import { config } from '../config';

// Only the test fixture uses this format. Production objects remain in S3/RustFS.
const MAGIC = Buffer.from('BBF1');
const INTERNAL_PREFIX = '.__bb_fixture_';
const KEY_FILE = INTERNAL_PREFIX + 'key';
const IV_SIZE = 12;
const TAG_SIZE = 16;
const HEADER_SIZE = MAGIC.length + IV_SIZE + TAG_SIZE;

export class LocalStorageAdapter implements StorageAdapter {
  private readonly rootDir: string;
  private readonly fixtureSecret: Buffer;

  constructor(storageDir?: string) {
    if (!config.testMode) throw new Error('Local filesystem adapter is restricted to isolated tests.');
    const root = storageDir || fs.mkdtempSync(path.join(os.tmpdir(), 'brisabase-storage-'));
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    if (fs.lstatSync(root).isSymbolicLink()) throw new Error('Symlink storage root denied.');
    this.rootDir = fs.realpathSync(root);
    this.assertPrivateDirectory(this.rootDir);
    // A dedicated, owner-only key persists for explicit fixture directories.
    // It is never exposed through the object API or included in object listings.
    const secretPath = path.join(this.rootDir, KEY_FILE);
    let fd: number | undefined;
    try {
      fd = fs.openSync(secretPath, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    if (fd !== undefined) {
      try {
        this.assertPrivateFile(fs.fstatSync(fd));
        fs.writeFileSync(fd, crypto.randomBytes(32));
        fs.fsyncSync(fd);
      } finally { fs.closeSync(fd); }
    }
    this.fixtureSecret = this.readPrivateFile(secretPath);
    if (this.fixtureSecret.length !== 32) throw new Error('Invalid fixture storage key.');
    logger.info(`Local Storage Adapter initialized at ${this.rootDir}`);
  }

  private assertPrivateDirectory(directory: string): void {
    const root = this.rootDir;
    const normalized = path.resolve(directory);
    if (normalized !== directory || (normalized !== root && !normalized.startsWith(root + path.sep))) {
      throw new Error('Directory is outside the fixture root.');
    }
    const info = fs.lstatSync(normalized);
    if (!info.isDirectory() || info.isSymbolicLink() || (process.getuid && info.uid !== process.getuid()) ||
        (process.platform !== 'win32' && (info.mode & 0o077) !== 0)) throw new Error('Storage directory must be private and owned by the current user.');
  }

  private assertPrivateFile(info: fs.Stats): void {
    if (!info.isFile() || info.nlink !== 1 || (process.getuid && info.uid !== process.getuid()) ||
        (process.platform !== 'win32' && (info.mode & 0o077) !== 0)) throw new Error('Storage object must be a regular private file.');
  }

  private readPrivateFile(file: string): Buffer {
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      this.assertPrivateFile(fs.fstatSync(fd));
      return fs.readFileSync(fd);
    } finally { fs.closeSync(fd); }
  }

  private resolveKey(storageKey: string): string {
    if (typeof storageKey !== 'string' || storageKey.length > 4096 ||
        !/^[a-zA-Z0-9/_\-.]+$/.test(storageKey) || path.isAbsolute(storageKey)) {
      throw new Error('Invalid storage key.');
    }
    const segments = storageKey.split('/').filter(Boolean);
    if (segments.some(segment => segment.startsWith(INTERNAL_PREFIX) || segment === '..' ||
        (segment === '.' && storageKey !== '.'))) throw new Error('Invalid storage key: reserved or unsafe path.');
    const root = this.rootDir;
    this.assertPrivateDirectory(root);
    if (fs.realpathSync(root) !== root) throw new Error('Storage root changed.');
    const resolved = path.resolve(root, storageKey);
    if (resolved !== root && !resolved.startsWith(root + path.sep)) throw new Error('Invalid storage key.');
    let current = root;
    for (const segment of segments) {
      current = path.join(current, segment);
      const stat = fs.lstatSync(current, { throwIfNoEntry: false });
      if (!stat) continue;
      if (stat.isDirectory() && !stat.isSymbolicLink()) this.assertPrivateDirectory(current);
      else this.assertPrivateFile(stat);
    }
    return resolved;
  }

  private objectPath(storageKey: string): string {
    const file = this.resolveKey(storageKey);
    if (file === this.rootDir) throw new Error('Invalid storage object path.');
    return file;
  }

  private aad(file: string): Buffer {
    return Buffer.from('brisabase-fixture-v1:' + path.relative(this.rootDir, file).split(path.sep).join('/'), 'utf8');
  }

  private seal(data: Buffer, file: string): Buffer {
    const iv = crypto.randomBytes(IV_SIZE);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.fixtureSecret, iv);
    cipher.setAAD(this.aad(file));
    const body = Buffer.concat([cipher.update(data), cipher.final()]);
    return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
  }

  private unseal(envelope: Buffer, file: string): Buffer {
    if (envelope.length < HEADER_SIZE || !envelope.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Invalid fixture object envelope.');
    const iv = envelope.subarray(MAGIC.length, MAGIC.length + IV_SIZE);
    const tag = envelope.subarray(MAGIC.length + IV_SIZE, HEADER_SIZE);
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.fixtureSecret, iv);
    decipher.setAAD(this.aad(file));
    decipher.setAuthTag(tag);
    // Never return plaintext until the entire object has been authenticated.
    return Buffer.concat([decipher.update(envelope.subarray(HEADER_SIZE)), decipher.final()]);
  }

  public async putObject(storageKey: string, data: Buffer, _mimeType: string): Promise<{ etag?: string }> {
    if (!Buffer.isBuffer(data) || typeof storageKey !== 'string' || typeof _mimeType !== 'string') throw new Error('Invalid binary storage input.');
    const fullPath = this.objectPath(storageKey);
    const root = this.rootDir;
    const parent = path.resolve(path.dirname(fullPath));
    if (parent !== root) {
      const relative = path.relative(root, parent);
      if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new Error('Invalid storage directory.');
      if (!parent.startsWith(root + path.sep)) throw new Error('Invalid storage directory.');
      fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
    }
    this.resolveKey(storageKey);
    this.assertPrivateDirectory(parent);
    if (fs.realpathSync(parent) !== parent) throw new Error('Symlink storage directory denied.');
    const envelope = this.seal(data, fullPath);
    // Write only an authenticated ciphertext envelope to a private exclusive file.
    // Atomic replacement never truncates an existing inode.
    const temporary = path.join(parent, INTERNAL_PREFIX + crypto.randomUUID());
    const fd = fs.openSync(temporary, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
    try {
      try {
        this.assertPrivateFile(fs.fstatSync(fd));
        fs.writeFileSync(fd, envelope);
        fs.fsyncSync(fd);
      } finally { fs.closeSync(fd); }
      this.resolveKey(storageKey);
      if (fs.realpathSync(parent) !== parent) throw new Error('Storage parent changed.');
      const destination = path.resolve(fullPath);
      if (destination !== fullPath || !destination.startsWith(root + path.sep) || path.dirname(destination) !== parent) {
        throw new Error('Invalid atomic replacement destination.');
      }
      fs.renameSync(temporary, destination);
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
    return { etag: crypto.createHash('md5').update(data).digest('hex') };
  }

  public async getObject(storageKey: string): Promise<Buffer | null> {
    const fullPath = this.objectPath(storageKey);
    if (!fs.existsSync(fullPath)) return null;
    return this.unseal(this.readPrivateFile(fullPath), fullPath);
  }

  public async getObjectStream(storageKey: string, range?: { start: number; end?: number }): Promise<Readable | null> {
    const data = await this.getObject(storageKey);
    if (data === null) return null;
    if (!range) return Readable.from([data]);
    if (!Number.isSafeInteger(range.start) || range.start < 0 ||
        (range.end !== undefined && (!Number.isSafeInteger(range.end) || range.end < range.start))) throw new Error('Invalid object range.');
    return Readable.from([data.subarray(range.start, range.end === undefined ? undefined : range.end + 1)]);
  }

  public async deleteObject(storageKey: string): Promise<boolean> {
    const fullPath = this.objectPath(storageKey);
    if (!fs.existsSync(fullPath)) return false;
    fs.unlinkSync(fullPath);
    return true;
  }

  public async copyObject(sourceKey: string, destKey: string): Promise<boolean> {
    const source = this.objectPath(sourceKey);
    const destination = this.objectPath(destKey);
    const data = await this.getObject(sourceKey);
    if (data === null) return false;
    if (source !== destination) await this.putObject(destKey, data, 'application/octet-stream');
    return true;
  }

  public async moveObject(sourceKey: string, destKey: string): Promise<boolean> {
    const source = this.objectPath(sourceKey);
    const destination = this.objectPath(destKey);
    if (source === destination) return (await this.getObject(sourceKey)) !== null;
    if (!await this.copyObject(sourceKey, destKey)) return false;
    return this.deleteObject(sourceKey);
  }

  public async headObject(storageKey: string): Promise<{ size: number; etag?: string } | null> {
    const data = await this.getObject(storageKey);
    return data === null ? null : { size: data.length, etag: crypto.createHash('md5').update(data).digest('hex') };
  }

  public async listObjects(prefix: string): Promise<string[]> {
    const prefixPath = this.resolveKey(prefix || '.');
    const results: string[] = [];
    if (!fs.existsSync(prefixPath)) return results;
    const walk = (dir: string) => {
      this.assertPrivateDirectory(dir);
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith(INTERNAL_PREFIX) || entry.isSymbolicLink()) continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(fullPath);
        else if (entry.isFile()) {
          const stat = fs.lstatSync(fullPath);
          if (stat.nlink === 1 && (!process.getuid || stat.uid === process.getuid()) &&
              (process.platform === 'win32' || (stat.mode & 0o077) === 0)) results.push(path.relative(this.rootDir, fullPath).replace(/\\/g, '/'));
        }
      }
    };
    if (fs.lstatSync(prefixPath).isFile()) return [path.relative(this.rootDir, prefixPath).replace(/\\/g, '/')];
    walk(prefixPath);
    return results;
  }

  public async createSignedUrl(_storageKey: string, _expiresInSeconds: number): Promise<string> {
    return '/storage/v1/object/local/';
  }

  public async createSignedUploadUrl(_storageKey: string, _expiresInSeconds: number): Promise<string> {
    return '/storage/v1/object/upload-local/';
  }

  public async getHealth(): Promise<{ status: string }> {
    try {
      this.assertPrivateDirectory(this.rootDir);
      fs.accessSync(this.rootDir, fs.constants.W_OK);
      return { status: 'ok' };
    } catch { return { status: 'degraded' }; }
  }
}
