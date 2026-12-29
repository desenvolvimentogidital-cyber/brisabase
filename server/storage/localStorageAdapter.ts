import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { StorageAdapter } from './storageAdapter';
import { logger } from '../logger';
import { config } from '../config';

export class LocalStorageAdapter implements StorageAdapter {
  private rootDir: string;

  constructor(storageDir?: string) {
    if (!config.testMode) throw new Error('Local filesystem adapter is restricted to isolated tests.');
    this.rootDir = storageDir || path.join(process.cwd(), 'server', 'storage', 'data');
    fs.mkdirSync(this.rootDir, { recursive: true, mode: 0o700 });
    this.rootDir = fs.realpathSync(this.rootDir);
    logger.info(`Local Storage Adapter initialized at ${this.rootDir}`);
  }

  private resolveKey(storageKey: string): string {
    if (typeof storageKey !== 'string' || storageKey.length > 4096 ||
        !/^[a-zA-Z0-9/_\-.]+$/.test(storageKey) || path.isAbsolute(storageKey)) {
      throw new Error('Invalid storage key.');
    }
    const segments = storageKey.split('/').filter(Boolean);
    if (storageKey !== '.' && segments.some(segment => segment === '.' || segment === '..')) {
      throw new Error('Invalid storage key: path traversal detected.');
    }
    const root = this.rootDir;
    if (fs.realpathSync(root) !== root) throw new Error('Storage root changed.');
    const resolved = path.resolve(root, storageKey);
    if (resolved !== root && !resolved.startsWith(root + path.sep)) throw new Error('Invalid storage key.');
    let current = root;
    for (const segment of segments) {
      current = path.join(current, segment);
      const stat = fs.lstatSync(current, { throwIfNoEntry: false });
      if (stat?.isSymbolicLink() || (stat?.isFile() && stat.nlink !== 1) || (stat && !stat.isDirectory() && !stat.isFile())) throw new Error('Unsafe storage path denied.');
    }
    return resolved;
  }

  public async putObject(storageKey: string, data: Buffer, _mimeType: string): Promise<{ etag?: string }> {
    if (!Buffer.isBuffer(data) || typeof storageKey !== 'string' || typeof _mimeType !== 'string') throw new Error('Invalid binary storage input.');
    const fullPath = this.resolveKey(storageKey);
    if (fullPath === this.rootDir) throw new Error('Invalid storage object path.');
    const root = this.rootDir;
    const parent = path.resolve(path.dirname(fullPath));
    if (parent !== root) {
      const relative = path.relative(root, parent);
      if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new Error('Invalid storage directory.');
      if (!parent.startsWith(root + path.sep)) throw new Error('Invalid storage directory.');
      fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
    }
    if (fs.realpathSync(parent) !== parent) throw new Error('Symlink storage directory denied.');
    if (!fullPath.startsWith(this.rootDir + path.sep)) throw new Error('Invalid storage object path.');
    const fd = fs.openSync(fullPath, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, 0o600);
    try {
      const info = fs.fstatSync(fd);
      if (!info.isFile() || info.nlink !== 1) throw new Error('Storage object must be a regular private file.');
      fs.fchmodSync(fd, 0o600);
      fs.ftruncateSync(fd, 0);
      fs.writeFileSync(fd, data);
    } finally { fs.closeSync(fd); }
    const etag = crypto.createHash('md5').update(data).digest('hex');
    return { etag };
  }

  public async getObject(storageKey: string): Promise<Buffer | null> {
    const fullPath = this.resolveKey(storageKey);
    if (!fs.existsSync(fullPath)) return null;
    return fs.readFileSync(fullPath);
  }

  public async getObjectStream(storageKey: string, range?: { start: number; end?: number }): Promise<Readable | null> {
    const fullPath = this.resolveKey(storageKey);
    if (!fs.existsSync(fullPath)) return null;
    return fs.createReadStream(fullPath, range ? { start: range.start, end: range.end } : undefined);
  }

  public async deleteObject(storageKey: string): Promise<boolean> {
    const fullPath = this.resolveKey(storageKey);
    if (!fs.existsSync(fullPath)) return false;
    fs.unlinkSync(fullPath);
    return true;
  }

  public async copyObject(sourceKey: string, destKey: string): Promise<boolean> {
    const src = this.resolveKey(sourceKey);
    const dest = this.resolveKey(destKey);
    if (!fs.existsSync(src)) return false;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    return true;
  }

  public async moveObject(sourceKey: string, destKey: string): Promise<boolean> {
    const src = this.resolveKey(sourceKey);
    const dest = this.resolveKey(destKey);
    if (!fs.existsSync(src)) return false;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.renameSync(src, dest);
    return true;
  }

  public async headObject(storageKey: string): Promise<{ size: number; etag?: string } | null> {
    const fullPath = this.resolveKey(storageKey);
    if (!fs.existsSync(fullPath)) return null;
    const stats = fs.statSync(fullPath);
    const data = fs.readFileSync(fullPath);
    return {
      size: stats.size,
      etag: crypto.createHash('md5').update(data).digest('hex'),
    };
  }

  public async listObjects(prefix: string): Promise<string[]> {
    const prefixPath = this.resolveKey(prefix || '.');
    const results: string[] = [];
    if (!fs.existsSync(prefixPath)) return results;

    const walk = (dir: string) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile() && fs.lstatSync(fullPath).nlink === 1) {
          results.push(path.relative(this.rootDir, fullPath).replace(/\\/g, '/'));
        }
      }
    };

    walk(prefixPath);
    return results;
  }

  public async createSignedUrl(_storageKey: string, _expiresInSeconds: number): Promise<string> {
    // For local adapter, signed URL is a direct link (development only)
    return '/storage/v1/object/local/';
  }

  public async createSignedUploadUrl(_storageKey: string, _expiresInSeconds: number): Promise<string> {
    return '/storage/v1/object/upload-local/';
  }

  public async getHealth(): Promise<{ status: string }> {
    try {
      fs.accessSync(this.rootDir, fs.constants.W_OK);
      return { status: 'ok' };
    } catch {
      return { status: 'degraded' };
    }
  }
}
