import { configureSingle, fs, InMemory } from '@zenfs/core';
import { IndexedDB } from '@zenfs/dom';
import { buildSeedFiles, VFS_SEED_VERSION } from '@/core/vfs/seedManifest';

export interface VfsEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  mtimeMs: number;
}

type VfsWriteListener = (path: string, content: string) => void;

const listeners = new Set<VfsWriteListener>();
const SEED_MARKER_PATH = '/home/himanshu/.local/state/caelestia/.seed-version';
let initPromise: Promise<'indexeddb' | 'memory'> | null = null;
let activeBackend: 'indexeddb' | 'memory' = 'memory';

export function subscribeVfsWrites(listener: VfsWriteListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notifyWrite(path: string, content: string) {
  for (const listener of listeners) {
    listener(path, content);
  }
}

export function normalizePath(inputPath: string, cwd = '/home/himanshu'): string {
  let raw = inputPath.trim();
  if (!raw || raw === '~') return '/home/himanshu';
  if (raw.startsWith('~/')) {
    raw = `/home/himanshu/${raw.slice(2)}`;
  } else if (!raw.startsWith('/')) {
    raw = `${cwd.replace(/\/+$/, '')}/${raw}`;
  }

  const parts: string[] = [];
  for (const segment of raw.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return `/${parts.join('/')}`;
}

export function parentDir(filePath: string): string {
  const norm = normalizePath(filePath);
  const idx = norm.lastIndexOf('/');
  return idx <= 0 ? '/' : norm.slice(0, idx);
}

export function baseName(filePath: string): string {
  const norm = normalizePath(filePath);
  const idx = norm.lastIndexOf('/');
  return norm.slice(idx + 1) || '/';
}

function ensureDirSync(dirPath: string): void {
  const norm = normalizePath(dirPath);
  if (norm === '/') return;
  const segments = norm.split('/').filter(Boolean);
  let cur = '';
  for (const seg of segments) {
    cur += `/${seg}`;
    if (!fs.existsSync(cur)) {
      fs.mkdirSync(cur);
    }
  }
}

async function seedIfNeeded(): Promise<void> {
  let currentVersion = '';
  try {
    if (fs.existsSync(SEED_MARKER_PATH)) {
      currentVersion = fs.readFileSync(SEED_MARKER_PATH, 'utf8').trim();
    }
  } catch {
    currentVersion = '';
  }

  if (currentVersion === VFS_SEED_VERSION) return;

  const files = buildSeedFiles();
  for (const [filePath, content] of Object.entries(files)) {
    ensureDirSync(parentDir(filePath));
    // Preserve user-edited files across minor version updates unless missing
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, content, 'utf8');
    }
  }

  // Ensure standard home subdirs exist even if empty
  for (const emptyDir of [
    '/home/himanshu/Desktop',
    '/home/himanshu/Documents',
    '/home/himanshu/Downloads',
    '/home/himanshu/Pictures/Screenshots',
    '/home/himanshu/.local/state/caelestia',
  ]) {
    ensureDirSync(emptyDir);
  }

  ensureDirSync(parentDir(SEED_MARKER_PATH));
  fs.writeFileSync(SEED_MARKER_PATH, VFS_SEED_VERSION, 'utf8');
}

export async function initVfs(forceMemory = false): Promise<'indexeddb' | 'memory'> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      if (!forceMemory && typeof indexedDB !== 'undefined') {
        await configureSingle({ backend: IndexedDB, storeName: 'caelestia-desktop-vfs' });
        activeBackend = 'indexeddb';
      } else {
        await configureSingle({ backend: InMemory });
        activeBackend = 'memory';
      }
    } catch {
      await configureSingle({ backend: InMemory });
      activeBackend = 'memory';
    }
    await seedIfNeeded();
    return activeBackend;
  })();

  return initPromise;
}

export function getVfsBackend(): 'indexeddb' | 'memory' {
  return activeBackend;
}

export async function resetVfs(): Promise<void> {
  const files = buildSeedFiles();
  for (const [filePath, content] of Object.entries(files)) {
    ensureDirSync(parentDir(filePath));
    fs.writeFileSync(filePath, content, 'utf8');
    notifyWrite(filePath, content);
  }
  ensureDirSync(parentDir(SEED_MARKER_PATH));
  fs.writeFileSync(SEED_MARKER_PATH, VFS_SEED_VERSION, 'utf8');
}

export function vfsExists(targetPath: string, cwd = '/home/himanshu'): boolean {
  return fs.existsSync(normalizePath(targetPath, cwd));
}

export function vfsIsDir(targetPath: string, cwd = '/home/himanshu'): boolean {
  const norm = normalizePath(targetPath, cwd);
  if (!fs.existsSync(norm)) return false;
  return fs.statSync(norm).isDirectory();
}

export function vfsReadText(targetPath: string, cwd = '/home/himanshu'): string {
  const norm = normalizePath(targetPath, cwd);
  return fs.readFileSync(norm, 'utf8');
}

export function vfsWriteText(targetPath: string, content: string, cwd = '/home/himanshu'): void {
  const norm = normalizePath(targetPath, cwd);
  ensureDirSync(parentDir(norm));
  fs.writeFileSync(norm, content, 'utf8');
  notifyWrite(norm, content);
}

export function vfsMkdir(targetPath: string, cwd = '/home/himanshu'): void {
  ensureDirSync(normalizePath(targetPath, cwd));
}

export function vfsRemove(targetPath: string, recursive = false, cwd = '/home/himanshu'): void {
  const norm = normalizePath(targetPath, cwd);
  if (!fs.existsSync(norm)) return;
  const stat = fs.statSync(norm);
  if (stat.isDirectory()) {
    if (recursive) {
      for (const child of fs.readdirSync(norm)) {
        vfsRemove(`${norm}/${child}`, true);
      }
    }
    fs.rmdirSync(norm);
  } else {
    fs.unlinkSync(norm);
  }
}

export function vfsListDir(targetPath: string, cwd = '/home/himanshu'): VfsEntry[] {
  const norm = normalizePath(targetPath, cwd);
  const names = fs.readdirSync(norm);
  const entries: VfsEntry[] = [];
  for (const name of names) {
    const full = norm === '/' ? `/${name}` : `${norm}/${name}`;
    try {
      const st = fs.statSync(full);
      entries.push({
        name,
        path: full,
        isDirectory: st.isDirectory(),
        size: st.size,
        mtimeMs: st.mtimeMs,
      });
    } catch {
      // Skip broken entry
    }
  }
  return entries.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function vfsCopy(srcPath: string, dstPath: string, cwd = '/home/himanshu'): void {
  const src = normalizePath(srcPath, cwd);
  const dst = normalizePath(dstPath, cwd);
  if (vfsIsDir(src)) {
    ensureDirSync(dst);
    for (const child of fs.readdirSync(src)) {
      vfsCopy(`${src}/${child}`, `${dst}/${child}`);
    }
  } else {
    const content = fs.readFileSync(src, 'utf8');
    vfsWriteText(dst, content);
  }
}

export function vfsMove(srcPath: string, dstPath: string, cwd = '/home/himanshu'): void {
  const src = normalizePath(srcPath, cwd);
  const dst = normalizePath(dstPath, cwd);
  if (src === dst) return;
  if (!vfsExists(src)) {
    throw new Error(`mv: cannot stat '${srcPath}': No such file or directory`);
  }
  if (vfsIsDir(src) && dst.startsWith(`${src}/`)) {
    throw new Error(`mv: cannot move '${srcPath}' to a subdirectory of itself`);
  }
  vfsCopy(src, dst);
  vfsRemove(src, true);
}

export function vfsFind(rootPath: string, maxDepth = 6, cwd = '/home/himanshu'): VfsEntry[] {
  const start = normalizePath(rootPath, cwd);
  const results: VfsEntry[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > maxDepth) return;
    for (const entry of vfsListDir(dir)) {
      results.push(entry);
      if (entry.isDirectory) {
        walk(entry.path, depth + 1);
      }
    }
  };
  if (vfsIsDir(start)) walk(start, 1);
  return results;
}
