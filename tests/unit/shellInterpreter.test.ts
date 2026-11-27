import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { COMMAND_NAMES } from '@/core/shell/commands';
import { ShellSession } from '@/core/shell/interpreter';
import {
  expandGlobPattern,
  expandTilde,
  expandVariables,
  matchGlob,
  parseCommandLine,
  tokenize,
} from '@/core/shell/lexer';
import { initVfs, resetVfs, vfsExists, vfsReadText } from '@/core/vfs/vfs';
import { useWmStore } from '@/core/wm/store';

describe('Fish / Starship Lexer & ShellSession Interpreter', () => {
  beforeAll(async () => {
    await initVfs(true);
  });

  beforeEach(async () => {
    await resetVfs();
    useWmStore.setState({
      activeWorkspace: 1,
      activeSpecial: null,
      focusedWindowId: null,
      windows: {},
      bspTrees: {},
      groups: {},
      floatZOrder: [],
    });
  });

  describe('Lexer & pure expansion helpers', () => {
    it('handles single/double quotes, backslash escapes, and variable/tilde expansion', () => {
      const env = { HOME: '/home/himanshu', USER: 'himanshu', '?': '0' };
      const parsed = parseCommandLine(
        `echo '$HOME' "$USER:\\$USER" hello\\ world ~/Projects`,
        env,
      );
      expect(parsed).toHaveLength(1);
      expect(parsed[0].pipeline.commands[0].argv).toEqual([
        'echo',
        '$HOME',
        'himanshu:$USER',
        'hello world',
        '/home/himanshu/Projects',
      ]);

      expect(expandTilde('~', '/home/himanshu')).toBe('/home/himanshu');
      expect(expandTilde('~/.config/hypr', '/home/himanshu')).toBe('/home/himanshu/.config/hypr');
      expect(expandVariables('exit=$? user=${USER}', { USER: 'himanshu', '?': '42' })).toBe(
        'exit=42 user=himanshu',
      );
      expect(tokenize(`cat a | grep b && echo ok || echo err`).map((t) => t.kind)).toEqual([
        'word',
        'word',
        'op',
        'word',
        'word',
        'op',
        'word',
        'word',
        'op',
        'word',
        'word',
      ]);
    });

    it('supports globbing (* and ?) while hiding dotfiles unless prefixed with a dot', () => {
      const files = ['.config', 'README.md', 'notes.txt', 'note1.txt', 'archive.zip'];
      expect(matchGlob('note?.txt', 'note1.txt')).toBe(true);
      expect(matchGlob('note?.txt', 'notes.txt')).toBe(true);
      expect(matchGlob('note?.txt', 'notes12.txt')).toBe(false);
      expect(expandGlobPattern('*.md', files)).toEqual(['README.md']);
      expect(expandGlobPattern('*', files)).toEqual(['archive.zip', 'note1.txt', 'notes.txt', 'README.md']);
      expect(expandGlobPattern('.*', files)).toEqual(['.config']);
    });
  });

  describe('ShellSession execution', () => {
    it('executes pipelines (cat ~/.config/hypr/variables.lua | grep windowGapsIn | wc -l)', async () => {
      const session = new ShellSession();
      const res = await session.execute(
        'cat ~/.config/hypr/variables.lua | grep windowGapsIn | wc -l',
      );
      expect(res.exitCode).toBe(0);
      expect(res.stderr).toBe('');
      expect(res.stdout.trim()).toBe('1');
    });

    it('supports && / || / ; chaining, > and >> redirections, and globbing', async () => {
      const session = new ShellSession();

      const chain = await session.execute(
        'cat /nonexistent 2> /dev/null || echo fallback && echo ok',
      );
      expect(chain.exitCode).toBe(0);
      expect(chain.stdout).toBe('fallback\nok\n');

      await session.execute('echo first > ~/Documents/out.txt');
      await session.execute('echo second >> ~/Documents/out.txt');
      expect(vfsReadText('/home/himanshu/Documents/out.txt')).toBe('first\nsecond\n');

      const globRes = await session.execute('ls -1 ~/Writing/*.md');
      expect(globRes.exitCode).toBe(0);
      expect(globRes.stdout).toContain('building-in-public.md');
    });

    it('supports Tab completion for commands, subcommands, and VFS paths', () => {
      const session = new ShellSession();

      const cmdComp = session.complete('hyprct', 6);
      expect(cmdComp.line).toBe('hyprctl ');

      const subComp = session.complete('hyprctl dis', 11);
      expect(subComp.line).toBe('hyprctl dispatch ');

      const pathComp = session.complete('cat ~/.config/hypr/var', 22);
      expect(pathComp.line).toBe('cat ~/.config/hypr/variables.lua ');
    });

    it('dispatches hyprctl workspace changes live', async () => {
      const session = new ShellSession();
      expect(useWmStore.getState().activeWorkspace).toBe(1);

      const res = await session.execute('hyprctl dispatch workspace 2');
      expect(res.exitCode).toBe(0);
      expect(useWmStore.getState().activeWorkspace).toBe(2);
    });

    it('aborts sudo rm -rf / and sudo rm -rf /* safely without deleting VFS files', async () => {
      const session = new ShellSession();

      const resRoot = await session.execute('sudo rm -rf /');
      expect(resRoot.exitCode).toBe(1);
      expect(resRoot.stdout).toContain('ABORTED');
      expect(vfsExists('/home/himanshu/.config/hypr/variables.lua')).toBe(true);
      expect(vfsExists('/etc/os-release')).toBe(true);

      const resGlob = await session.execute('sudo rm -rf /*');
      expect(resGlob.exitCode).toBe(1);
      expect(resGlob.stdout).toContain('ABORTED');
      expect(vfsExists('/etc/os-release')).toBe(true);
      expect(vfsExists('/home/himanshu/.config/hypr/variables.lua')).toBe(true);
    });

    it('has zero resume commands or placeholders in command registry and help output', async () => {
      const hasResumeCmd = COMMAND_NAMES.some((n) => /resum[eé]/i.test(n));
      expect(hasResumeCmd).toBe(false);

      const session = new ShellSession();
      const help = await session.execute('help');
      expect(help.stdout.toLowerCase()).not.toMatch(/resum[eé]/);
    });
  });
});
