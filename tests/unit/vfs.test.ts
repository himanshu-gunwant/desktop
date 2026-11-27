import { beforeAll, describe, expect, it } from 'vitest';
import {
  initVfs,
  normalizePath,
  resetVfs,
  vfsExists,
  vfsListDir,
  vfsMkdir,
  vfsReadText,
  vfsRemove,
  vfsWriteText,
} from '@/core/vfs/vfs';

describe('ZenFS Virtual Filesystem', () => {
  beforeAll(async () => {
    await initVfs(true);
  });

  it('seeds sanitized dotfiles and portfolio content without any resume files', () => {
    expect(vfsExists('/home/himanshu/.config/hypr/variables.lua')).toBe(true);
    expect(vfsExists('/home/himanshu/.config/caelestia/shell.json')).toBe(true);
    expect(vfsExists('/home/himanshu/Projects/Relay-X/README.md')).toBe(true);
    expect(vfsExists('/home/himanshu/Projects/Paste/README.md')).toBe(true);
    expect(vfsExists('/home/himanshu/Documents/resume.md')).toBe(false);
    expect(vfsExists('/home/himanshu/Documents/resume.pdf')).toBe(false);
  });

  it('supports path normalization, create, read, list, remove, and reset', async () => {
    expect(normalizePath('~/.config/../Projects/./Paste')).toBe('/home/himanshu/Projects/Paste');
    vfsMkdir('~/Documents/notes');
    vfsWriteText('~/Documents/notes/todo.txt', 'test-arch');
    expect(vfsReadText('~/Documents/notes/todo.txt')).toBe('test-arch');
    expect(vfsListDir('~/Documents/notes').map((e) => e.name)).toContain('todo.txt');

    vfsRemove('~/Documents/notes', true);
    expect(vfsExists('~/Documents/notes')).toBe(false);

    vfsWriteText('~/.config/hypr/variables.lua', 'windowRounding = 0');
    await resetVfs();
    expect(vfsReadText('~/.config/hypr/variables.lua')).toContain('windowRounding');
  });
});
