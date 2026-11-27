import type { M3Variant, NormalWorkspaceId, SpecialWorkspaceName } from '@/core/contracts';
import { launchAppById } from '@/core/services/bootstrap';
import { useDesktopStore } from '@/core/services/desktopStore';
import { listSchemePresets } from '@/core/theme/themeEngine';
import {
  baseName,
  normalizePath,
  parentDir,
  vfsCopy,
  vfsExists,
  vfsFind,
  vfsIsDir,
  vfsListDir,
  vfsMkdir,
  vfsMove,
  vfsReadText,
  vfsRemove,
  vfsWriteText,
  type VfsEntry,
} from '@/core/vfs/vfs';
import { useWmStore } from '@/core/wm/store';
import { matchGlob } from '@/core/shell/lexer';
import githubData from '@/data/github.json';
import portfolioData from '@/data/portfolio.json';

export type ShellOverlayKind = 'neo' | 'cava' | 'pokedex' | 'kurukuru';

export interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface ShellCommandContext {
  cwd: string;
  env: Record<string, string>;
  stdin: string;
  isTty: boolean;
  windowId?: string;
  history: string[];
  startTime: number;
  setCwd: (next: string) => void;
  setEnv: (key: string, val: string) => void;
  clearHistory: () => void;
  clearScreen: () => void;
  closeWindow: () => void;
  openOverlay: (overlay: ShellOverlayKind) => void;
  printFastfetch: () => void;
}

export type CommandHandler = (
  args: string[],
  ctx: ShellCommandContext,
) => Promise<CommandResult> | CommandResult;

export interface CommandSpec {
  name: string;
  category: 'Core' | 'Files' | 'Desktop' | 'Portfolio' | 'Fun';
  summary: string;
  usage: string;
  handler: CommandHandler;
}

export const FISH_ABBREVIATIONS: Record<string, string> = {
  gs: 'git status',
  gd: 'git diff',
  gl: 'git log',
  l: 'eza --icons --group-directories-first -1',
  ll: 'eza --icons --group-directories-first -l',
  la: 'eza --icons --group-directories-first -a',
  lla: 'eza --icons --group-directories-first -la',
};

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  italic: '\x1b[3m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  gray: '\x1b[90m',
  brightGreen: '\x1b[92m',
  brightYellow: '\x1b[93m',
  brightCyan: '\x1b[96m',
};

const c = (isTty: boolean, code: string, text: string) =>
  isTty ? `${code}${text}${ANSI.reset}` : text;

const ok = (stdout = '', stderr = ''): CommandResult => ({ stdout, stderr, exitCode: 0 });
const fail = (stderr: string, exitCode = 1, stdout = ''): CommandResult => ({
  stdout,
  stderr,
  exitCode,
});

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}K`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
}

function getFileIcon(entry: VfsEntry): string {
  if (entry.isDirectory) return '\uf07b';
  const n = entry.name.toLowerCase();
  if (n.endsWith('.lua')) return '\ue620';
  if (n.endsWith('.json') || n.endsWith('.toml')) return '\ue60b';
  if (n.endsWith('.md')) return '\uf48a';
  if (n.endsWith('.fish')) return '\uf489';
  if (n.endsWith('.conf') || n.endsWith('.txt')) return '\uf15c';
  if (n.endsWith('.webp') || n.endsWith('.png') || n.endsWith('.mp4')) return '\uf03e';
  if (n.endsWith('.ts') || n.endsWith('.tsx')) return '\ue628';
  return '\uf15b';
}

function formatFastfetchUptime(startTime: number): string {
  const elapsedMin = Math.max(0, Math.floor((Date.now() - startTime) / 60000));
  const totalMin = 44 + elapsedMin;
  if (totalMin < 60) return `${totalMin} minutes`;
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return `${hrs}h ${mins}m`;
}

export function buildFastfetchBoxLines(
  startTime: number,
  colorize = true,
  compact = false,
): string[] {
  const innerWidth = compact ? 32 : 34;
  const rows: Array<{ icon: string; label: string; value: string; accent: boolean }> = [
    { icon: '\uf303', label: 'kernel', value: '7.3.5-2-cachyos', accent: true },
    { icon: '\uf017', label: 'uptime', value: formatFastfetchUptime(startTime), accent: false },
    { icon: '\uf489', label: 'shell', value: 'fish', accent: true },
    { icon: '\uefc5', label: 'mem', value: '7.67 GiB / 15.32 GiB', accent: false },
    { icon: '\uf487', label: 'pkgs', value: '1408', accent: false },
    { icon: '\uf007', label: 'user', value: 'himanshu', accent: true },
    { icon: '\uf109', label: 'hname', value: 'OMEN', accent: false },
    { icon: '\uf303', label: 'distro', value: 'CachyOS', accent: true },
  ];

  const borderCol = colorize ? ANSI.white : '';
  const reset = colorize ? ANSI.reset : '';
  const labelCol = colorize ? ANSI.gray : '';
  const top = `${borderCol}╭${'─'.repeat(innerWidth)}╮${reset}`;
  const bottom = `${borderCol}╰${'─'.repeat(innerWidth)}╯${reset}`;

  const body = rows.map((row) => {
    const leftText = `${row.icon} ${row.label}`;
    const pad = Math.max(1, innerWidth - 2 - leftText.length - row.value.length);
    const valCol = colorize ? (row.accent ? ANSI.cyan : ANSI.white) : '';
    return `${borderCol}│${reset} ${labelCol}${leftText}${reset}${' '.repeat(pad)}${valCol}${row.value}${reset} ${borderCol}│${reset}`;
  });

  return [top, ...body, bottom];
}

function readInputLines(args: string[], ctx: ShellCommandContext): { lines: string[]; error?: string } {
  const files = args.filter((a) => a !== '-');
  if (files.length === 0) {
    if (!ctx.stdin) return { lines: [] };
    const normalized = ctx.stdin.endsWith('\n') ? ctx.stdin.slice(0, -1) : ctx.stdin;
    return { lines: normalized === '' ? [] : normalized.split('\n') };
  }
  const combined: string[] = [];
  for (const file of files) {
    const target = normalizePath(file, ctx.cwd);
    if (!vfsExists(target)) {
      return { lines: [], error: `No such file or directory: ${file}` };
    }
    if (vfsIsDir(target)) {
      return { lines: [], error: `${file}: Is a directory` };
    }
    const content = vfsReadText(target);
    const parts = (content.endsWith('\n') ? content.slice(0, -1) : content).split('\n');
    combined.push(...parts);
  }
  return { lines: combined };
}

const PROTECTED_ROOT_PATHS = new Set([
  '/',
  '/*',
  '/etc',
  '/home',
  '/home/himanshu',
  '/usr',
  '/var',
  '/bin',
  '/boot',
]);

function isDestructiveRootDelete(rawArgs: string[], resolvedCwd: string): boolean {
  const targets = rawArgs.filter((a) => !a.startsWith('-'));
  const hasRecursive = rawArgs.some(
    (a) => a === '-r' || a === '-R' || a === '--recursive' || (a.startsWith('-') && !a.startsWith('--') && (a.includes('r') || a.includes('R'))),
  );
  if (!hasRecursive) return false;
  for (const t of targets) {
    if (t === '/' || t === '/*' || t === '//') return true;
    const norm = normalizePath(t, resolvedCwd);
    if (PROTECTED_ROOT_PATHS.has(norm)) return true;
  }
  return false;
}

function triggerArchMemeAbort(rawCmd: string): CommandResult {
  useDesktopStore.getState().pushToast({
    title: 'Arch Meme Defense Activated',
    message: 'Nice try! Deleting / on CachyOS aborted — VFS protected.',
    icon: 'shield',
    severity: 'warning',
    durationMs: 6500,
  });
  return {
    stdout: [
      c(true, ANSI.gray, `[sudo] password for himanshu: ••••••••`),
      c(true, ANSI.red, `rm: danger! executing "${rawCmd}" on CachyOS root`),
      c(true, ANSI.yellow, `rm: wiping / in 3... 2... 1...`),
      c(true, ANSI.brightCyan, `ABORTED: nice try, btw I use Arch. Virtual filesystem remains intact.`),
    ].join('\n') + '\n',
    stderr: '',
    exitCode: 1,
  };
}

function resolveZoxideTarget(query: string, cwd: string, env: Record<string, string>): string | null {
  const home = env.HOME || '/home/himanshu';
  if (!query || query === '~') return home;
  if (query === '-') return env.OLDPWD || home;

  const direct = normalizePath(query, cwd);
  if (vfsExists(direct) && vfsIsDir(direct)) {
    return direct;
  }

  const q = query.toLowerCase();
  const shortcuts: Array<[string, string]> = [
    ['proj', '/home/himanshu/Projects'],
    ['conf', '/home/himanshu/.config'],
    ['writ', '/home/himanshu/Writing'],
    ['wall', '/home/himanshu/Wallpapers'],
    ['hypr', '/home/himanshu/.config/hypr'],
    ['fish', '/home/himanshu/.config/fish'],
    ['kitty', '/home/himanshu/.config/kitty'],
    ['cael', '/home/himanshu/.config/caelestia'],
    ['relay', '/home/himanshu/Projects/Relay-X'],
    ['paste', '/home/himanshu/Projects/Paste'],
    ['port', '/home/himanshu/Projects/himanshugunwant.com'],
    ['link', '/home/himanshu/Projects/Links'],
    ['doc', '/home/himanshu/Documents'],
    ['down', '/home/himanshu/Downloads'],
    ['pic', '/home/himanshu/Pictures'],
    ['shot', '/home/himanshu/Pictures/Screenshots'],
  ];

  for (const [prefix, path] of shortcuts) {
    if (q.startsWith(prefix) || prefix.startsWith(q)) {
      if (vfsExists(path) && vfsIsDir(path)) return path;
    }
  }

  const allDirs = vfsFind(home, 4).filter((e) => e.isDirectory);
  let best: { path: string; score: number } | null = null;
  for (const d of allDirs) {
    const base = baseName(d.path).toLowerCase();
    const full = d.path.toLowerCase();
    let score = 0;
    if (base === q) score = 100;
    else if (base.startsWith(q)) score = 80;
    else if (base.includes(q)) score = 60;
    else if (full.includes(q)) score = 40;
    if (score > 0 && (!best || score > best.score)) {
      best = { path: d.path, score };
    }
  }
  return best?.path ?? null;
}

const VALID_VARIANTS: M3Variant[] = [
  'tonalspot',
  'vibrant',
  'expressive',
  'fidelity',
  'content',
  'fruitsalad',
  'rainbow',
  'neutral',
  'monochrome',
];

const SPECIAL_WS_MAP: Record<string, SpecialWorkspaceName> = {
  special: 'special',
  sysmon: 'sysmon',
  music: 'music',
  communication: 'communication',
  todo: 'todo',
};

const COMMAND_LIST: CommandSpec[] = [
  {
    name: 'pwd',
    category: 'Core',
    summary: 'Print current working directory',
    usage: 'pwd',
    handler: (_args, ctx) => ok(ctx.cwd + '\n'),
  },
  {
    name: 'cd',
    category: 'Core',
    summary: 'Change current directory',
    usage: 'cd [dir | - | ~]',
    handler: (args, ctx) => {
      const targetArg = args[0] ?? '~';
      const target =
        targetArg === '-'
          ? ctx.env.OLDPWD || ctx.env.HOME || '/home/himanshu'
          : normalizePath(targetArg, ctx.cwd);
      if (!vfsExists(target)) {
        return fail(`cd: no such file or directory: ${targetArg}\n`);
      }
      if (!vfsIsDir(target)) {
        return fail(`cd: not a directory: ${targetArg}\n`);
      }
      ctx.setEnv('OLDPWD', ctx.cwd);
      ctx.setCwd(target);
      return ok('');
    },
  },
  {
    name: 'z',
    category: 'Core',
    summary: 'Zoxide-style smart directory jump',
    usage: 'z [query]',
    handler: (args, ctx) => {
      const query = args.join(' ').trim();
      const target = resolveZoxideTarget(query, ctx.cwd, ctx.env);
      if (!target) {
        return fail(`zoxide: no match found for "${query}"\n`);
      }
      ctx.setEnv('OLDPWD', ctx.cwd);
      ctx.setCwd(target);
      return ok('');
    },
  },
  {
    name: 'ls',
    category: 'Files',
    summary: 'List directory contents (aliases eza defaults)',
    usage: 'ls [-1] [-l] [-a] [--icons] [path...]',
    handler: (args, ctx) => {
      const flags = new Set<string>();
      const paths: string[] = [];
      let onePerLine = true;
      let longFormat = false;
      let showAll = false;
      let showIcons = true;
      let groupDirs = true;

      for (const a of args) {
        if (a === '--icons') {
          showIcons = true;
        } else if (a === '--no-icons') {
          showIcons = false;
        } else if (a === '--group-directories-first') {
          groupDirs = true;
        } else if (a.startsWith('-') && a.length > 1) {
          for (const ch of a.slice(1)) flags.add(ch);
        } else {
          paths.push(a);
        }
      }

      if (flags.has('l')) {
        longFormat = true;
        onePerLine = true;
      }
      if (flags.has('1')) onePerLine = true;
      if (flags.has('a') || flags.has('A')) showAll = true;

      const targets = paths.length > 0 ? paths : [ctx.cwd];
      const outChunks: string[] = [];

      for (let ti = 0; ti < targets.length; ti++) {
        const rawTarget = targets[ti];
        const norm = normalizePath(rawTarget, ctx.cwd);
        if (!vfsExists(norm)) {
          return fail(`eza: ${rawTarget}: No such file or directory\n`, 2);
        }

        if (!vfsIsDir(norm)) {
          const name = baseName(norm);
          const entry: VfsEntry = {
            name,
            path: norm,
            isDirectory: false,
            size: vfsReadText(norm).length,
            mtimeMs: Date.now(),
          };
          const icon = showIcons ? `${getFileIcon(entry)} ` : '';
          if (longFormat) {
            outChunks.push(`.rw-r--r-- ${formatBytes(entry.size).padStart(6)} himanshu ${icon}${name}`);
          } else {
            outChunks.push(`${icon}${name}`);
          }
          continue;
        }

        let entries = vfsListDir(norm);
        if (!showAll) {
          entries = entries.filter((e) => !e.name.startsWith('.'));
        }
        if (!groupDirs) {
          entries = [...entries].sort((a, b) => a.name.localeCompare(b.name));
        }

        if (targets.length > 1) {
          outChunks.push(c(ctx.isTty, ANSI.bold + ANSI.cyan, `${rawTarget}:`));
        }

        if (longFormat) {
          for (const e of entries) {
            const perm = e.isDirectory ? 'drwxr-xr-x' : '.rw-r--r--';
            const sizeStr = e.isDirectory ? '-' : formatBytes(e.size);
            const icon = showIcons ? `${getFileIcon(e)} ` : '';
            const nameText = e.isDirectory
              ? c(ctx.isTty, ANSI.bold + ANSI.cyan, `${icon}${e.name}`)
              : c(ctx.isTty, ANSI.white, `${icon}${e.name}`);
            outChunks.push(
              `${c(ctx.isTty, ANSI.gray, perm)} ${c(ctx.isTty, ANSI.green, sizeStr.padStart(6))} ${c(ctx.isTty, ANSI.yellow, 'himanshu')} ${nameText}`,
            );
          }
        } else if (onePerLine) {
          for (const e of entries) {
            const icon = showIcons ? `${getFileIcon(e)} ` : '';
            const label = e.isDirectory
              ? c(ctx.isTty, ANSI.bold + ANSI.cyan, `${icon}${e.name}/`)
              : c(ctx.isTty, ANSI.white, `${icon}${e.name}`);
            outChunks.push(label);
          }
        } else {
          const line = entries
            .map((e) => {
              const icon = showIcons ? `${getFileIcon(e)} ` : '';
              return e.isDirectory
                ? c(ctx.isTty, ANSI.bold + ANSI.cyan, `${icon}${e.name}`)
                : `${icon}${e.name}`;
            })
            .join('  ');
          if (line) outChunks.push(line);
        }
      }

      return ok(outChunks.length > 0 ? outChunks.join('\n') + '\n' : '');
    },
  },
  {
    name: 'eza',
    category: 'Files',
    summary: 'Modern replacement for ls with Nerd Font icons',
    usage: 'eza [-1] [-l] [-a] [--icons] [--group-directories-first] [path...]',
    handler: (args, ctx) => COMMAND_MAP.ls.handler(args, ctx),
  },
  {
    name: 'tree',
    category: 'Files',
    summary: 'Display directory hierarchy as a tree',
    usage: 'tree [-L depth] [-a] [-d] [dir]',
    handler: (args, ctx) => {
      let maxDepth = 4;
      let showAll = false;
      let dirsOnly = false;
      let rootArg = '.';

      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-a') showAll = true;
        else if (a === '-d') dirsOnly = true;
        else if (a === '-L' && args[i + 1]) {
          maxDepth = Math.max(1, Number.parseInt(args[++i], 10) || 3);
        } else if (!a.startsWith('-')) {
          rootArg = a;
        }
      }

      const start = normalizePath(rootArg, ctx.cwd);
      if (!vfsExists(start)) return fail(`tree: '${rootArg}': No such file or directory\n`);
      if (!vfsIsDir(start)) return ok(`${rootArg}\n`);

      const lines: string[] = [c(ctx.isTty, ANSI.bold + ANSI.cyan, rootArg)];
      let dirCount = 0;
      let fileCount = 0;

      const walk = (dir: string, prefix: string, depth: number) => {
        if (depth > maxDepth) return;
        let items = vfsListDir(dir);
        if (!showAll) items = items.filter((e) => !e.name.startsWith('.'));
        if (dirsOnly) items = items.filter((e) => e.isDirectory);

        items.forEach((entry, idx) => {
          const isLast = idx === items.length - 1;
          const branch = isLast ? '└── ' : '├── ';
          const label = entry.isDirectory
            ? c(ctx.isTty, ANSI.bold + ANSI.cyan, entry.name)
            : entry.name;
          lines.push(`${c(ctx.isTty, ANSI.gray, prefix + branch)}${label}`);
          if (entry.isDirectory) {
            dirCount++;
            walk(entry.path, prefix + (isLast ? '    ' : '│   '), depth + 1);
          } else {
            fileCount++;
          }
        });
      };

      walk(start, '', 1);
      lines.push('');
      lines.push(`${dirCount} directories, ${fileCount} files`);
      return ok(lines.join('\n') + '\n');
    },
  },
  {
    name: 'cat',
    category: 'Files',
    summary: 'Concatenate and print file contents or stdin',
    usage: 'cat [-n] [file...]',
    handler: (args, ctx) => {
      let numbered = false;
      const files: string[] = [];
      for (const a of args) {
        if (a === '-n') numbered = true;
        else files.push(a);
      }

      if (files.length === 0) {
        if (!ctx.stdin) return ok('');
        if (!numbered) return ok(ctx.stdin.endsWith('\n') ? ctx.stdin : ctx.stdin + '\n');
        const lines = (ctx.stdin.endsWith('\n') ? ctx.stdin.slice(0, -1) : ctx.stdin).split('\n');
        return ok(lines.map((l, i) => `${String(i + 1).padStart(5)}  ${l}`).join('\n') + '\n');
      }

      const outputs: string[] = [];
      for (const file of files) {
        if (file === '-') {
          outputs.push(ctx.stdin);
          continue;
        }
        const target = normalizePath(file, ctx.cwd);
        if (!vfsExists(target)) {
          return fail(`cat: ${file}: No such file or directory\n`);
        }
        if (vfsIsDir(target)) {
          return fail(`cat: ${file}: Is a directory\n`);
        }
        outputs.push(vfsReadText(target));
      }

      const joined = outputs.join('');
      if (!numbered) {
        return ok(joined && !joined.endsWith('\n') ? joined + '\n' : joined);
      }
      const lines = (joined.endsWith('\n') ? joined.slice(0, -1) : joined).split('\n');
      return ok(lines.map((l, i) => `${String(i + 1).padStart(5)}  ${l}`).join('\n') + '\n');
    },
  },
  {
    name: 'head',
    category: 'Files',
    summary: 'Output the first lines of files or stdin',
    usage: 'head [-n count] [file...]',
    handler: (args, ctx) => {
      let count = 10;
      const files: string[] = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-n' && args[i + 1]) {
          count = Math.max(0, Number.parseInt(args[++i], 10) || 10);
        } else if (/^-\d+$/.test(a)) {
          count = Math.max(0, Number.parseInt(a.slice(1), 10) || 10);
        } else {
          files.push(a);
        }
      }
      const res = readInputLines(files, ctx);
      if (res.error) return fail(`head: ${res.error}\n`);
      const sliced = res.lines.slice(0, count);
      return ok(sliced.length ? sliced.join('\n') + '\n' : '');
    },
  },
  {
    name: 'tail',
    category: 'Files',
    summary: 'Output the last lines of files or stdin',
    usage: 'tail [-n count] [file...]',
    handler: (args, ctx) => {
      let count = 10;
      const files: string[] = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-n' && args[i + 1]) {
          count = Math.max(0, Number.parseInt(args[++i], 10) || 10);
        } else if (/^-\d+$/.test(a)) {
          count = Math.max(0, Number.parseInt(a.slice(1), 10) || 10);
        } else {
          files.push(a);
        }
      }
      const res = readInputLines(files, ctx);
      if (res.error) return fail(`tail: ${res.error}\n`);
      const sliced = count === 0 ? [] : res.lines.slice(-count);
      return ok(sliced.length ? sliced.join('\n') + '\n' : '');
    },
  },
  {
    name: 'grep',
    category: 'Files',
    summary: 'Search for patterns in files or stdin',
    usage: 'grep [-i] [-n] [-v] [-r] <pattern> [path...]',
    handler: (args, ctx) => {
      let ignoreCase = false;
      let lineNumbers = false;
      let invert = false;
      let recursive = false;
      const rest: string[] = [];

      for (const a of args) {
        if (a.startsWith('-') && a.length > 1) {
          for (const ch of a.slice(1)) {
            if (ch === 'i') ignoreCase = true;
            else if (ch === 'n') lineNumbers = true;
            else if (ch === 'v') invert = true;
            else if (ch === 'r' || ch === 'R') recursive = true;
          }
        } else {
          rest.push(a);
        }
      }

      if (rest.length === 0) {
        return fail('Usage: grep [-i] [-n] [-v] [-r] <pattern> [path...]\n', 2);
      }

      const [pattern, ...paths] = rest;
      let regex: RegExp;
      try {
        regex = new RegExp(pattern, ignoreCase ? 'i' : '');
      } catch {
        const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        regex = new RegExp(escaped, ignoreCase ? 'i' : '');
      }

      const highlightLine = (line: string) => {
        if (!ctx.isTty || invert) return line;
        const gRegex = new RegExp(regex.source, ignoreCase ? 'gi' : 'g');
        return line.replace(gRegex, (m) => `${ANSI.bold}${ANSI.red}${m}${ANSI.reset}`);
      };

      const matches: string[] = [];

      if (paths.length === 0) {
        const lines = (ctx.stdin.endsWith('\n') ? ctx.stdin.slice(0, -1) : ctx.stdin).split('\n');
        if (ctx.stdin === '') return fail('', 1);
        lines.forEach((line, idx) => {
          const hit = regex.test(line);
          if (invert ? !hit : hit) {
            const prefix = lineNumbers ? c(ctx.isTty, ANSI.green, `${idx + 1}:`) : '';
            matches.push(`${prefix}${highlightLine(line)}`);
          }
        });
        return matches.length > 0 ? ok(matches.join('\n') + '\n') : fail('', 1);
      }

      const fileTargets: Array<{ label: string; path: string }> = [];
      for (const p of paths) {
        const norm = normalizePath(p, ctx.cwd);
        if (!vfsExists(norm)) {
          return fail(`grep: ${p}: No such file or directory\n`, 2);
        }
        if (vfsIsDir(norm)) {
          if (!recursive) {
            return fail(`grep: ${p}: Is a directory\n`, 2);
          }
          const entries = vfsFind(norm, 6).filter((e) => !e.isDirectory);
          for (const e of entries) {
            fileTargets.push({ label: e.path.replace(`${norm}/`, `${p.replace(/\/$/, '')}/`), path: e.path });
          }
        } else {
          fileTargets.push({ label: p, path: norm });
        }
      }

      const showFilename = fileTargets.length > 1 || recursive;
      for (const ft of fileTargets) {
        const text = vfsReadText(ft.path);
        const lines = (text.endsWith('\n') ? text.slice(0, -1) : text).split('\n');
        lines.forEach((line, idx) => {
          const hit = regex.test(line);
          if (invert ? !hit : hit) {
            const filePrefix = showFilename ? c(ctx.isTty, ANSI.magenta, `${ft.label}:`) : '';
            const numPrefix = lineNumbers ? c(ctx.isTty, ANSI.green, `${idx + 1}:`) : '';
            matches.push(`${filePrefix}${numPrefix}${highlightLine(line)}`);
          }
        });
      }

      return matches.length > 0 ? ok(matches.join('\n') + '\n') : fail('', 1);
    },
  },
  {
    name: 'wc',
    category: 'Files',
    summary: 'Count lines, words, and bytes',
    usage: 'wc [-l] [-w] [-c] [file...]',
    handler: (args, ctx) => {
      let onlyL = false;
      let onlyW = false;
      let onlyC = false;
      const files: string[] = [];

      for (const a of args) {
        if (a.startsWith('-') && a.length > 1) {
          for (const ch of a.slice(1)) {
            if (ch === 'l') onlyL = true;
            if (ch === 'w') onlyW = true;
            if (ch === 'c') onlyC = true;
          }
        } else {
          files.push(a);
        }
      }
      const showAll = !onlyL && !onlyW && !onlyC;

      const measure = (text: string) => {
        const lines = text ? (text.match(/\n/g)?.length ?? 0) : 0;
        const words = text.trim() ? text.trim().split(/\s+/).length : 0;
        const bytes = new TextEncoder().encode(text).length;
        return { lines, words, bytes };
      };

      const formatRow = (m: { lines: number; words: number; bytes: number }, label = '') => {
        const cols: string[] = [];
        if (showAll || onlyL) cols.push(String(m.lines).padStart(5));
        if (showAll || onlyW) cols.push(String(m.words).padStart(6));
        if (showAll || onlyC) cols.push(String(m.bytes).padStart(6));
        return `${cols.join(' ')}${label ? ` ${label}` : ''}`;
      };

      if (files.length === 0) {
        return ok(formatRow(measure(ctx.stdin)) + '\n');
      }

      const rows: string[] = [];
      let totL = 0;
      let totW = 0;
      let totC = 0;
      for (const f of files) {
        const target = normalizePath(f, ctx.cwd);
        if (!vfsExists(target)) return fail(`wc: ${f}: No such file or directory\n`);
        if (vfsIsDir(target)) return fail(`wc: ${f}: Is a directory\n`);
        const m = measure(vfsReadText(target));
        totL += m.lines;
        totW += m.words;
        totC += m.bytes;
        rows.push(formatRow(m, f));
      }
      if (files.length > 1) {
        rows.push(formatRow({ lines: totL, words: totW, bytes: totC }, 'total'));
      }
      return ok(rows.join('\n') + '\n');
    },
  },
  {
    name: 'sort',
    category: 'Files',
    summary: 'Sort lines of text',
    usage: 'sort [-r] [-n] [-u] [file...]',
    handler: (args, ctx) => {
      let reverse = false;
      let numeric = false;
      let unique = false;
      const files: string[] = [];

      for (const a of args) {
        if (a.startsWith('-') && a.length > 1) {
          for (const ch of a.slice(1)) {
            if (ch === 'r') reverse = true;
            if (ch === 'n') numeric = true;
            if (ch === 'u') unique = true;
          }
        } else {
          files.push(a);
        }
      }

      const res = readInputLines(files, ctx);
      if (res.error) return fail(`sort: ${res.error}\n`);
      let lines = [...res.lines];
      if (unique) {
        lines = Array.from(new Set(lines));
      }
      lines.sort((a, b) => {
        const cmp = numeric
          ? (Number.parseFloat(a) || 0) - (Number.parseFloat(b) || 0)
          : a.localeCompare(b);
        return reverse ? -cmp : cmp;
      });
      return ok(lines.length ? lines.join('\n') + '\n' : '');
    },
  },
  {
    name: 'uniq',
    category: 'Files',
    summary: 'Filter adjacent matching lines',
    usage: 'uniq [-c] [-d] [-u] [file...]',
    handler: (args, ctx) => {
      let count = false;
      let onlyDup = false;
      let onlyUniq = false;
      const files: string[] = [];

      for (const a of args) {
        if (a.startsWith('-') && a.length > 1) {
          for (const ch of a.slice(1)) {
            if (ch === 'c') count = true;
            if (ch === 'd') onlyDup = true;
            if (ch === 'u') onlyUniq = true;
          }
        } else {
          files.push(a);
        }
      }

      const res = readInputLines(files, ctx);
      if (res.error) return fail(`uniq: ${res.error}\n`);

      const runs: Array<{ line: string; n: number }> = [];
      for (const line of res.lines) {
        const prev = runs[runs.length - 1];
        if (prev && prev.line === line) {
          prev.n++;
        } else {
          runs.push({ line, n: 1 });
        }
      }

      const filtered = runs.filter((r) => {
        if (onlyDup) return r.n > 1;
        if (onlyUniq) return r.n === 1;
        return true;
      });

      const out = filtered.map((r) => (count ? `${String(r.n).padStart(7)} ${r.line}` : r.line));
      return ok(out.length ? out.join('\n') + '\n' : '');
    },
  },
  {
    name: 'echo',
    category: 'Core',
    summary: 'Print arguments to standard output',
    usage: 'echo [-n] [-e] [text...]',
    handler: (args) => {
      let noNewline = false;
      let interp = false;
      let idx = 0;
      while (idx < args.length && /^-[ne]+$/.test(args[idx])) {
        if (args[idx].includes('n')) noNewline = true;
        if (args[idx].includes('e')) interp = true;
        idx++;
      }
      let body = args.slice(idx).join(' ');
      if (interp) {
        body = body
          .replace(/\\n/g, '\n')
          .replace(/\\t/g, '\t')
          .replace(/\\r/g, '\r')
          .replace(/\\\\/g, '\\');
      }
      return ok(noNewline ? body : body + '\n');
    },
  },
  {
    name: 'printf',
    category: 'Core',
    summary: 'Format and print data',
    usage: 'printf <format> [args...]',
    handler: (args) => {
      if (args.length === 0) return fail('printf: missing format operand\n', 2);
      const [fmt, ...vals] = args;
      let vi = 0;
      let out = fmt
        .replace(/\\n/g, '\n')
        .replace(/\\t/g, '\t')
        .replace(/\\r/g, '\r')
        .replace(/%%/g, '\x00PCT\x00');
      out = out.replace(/%([sd])/g, (_m, spec) => {
        const val = vals[vi++] ?? '';
        if (spec === 'd') return String(Number.parseInt(val, 10) || 0);
        return val;
      });
      out = out.replace(/\x00PCT\x00/g, '%');
      return ok(out);
    },
  },
  {
    name: 'mkdir',
    category: 'Files',
    summary: 'Create directories',
    usage: 'mkdir [-p] <dir...>',
    handler: (args, ctx) => {
      const dirs = args.filter((a) => a !== '-p');
      const allowExisting = args.includes('-p');
      if (dirs.length === 0) return fail('mkdir: missing operand\n');
      for (const d of dirs) {
        const target = normalizePath(d, ctx.cwd);
        if (vfsExists(target)) {
          if (!allowExisting || !vfsIsDir(target)) {
            return fail(`mkdir: cannot create directory '${d}': File exists\n`);
          }
          continue;
        }
        const parent = parentDir(target);
        if (!allowExisting && !vfsExists(parent)) {
          return fail(`mkdir: cannot create directory '${d}': No such file or directory\n`);
        }
        vfsMkdir(target);
      }
      return ok('');
    },
  },
  {
    name: 'touch',
    category: 'Files',
    summary: 'Create empty files or update timestamps',
    usage: 'touch <file...>',
    handler: (args, ctx) => {
      if (args.length === 0) return fail('touch: missing file operand\n');
      for (const f of args) {
        const target = normalizePath(f, ctx.cwd);
        if (!vfsExists(target)) {
          vfsWriteText(target, '');
        }
      }
      return ok('');
    },
  },
  {
    name: 'cp',
    category: 'Files',
    summary: 'Copy files or directories',
    usage: 'cp [-r] <src> <dst>',
    handler: (args, ctx) => {
      const recursive = args.some((a) => a === '-r' || a === '-R' || a === '-rf');
      const paths = args.filter((a) => !a.startsWith('-'));
      if (paths.length < 2) return fail('cp: missing destination file operand\n');
      const src = normalizePath(paths[0], ctx.cwd);
      let dst = normalizePath(paths[1], ctx.cwd);
      if (!vfsExists(src)) return fail(`cp: cannot stat '${paths[0]}': No such file or directory\n`);
      if (vfsIsDir(src) && !recursive) {
        return fail(`cp: -r not specified; omitting directory '${paths[0]}'\n`);
      }
      if (vfsExists(dst) && vfsIsDir(dst)) {
        dst = `${dst === '/' ? '' : dst}/${baseName(src)}`;
      }
      vfsCopy(src, dst);
      return ok('');
    },
  },
  {
    name: 'mv',
    category: 'Files',
    summary: 'Move or rename files and directories',
    usage: 'mv <src> <dst>',
    handler: (args, ctx) => {
      const paths = args.filter((a) => !a.startsWith('-'));
      if (paths.length < 2) return fail('mv: missing destination file operand\n');
      const src = normalizePath(paths[0], ctx.cwd);
      let dst = normalizePath(paths[1], ctx.cwd);
      if (!vfsExists(src)) return fail(`mv: cannot stat '${paths[0]}': No such file or directory\n`);
      if (vfsExists(dst) && vfsIsDir(dst)) {
        dst = `${dst === '/' ? '' : dst}/${baseName(src)}`;
      }
      vfsMove(src, dst);
      return ok('');
    },
  },
  {
    name: 'rm',
    category: 'Files',
    summary: 'Remove files or directories',
    usage: 'rm [-r] [-f] <path...>',
    handler: (args, ctx) => {
      if (isDestructiveRootDelete(args, ctx.cwd)) {
        return triggerArchMemeAbort(`rm ${args.join(' ')}`);
      }
      let recursive = false;
      let force = false;
      const targets: string[] = [];
      for (const a of args) {
        if (a.startsWith('-') && a.length > 1) {
          if (a.includes('r') || a.includes('R')) recursive = true;
          if (a.includes('f')) force = true;
        } else {
          targets.push(a);
        }
      }
      if (targets.length === 0) return fail('rm: missing operand\n');

      const validatedTargets: string[] = [];
      for (const t of targets) {
        const norm = normalizePath(t, ctx.cwd);
        if (!vfsExists(norm)) {
          if (!force) return fail(`rm: cannot remove '${t}': No such file or directory\n`);
          continue;
        }
        if (vfsIsDir(norm) && !recursive) {
          return fail(`rm: cannot remove '${t}': Is a directory\n`);
        }
        if (PROTECTED_ROOT_PATHS.has(norm)) {
          return triggerArchMemeAbort(`rm ${args.join(' ')}`);
        }
        validatedTargets.push(norm);
      }

      for (const norm of validatedTargets) {
        vfsRemove(norm, recursive);
      }
      return ok('');
    },
  },
  {
    name: 'sudo',
    category: 'Core',
    summary: 'Execute a command as superuser',
    usage: 'sudo <command...>',
    handler: async (args, ctx) => {
      if (args.length === 0) return fail('usage: sudo <command>\n', 1);
      if (args[0] === 'rm' && isDestructiveRootDelete(args.slice(1), ctx.cwd)) {
        return triggerArchMemeAbort(`sudo ${args.join(' ')}`);
      }
      const cmd = COMMAND_MAP[args[0]];
      if (!cmd) return fail(`sudo: ${args[0]}: command not found\n`, 1);
      return cmd.handler(args.slice(1), ctx);
    },
  },
  {
    name: 'find',
    category: 'Files',
    summary: 'Search for files in a directory hierarchy',
    usage: 'find [path] [-name glob] [-type f|d] [-maxdepth N]',
    handler: (args, ctx) => {
      let startArg = '.';
      let nameGlob: string | null = null;
      let typeFilter: 'f' | 'd' | null = null;
      let maxDepth = 6;

      let i = 0;
      if (args[0] && !args[0].startsWith('-')) {
        startArg = args[0];
        i = 1;
      }
      while (i < args.length) {
        const a = args[i];
        if (a === '-name' && args[i + 1]) {
          nameGlob = args[++i];
        } else if (a === '-type' && args[i + 1]) {
          const tv = args[++i];
          if (tv === 'f' || tv === 'd') typeFilter = tv;
        } else if (a === '-maxdepth' && args[i + 1]) {
          maxDepth = Math.max(0, Number.parseInt(args[++i], 10) || 6);
        }
        i++;
      }

      const normStart = normalizePath(startArg, ctx.cwd);
      if (!vfsExists(normStart)) return fail(`find: '${startArg}': No such file or directory\n`);
      if (!vfsIsDir(normStart)) return ok(`${startArg}\n`);

      const results = vfsFind(normStart, maxDepth);
      const lines: string[] = [];

      const rootMatchesName = !nameGlob || matchGlob(nameGlob, baseName(normStart));
      const rootMatchesType = !typeFilter || typeFilter === 'd';
      if (rootMatchesName && rootMatchesType) {
        lines.push(startArg);
      }

      for (const entry of results) {
        if (typeFilter === 'f' && entry.isDirectory) continue;
        if (typeFilter === 'd' && !entry.isDirectory) continue;
        if (nameGlob && !matchGlob(nameGlob, entry.name)) continue;
        const rel = entry.path.startsWith(normStart + '/')
          ? `${startArg.replace(/\/$/, '')}/${entry.path.slice(normStart.length + 1)}`
          : entry.path;
        lines.push(rel);
      }
      return ok(lines.length ? lines.join('\n') + '\n' : '');
    },
  },
  {
    name: 'which',
    category: 'Core',
    summary: 'Locate a command',
    usage: 'which <cmd...>',
    handler: (args) => {
      if (args.length === 0) return fail('which: missing argument\n');
      const out: string[] = [];
      for (const a of args) {
        if (FISH_ABBREVIATIONS[a]) {
          out.push(`${a}: fish abbreviation for '${FISH_ABBREVIATIONS[a]}'`);
        } else if (COMMAND_MAP[a]) {
          out.push(`/usr/bin/${a}`);
        } else {
          return fail(`which: no ${a} in (/usr/local/bin:/usr/bin:/bin)\n`, 1);
        }
      }
      return ok(out.join('\n') + '\n');
    },
  },
  {
    name: 'whoami',
    category: 'Core',
    summary: 'Print current username',
    usage: 'whoami',
    handler: (_args, ctx) => ok((ctx.env.USER || 'himanshu') + '\n'),
  },
  {
    name: 'hostname',
    category: 'Core',
    summary: 'Print system hostname',
    usage: 'hostname',
    handler: (_args, ctx) => ok((ctx.env.HOSTNAME || 'OMEN') + '\n'),
  },
  {
    name: 'uname',
    category: 'Core',
    summary: 'Print kernel and OS information',
    usage: 'uname [-a | -r | -s | -n | -m]',
    handler: (args) => {
      const f = args[0] ?? '-s';
      if (f === '-a') return ok('Linux OMEN 7.3.5-2-cachyos #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux\n');
      if (f === '-r') return ok('7.3.5-2-cachyos\n');
      if (f === '-n') return ok('OMEN\n');
      if (f === '-m') return ok('x86_64\n');
      return ok('Linux\n');
    },
  },
  {
    name: 'date',
    category: 'Core',
    summary: 'Print current date and time',
    usage: 'date',
    handler: () => ok(new Date().toString() + '\n'),
  },
  {
    name: 'uptime',
    category: 'Core',
    summary: 'Tell how long the system has been running',
    usage: 'uptime',
    handler: (_args, ctx) => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      return ok(
        ` ${hh}:${mm}:${ss} up ${formatFastfetchUptime(ctx.startTime)},  1 user,  load average: 0.42, 0.38, 0.31\n`,
      );
    },
  },
  {
    name: 'env',
    category: 'Core',
    summary: 'Print environment variables',
    usage: 'env',
    handler: (_args, ctx) => {
      const lines = Object.entries(ctx.env)
        .filter(([k]) => k !== '?')
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}=${v}`);
      return ok(lines.join('\n') + '\n');
    },
  },
  {
    name: 'export',
    category: 'Core',
    summary: 'Set environment variables',
    usage: 'export KEY=VALUE',
    handler: (args, ctx) => {
      if (args.length === 0) return COMMAND_MAP.env.handler([], ctx);
      for (const a of args) {
        const eq = a.indexOf('=');
        if (eq > 0) {
          ctx.setEnv(a.slice(0, eq), a.slice(eq + 1));
        }
      }
      return ok('');
    },
  },
  {
    name: 'clear',
    category: 'Core',
    summary: 'Clear the terminal screen',
    usage: 'clear',
    handler: (_args, ctx) => {
      ctx.clearScreen();
      return ok('');
    },
  },
  {
    name: 'history',
    category: 'Core',
    summary: 'Display or clear command history',
    usage: 'history [-c]',
    handler: (args, ctx) => {
      if (args.includes('-c')) {
        ctx.clearHistory();
        return ok('');
      }
      const lines = ctx.history.map((cmd, idx) => `${String(idx + 1).padStart(4)}  ${cmd}`);
      return ok(lines.length ? lines.join('\n') + '\n' : '');
    },
  },
  {
    name: 'exit',
    category: 'Core',
    summary: 'Close the Kitty terminal window',
    usage: 'exit',
    handler: (_args, ctx) => {
      ctx.closeWindow();
      return ok('');
    },
  },
  {
    name: 'quit',
    category: 'Core',
    summary: 'Close the Kitty terminal window',
    usage: 'quit',
    handler: (_args, ctx) => {
      ctx.closeWindow();
      return ok('');
    },
  },
  {
    name: 'git',
    category: 'Core',
    summary: 'Inspect repository status & history',
    usage: 'git <status | diff | log | branch>',
    handler: (args, ctx) => {
      const sub = args[0] ?? 'status';
      const inRepo = ctx.cwd.startsWith('/home/himanshu/Projects/')
        ? baseName(ctx.cwd)
        : 'caelestia-dotfiles';
      if (sub === 'status') {
        return ok(
          [
            `On branch ${c(ctx.isTty, ANSI.brightGreen, 'main')}`,
            `Your branch is up to date with 'origin/main'.`,
            '',
            `nothing to commit, working tree clean (${inRepo})`,
          ].join('\n') + '\n',
        );
      }
      if (sub === 'branch') {
        return ok(`* ${c(ctx.isTty, ANSI.brightGreen, 'main')}\n`);
      }
      if (sub === 'log') {
        return ok(
          [
            `${c(ctx.isTty, ANSI.yellow, 'commit 9a4f2c1')} (${c(ctx.isTty, ANSI.cyan, 'HEAD -> main')})`,
            `Author: Himanshu Gunwant <hello@himanshugunwant.com>`,
            `Date:   Fri Nov 27 14:18:00 2026 +0530`,
            '',
            `    feat(${inRepo}): refine Caelestia tonalspot palette & Hyprland rules`,
            '',
            `${c(ctx.isTty, ANSI.yellow, 'commit 3e81b04')}`,
            `Author: Himanshu Gunwant <hello@himanshugunwant.com>`,
            `Date:   Wed Nov 18 12:52:07 2026 +0530`,
            '',
            `    chore: sync dotfiles & fish abbreviations`,
          ].join('\n') + '\n',
        );
      }
      if (sub === 'diff') {
        return ok(c(ctx.isTty, ANSI.gray, `Working tree clean in ${inRepo} (no unstaged changes).\n`));
      }
      return fail(`git: '${sub}' is not a supported subcommand in this session. Try status, diff, log, or branch.\n`);
    },
  },
  {
    name: 'hyprctl',
    category: 'Desktop',
    summary: 'Inspect and control live Hyprland WM state',
    usage: 'hyprctl <monitors|clients|workspaces|activewindow|dispatch ...|keyword ...>',
    handler: (args, ctx) => {
      const wm = useWmStore.getState();
      const sub = args[0];

      if (!sub || sub === 'monitors') {
        const [l, t, r, b] = wm.reserved;
        return ok(
          [
            c(ctx.isTty, ANSI.bold + ANSI.cyan, 'Monitor eDP-1 (ID 0):'),
            `  ${wm.viewport.width}x${wm.viewport.height}@144.00000 at 0x0`,
            `  active workspace: ${wm.activeWorkspace} (${wm.activeWorkspace})`,
            `  special workspace: ${wm.activeSpecial ?? 'none'}`,
            `  reserved: ${l} ${t} ${r} ${b}`,
            `  scale: 1.00`,
          ].join('\n') + '\n',
        );
      }

      if (sub === 'clients') {
        const wins = Object.values(wm.windows);
        if (wins.length === 0) return ok('No active windows.\n');
        const lines = wins.map((w) => {
          const rect = w.floating ? w.floatRect : w.tiledRect;
          return [
            c(ctx.isTty, ANSI.cyan, `Window ${w.id} -> ${w.title}:`),
            `  workspace: ${w.workspace} | class: ${w.wmClass} | pid: ${w.pid}`,
            `  at: ${rect.x},${rect.y} | size: ${rect.width},${rect.height} | floating: ${w.floating ? 1 : 0}`,
          ].join('\n');
        });
        return ok(lines.join('\n\n') + '\n');
      }

      if (sub === 'workspaces') {
        const counts = new Map<string | number, number>();
        for (const w of Object.values(wm.windows)) {
          counts.set(w.workspace, (counts.get(w.workspace) ?? 0) + 1);
        }
        const ids = new Set<string | number>([1, 2, 3, 4, 5, ...counts.keys()]);
        const lines = Array.from(ids).map((id) => {
          const activeMark = id === wm.activeWorkspace || id === wm.activeSpecial ? ' *' : '';
          return `workspace ID ${id}${activeMark}: windows=${counts.get(id) ?? 0}`;
        });
        return ok(lines.join('\n') + '\n');
      }

      if (sub === 'activewindow') {
        const active = wm.focusedWindowId ? wm.windows[wm.focusedWindowId] : null;
        if (!active) return ok('Invalid\n');
        const rect = active.floating ? active.floatRect : active.tiledRect;
        return ok(
          [
            c(ctx.isTty, ANSI.cyan, `Window ${active.id} -> ${active.title}:`),
            `  class: ${active.wmClass}`,
            `  workspace: ${active.workspace}`,
            `  pid: ${active.pid}`,
            `  at: ${rect.x},${rect.y}  size: ${rect.width},${rect.height}`,
            `  floating: ${active.floating ? 1 : 0}  fullscreen: ${active.fullscreen}`,
          ].join('\n') + '\n',
        );
      }

      if (sub === 'dispatch') {
        const op = args[1];
        const arg = args[2];
        if (op === 'workspace' && arg) {
          if (arg.startsWith('special:')) {
            const name = arg.slice('special:'.length);
            if (SPECIAL_WS_MAP[name]) {
              wm.toggleSpecialWorkspace(`special:${SPECIAL_WS_MAP[name]}`);
              return ok('ok\n');
            }
          }
          const num = Number.parseInt(arg, 10);
          if (num >= 1 && num <= 10) {
            wm.setWorkspace(num as NormalWorkspaceId);
            return ok('ok\n');
          }
          return fail(`Invalid workspace: ${arg}\n`);
        }
        if (op === 'togglespecialworkspace') {
          const name = (arg && SPECIAL_WS_MAP[arg]) || 'special';
          wm.toggleSpecialWorkspace(`special:${name}`);
          return ok('ok\n');
        }
        if (op === 'togglefloating') {
          wm.toggleFloating();
          return ok('ok\n');
        }
        if (op === 'fullscreen') {
          wm.toggleFullscreen('fullscreen');
          return ok('ok\n');
        }
        if (op === 'killactive') {
          wm.closeWindow();
          return ok('ok\n');
        }
        return fail(`hyprctl dispatch: unsupported dispatcher '${op ?? ''}'\n`);
      }

      if (sub === 'keyword') {
        const key = args[1];
        const val = args[2];
        if (!key || val === undefined) {
          return fail('Usage: hyprctl keyword <key> <value>\n');
        }
        const num = Number.parseFloat(val);
        const bool = val === 'true' || val === '1';
        const map: Record<string, () => void> = {
          'general:gaps_in': () => wm.updateHyprConfig({ windowGapsIn: Math.max(0, num || 0) }),
          windowGapsIn: () => wm.updateHyprConfig({ windowGapsIn: Math.max(0, num || 0) }),
          'general:gaps_out': () => wm.updateHyprConfig({ windowGapsOut: Math.max(0, num || 0) }),
          windowGapsOut: () => wm.updateHyprConfig({ windowGapsOut: Math.max(0, num || 0) }),
          singleWindowGapsOut: () =>
            wm.updateHyprConfig({ singleWindowGapsOut: Math.max(0, num || 0) }),
          'decoration:rounding': () =>
            wm.updateHyprConfig({ windowRounding: Math.max(0, num || 0) }),
          windowRounding: () => wm.updateHyprConfig({ windowRounding: Math.max(0, num || 0) }),
          'general:border_size': () =>
            wm.updateHyprConfig({ windowBorderSize: Math.max(0, num || 0) }),
          windowBorderSize: () => wm.updateHyprConfig({ windowBorderSize: Math.max(0, num || 0) }),
          'decoration:blur:enabled': () => wm.updateHyprConfig({ blurEnabled: bool }),
          blurEnabled: () => wm.updateHyprConfig({ blurEnabled: bool }),
          'decoration:blur:size': () => wm.updateHyprConfig({ blurSize: Math.max(0, num || 0) }),
          blurSize: () => wm.updateHyprConfig({ blurSize: Math.max(0, num || 0) }),
          windowOpacity: () =>
            wm.updateHyprConfig({ windowOpacity: Math.min(1, Math.max(0.4, num || 0.95)) }),
        };
        if (!map[key]) {
          return fail(`hyprctl keyword: unknown option '${key}'\n`);
        }
        map[key]();
        return ok(`ok (${key} = ${val})\n`);
      }

      return fail(`hyprctl: unknown subcommand '${sub}'\n`);
    },
  },
  {
    name: 'caelestia',
    category: 'Desktop',
    summary: 'Control Caelestia Quickshell theme, mode, variant, and toasts',
    usage: 'caelestia <scheme list | scheme <name> [flavour] | mode <dark|light> | variant <v> | toast <msg> | lock>',
    handler: async (args, ctx) => {
      const desk = useDesktopStore.getState();
      const sub = args[0];

      if (sub === 'scheme') {
        const target = args[1];
        if (!target || target === 'list') {
          const presets = await listSchemePresets();
          const lines = presets.map((p) => {
            const active =
              p.name === desk.scheme.name && p.flavour === desk.scheme.flavour ? ' (active)' : '';
            return `${c(ctx.isTty, ANSI.cyan, p.name.padEnd(14))} ${p.flavour.padEnd(10)} [${p.modes.join('/')}]${c(ctx.isTty, ANSI.green, active)}`;
          });
          return ok(lines.join('\n') + '\n');
        }
        await desk.setScheme(target, args[2]);
        const updated = useDesktopStore.getState().scheme;
        return ok(`Applied scheme ${updated.name} (${updated.flavour}, ${updated.mode})\n`);
      }

      if (sub === 'mode') {
        const mode = args[1];
        if (mode !== 'dark' && mode !== 'light') {
          return fail('Usage: caelestia mode <dark|light>\n');
        }
        await desk.setMode(mode);
        return ok(`Switched theme mode to ${mode}\n`);
      }

      if (sub === 'variant') {
        const v = args[1] as M3Variant;
        if (!VALID_VARIANTS.includes(v)) {
          return fail(`Valid variants: ${VALID_VARIANTS.join(', ')}\n`);
        }
        await desk.setVariant(v);
        return ok(`Applied Material 3 variant: ${v}\n`);
      }

      if (sub === 'toast') {
        const msg = args.slice(1).join(' ').trim();
        if (!msg) return fail('Usage: caelestia toast <message>\n');
        desk.pushToast({
          title: 'Caelestia',
          message: msg,
          icon: 'auto_awesome',
          severity: 'info',
        });
        return ok('Toast dispatched.\n');
      }

      if (sub === 'lock') {
        desk.setDrawer('lock', true);
        return ok('');
      }

      return fail(
        'Usage: caelestia <scheme list | scheme <name> | mode dark|light | variant <v> | toast <msg> | lock>\n',
      );
    },
  },
  {
    name: 'notify-send',
    category: 'Desktop',
    summary: 'Send a desktop notification & toast',
    usage: 'notify-send <title> [body]',
    handler: (args) => {
      if (args.length === 0) return fail('Usage: notify-send <title> [body]\n');
      const title = args[0];
      const body = args.slice(1).join(' ');
      const desk = useDesktopStore.getState();
      desk.pushToast({
        title,
        message: body || title,
        icon: 'notifications',
        severity: 'info',
      });
      desk.pushNotification({
        appName: 'kitty',
        summary: title,
        body: body || '',
        icon: 'terminal',
      });
      return ok('');
    },
  },
  {
    name: 'qalc',
    category: 'Desktop',
    summary: 'Evaluate mathematical and unit expressions via mathjs',
    usage: 'qalc <expression>',
    handler: async (args, ctx) => {
      const expr = args.join(' ').trim();
      if (!expr) return fail('Usage: qalc <expression>\n');
      try {
        const { evaluate, format } = await import('mathjs');
        const res = evaluate(expr);
        const formatted = format(res, { precision: 12 });
        return ok(`${c(ctx.isTty, ANSI.gray, `${expr} = `)}${c(ctx.isTty, ANSI.brightGreen, formatted)}\n`);
      } catch (err) {
        return fail(`qalc: ${err instanceof Error ? err.message : 'Invalid expression'}\n`);
      }
    },
  },
  {
    name: 'codium',
    category: 'Desktop',
    summary: 'Open a file in Codium editor',
    usage: 'codium <path>',
    handler: (args, ctx) => {
      const filePath = args[0] ? normalizePath(args[0], ctx.cwd) : '/home/himanshu/README.md';
      launchAppById('codium', { filePath });
      return ok(`Opening ${filePath} in Codium...\n`);
    },
  },
  {
    name: 'code',
    category: 'Desktop',
    summary: 'Open a file in Codium editor',
    usage: 'code <path>',
    handler: (args, ctx) => COMMAND_MAP.codium.handler(args, ctx),
  },
  {
    name: 'micro',
    category: 'Desktop',
    summary: 'Open a file in Codium editor',
    usage: 'micro <path>',
    handler: (args, ctx) => COMMAND_MAP.codium.handler(args, ctx),
  },
  {
    name: 'thunar',
    category: 'Desktop',
    summary: 'Launch Thunar file manager',
    usage: 'thunar [path]',
    handler: (args, ctx) => {
      const target = args[0] ? normalizePath(args[0], ctx.cwd) : ctx.cwd;
      launchAppById('thunar', { path: target });
      return ok(`Opening ${target} in Thunar...\n`);
    },
  },
  {
    name: 'open',
    category: 'Desktop',
    summary: 'Open a URL, directory, or file in its default app',
    usage: 'open <target>',
    handler: (args, ctx) => {
      const target = args[0];
      if (!target) return fail('Usage: open <path | url>\n');
      if (/^https?:\/\//i.test(target)) {
        if (typeof window !== 'undefined') window.open(target, '_blank', 'noopener,noreferrer');
        return ok(`Opened ${target}\n`);
      }
      const norm = normalizePath(target, ctx.cwd);
      if (!vfsExists(norm)) return fail(`open: ${target}: No such file or directory\n`);
      if (vfsIsDir(norm)) {
        launchAppById('thunar', { path: norm });
        return ok(`Opened ${norm} in Thunar\n`);
      }
      launchAppById('codium', { filePath: norm });
      return ok(`Opened ${norm} in Codium\n`);
    },
  },
  {
    name: 'xdg-open',
    category: 'Desktop',
    summary: 'Open a URL, directory, or file in its default app',
    usage: 'xdg-open <target>',
    handler: (args, ctx) => COMMAND_MAP.open.handler(args, ctx),
  },
  {
    name: 'pacman',
    category: 'Desktop',
    summary: 'Simulated CachyOS / Arch package manager',
    usage: 'pacman -Syu',
    handler: (args, ctx) => {
      if (args.includes('-Syu') || args.includes('-Syyu')) {
        return ok(
          [
            c(ctx.isTty, ANSI.bold + ANSI.cyan, ':: Synchronizing package databases...'),
            ' cachyos-v3               142.8 KiB  1840 KiB/s 00:00 [####################] 100%',
            ' cachyos                  518.4 KiB  3120 KiB/s 00:00 [####################] 100%',
            ' core                     119.2 KiB  1560 KiB/s 00:00 [####################] 100%',
            ' extra                      7.4 MiB  8.90 MiB/s 00:01 [####################] 100%',
            c(ctx.isTty, ANSI.bold + ANSI.cyan, ':: Starting full system upgrade...'),
            'resolving dependencies...',
            'looking for conflicting packages...',
            '',
            c(ctx.isTty, ANSI.bold, 'Packages (3)'),
            ' linux-cachyos-7.3.5-2  hyprland-0.48.1-1  caelestia-shell-git-1.9.4-1',
            '',
            'Total Installed Size:  318.42 MiB',
            'Net Upgrade Size:        4.12 MiB',
            '',
            c(ctx.isTty, ANSI.green, '(3/3) upgrading packages...                          [####################] 100%'),
            c(ctx.isTty, ANSI.cyan, ':: CachyOS rolling system is up to date!'),
          ].join('\n') + '\n',
        );
      }
      return fail('Usage: pacman -Syu\n');
    },
  },
  {
    name: 'fastfetch',
    category: 'Desktop',
    summary: 'Display CachyOS system info alongside Pokémon sprite',
    usage: 'fastfetch',
    handler: (_args, ctx) => {
      ctx.printFastfetch();
      return ok('');
    },
  },
  {
    name: 'projects',
    category: 'Portfolio',
    summary: 'Explore Himanshu Gunwant projects from portfolio data',
    usage: 'projects [list | view <id> | open <id>]',
    handler: (args, ctx) => {
      const sub = args[0] ?? 'list';
      if (sub === 'list') {
        const lines = [
          c(ctx.isTty, ANSI.bold + ANSI.cyan, 'Featured Projects — Himanshu Gunwant'),
          '',
          ...portfolioData.projects.map((p) => {
            const gh = githubData.repos.find((r) => r.name.toLowerCase() === p.name.toLowerCase() || r.htmlUrl === p.githubUrl);
            const stars = gh ? ` ★${gh.stars}` : '';
            return [
              `${c(ctx.isTty, ANSI.bold + ANSI.brightGreen, p.id.padEnd(11))} ${c(ctx.isTty, ANSI.white, p.name)} ${c(ctx.isTty, ANSI.gray, `(${p.status}${stars})`)}`,
              `            ${p.summary}`,
              `            ${c(ctx.isTty, ANSI.cyan, p.stack.join(' · '))}`,
            ].join('\n');
          }),
          '',
          c(ctx.isTty, ANSI.gray, "Tip: run 'projects view <id>' or 'projects open <id>'"),
        ];
        return ok(lines.join('\n') + '\n');
      }

      if (sub === 'view') {
        const id = args[1]?.toLowerCase();
        const proj = portfolioData.projects.find(
          (p) => p.id.toLowerCase() === id || p.name.toLowerCase() === id,
        );
        if (!proj) return fail(`projects: project '${args[1] ?? ''}' not found. Try: relay-x, paste, portfolio, links\n`);
        const lines = [
          c(ctx.isTty, ANSI.bold + ANSI.cyan, `${proj.name} (${proj.id})`),
          `${c(ctx.isTty, ANSI.gray, 'Status:')}  ${proj.status}`,
          `${c(ctx.isTty, ANSI.gray, 'Stack:')}   ${proj.stack.join(', ')}`,
          `${c(ctx.isTty, ANSI.gray, 'GitHub:')}  ${proj.githubUrl}`,
          ...(proj.liveUrl ? [`${c(ctx.isTty, ANSI.gray, 'Live:')}    ${proj.liveUrl}`] : []),
          '',
          proj.summary,
          '',
          c(ctx.isTty, ANSI.bold, 'Highlights:'),
          ...proj.highlights.map((h) => `  • ${h}`),
        ];
        return ok(lines.join('\n') + '\n');
      }

      if (sub === 'open') {
        const id = args[1];
        launchAppById('projects', id ? { section: 'projects', projectId: id } : { section: 'projects' });
        return ok(`Launching Projects browser${id ? ` (${id})` : ''}...\n`);
      }

      return fail('Usage: projects [list | view <id> | open <id>]\n');
    },
  },
  {
    name: 'gh',
    category: 'Portfolio',
    summary: 'Inspect GitHub profile & cached repositories',
    usage: 'gh <status | repos | repo view <name>>',
    handler: (args, ctx) => {
      const sub = args[0] ?? 'status';
      if (sub === 'status') {
        const u = githubData.user;
        return ok(
          [
            c(ctx.isTty, ANSI.bold + ANSI.cyan, `GitHub @${u.login} (${u.name})`),
            `  Bio:       ${u.bio}`,
            `  Location:  ${u.location}`,
            `  Repos:     ${u.publicRepos} public · Followers: ${u.followers}`,
            `  Profile:   ${u.htmlUrl}`,
            `  Blog:      ${u.blog}`,
          ].join('\n') + '\n',
        );
      }

      if (sub === 'repos') {
        const lines = githubData.repos.map((r) => {
          const lang = r.language ?? 'Markdown';
          return `${c(ctx.isTty, ANSI.bold + ANSI.cyan, r.name.padEnd(20))} ${c(ctx.isTty, ANSI.yellow, lang.padEnd(12))} ★${r.stars}  ${r.description}`;
        });
        return ok(lines.join('\n') + '\n');
      }

      if (sub === 'repo' && args[1] === 'view') {
        const target = (args[2] ?? '').toLowerCase();
        const repo = githubData.repos.find((r) => r.name.toLowerCase() === target);
        if (!repo) return fail(`gh: repository '${args[2] ?? ''}' not found\n`);
        return ok(
          [
            c(ctx.isTty, ANSI.bold + ANSI.cyan, `${githubData.user.login}/${repo.name}`),
            repo.description,
            '',
            `Language: ${repo.language ?? 'Markdown'} · Stars: ${repo.stars} · Forks: ${repo.forks}`,
            `URL:      ${repo.htmlUrl}`,
            ...(repo.homepage ? [`Homepage: ${repo.homepage}`] : []),
          ].join('\n') + '\n',
        );
      }

      return fail('Usage: gh <status | repos | repo view <name>>\n');
    },
  },
  {
    name: 'writing',
    category: 'Portfolio',
    summary: 'List and read writing posts',
    usage: 'writing [list | read <slug>]',
    handler: (args, ctx) => {
      const sub = args[0] ?? 'list';
      if (sub === 'list') {
        const lines = [
          c(ctx.isTty, ANSI.bold + ANSI.cyan, 'Writing — Himanshu Gunwant'),
          '',
          ...portfolioData.writing.map(
            (w) =>
              `${c(ctx.isTty, ANSI.brightGreen, w.slug.padEnd(22))} ${c(ctx.isTty, ANSI.gray, w.date)}  ${w.title}\n${' '.repeat(23)}${w.summary}`,
          ),
        ];
        return ok(lines.join('\n') + '\n');
      }
      if (sub === 'read') {
        const slug = args[1];
        const post = portfolioData.writing.find((w) => w.slug === slug);
        if (!post) return fail(`writing: post '${slug ?? ''}' not found\n`);
        return ok(
          [
            c(ctx.isTty, ANSI.bold + ANSI.cyan, post.title),
            c(ctx.isTty, ANSI.gray, `${post.date} · ${post.url}`),
            '',
            post.summary,
            '',
            c(ctx.isTty, ANSI.italic, `"${post.excerpt}"`),
            '',
            c(ctx.isTty, ANSI.gray, `File: ~/Writing/${post.slug}.md (run 'codium ~/Writing/${post.slug}.md' to edit)`),
          ].join('\n') + '\n',
        );
      }
      return fail('Usage: writing [list | read <slug>]\n');
    },
  },
  {
    name: 'skills',
    category: 'Portfolio',
    summary: 'Show technical stack and core tools',
    usage: 'skills',
    handler: (_args, ctx) =>
      ok(
        [
          c(ctx.isTty, ANSI.bold + ANSI.cyan, 'Technical Stack & Systems'),
          `${c(ctx.isTty, ANSI.brightGreen, 'Languages:')}   TypeScript, Dart, Python, C/C++, SQL, Lua, Bash/Fish`,
          `${c(ctx.isTty, ANSI.brightGreen, 'Frontend:')}    Next.js 15, React 19, Flutter, Tailwind CSS, CodeMirror 6`,
          `${c(ctx.isTty, ANSI.brightGreen, 'Backend:')}     Fastify, Express 5, WebSockets, PostgreSQL 16, Redis 7, BullMQ 5`,
          `${c(ctx.isTty, ANSI.brightGreen, 'Systems:')}     CachyOS / Arch Linux, Hyprland, Quickshell, Tailscale, Docker`,
        ].join('\n') + '\n',
      ),
  },
  {
    name: 'contact',
    category: 'Portfolio',
    summary: 'Show contact channels and social links',
    usage: 'contact',
    handler: (_args, ctx) => {
      const o = portfolioData.owner;
      return ok(
        [
          c(ctx.isTty, ANSI.bold + ANSI.cyan, `${o.name} (@${o.handle})`),
          `  ${o.tagline}`,
          '',
          `  Email:    ${o.email}`,
          `  Website:  ${o.website}`,
          `  Links:    ${o.links}`,
          ...o.socials.map((s) => `  ${(s.label + ':').padEnd(9)} ${s.url}`),
        ].join('\n') + '\n',
      );
    },
  },
  {
    name: 'neo',
    category: 'Fun',
    summary: 'Emerald Matrix digital rain overlay',
    usage: 'neo',
    handler: (_args, ctx) => {
      ctx.openOverlay('neo');
      return ok('');
    },
  },
  {
    name: 'neo-matrix',
    category: 'Fun',
    summary: 'Emerald Matrix digital rain overlay',
    usage: 'neo-matrix',
    handler: (_args, ctx) => {
      ctx.openOverlay('neo');
      return ok('');
    },
  },
  {
    name: 'cava',
    category: 'Fun',
    summary: 'Live 8-stop audio spectrum overlay',
    usage: 'cava',
    handler: (_args, ctx) => {
      ctx.openOverlay('cava');
      return ok('');
    },
  },
  {
    name: 'pokedex',
    category: 'Fun',
    summary: 'Interactive Hoenn Pokémon sprite showcase',
    usage: 'pokedex',
    handler: (_args, ctx) => {
      ctx.openOverlay('pokedex');
      return ok('');
    },
  },
  {
    name: 'hoenn',
    category: 'Fun',
    summary: 'Interactive Hoenn Pokémon sprite showcase',
    usage: 'hoenn',
    handler: (_args, ctx) => {
      ctx.openOverlay('pokedex');
      return ok('');
    },
  },
  {
    name: 'kurukuru',
    category: 'Fun',
    summary: 'Spinning kurukuru easter egg overlay',
    usage: 'kurukuru',
    handler: (_args, ctx) => {
      ctx.openOverlay('kurukuru');
      return ok('');
    },
  },
  {
    name: 'crt',
    category: 'Fun',
    summary: 'Toggle CRT scanlines effect across the desktop',
    usage: 'crt',
    handler: (_args, ctx) => {
      const desk = useDesktopStore.getState();
      const next = !desk.crtEasterEgg;
      desk.setCrtEasterEgg(next);
      return ok(
        `${c(ctx.isTty, ANSI.cyan, 'CRT scanlines:')} ${next ? c(ctx.isTty, ANSI.brightGreen, 'ENABLED') : c(ctx.isTty, ANSI.gray, 'DISABLED')}\n`,
      );
    },
  },
  {
    name: 'help',
    category: 'Core',
    summary: 'Show available commands and shortcuts',
    usage: 'help',
    handler: (_args, ctx) => {
      const groups: Record<CommandSpec['category'], CommandSpec[]> = {
        Portfolio: [],
        Desktop: [],
        Files: [],
        Core: [],
        Fun: [],
      };
      for (const cmd of COMMAND_LIST) groups[cmd.category].push(cmd);
      const lines: string[] = [
        c(ctx.isTty, ANSI.bold + ANSI.cyan, 'Fish + Starship Shell — CachyOS Desktop'),
        c(
          ctx.isTty,
          ANSI.gray,
          'Shortcuts: Up/Down history · Ctrl+R search · Tab complete · Ctrl+L clear · Ctrl+C cancel · Ctrl+D exit',
        ),
        '',
      ];
      (['Portfolio', 'Desktop', 'Fun', 'Files', 'Core'] as const).forEach((cat) => {
        lines.push(c(ctx.isTty, ANSI.bold + ANSI.yellow, `${cat}:`));
        lines.push(
          '  ' +
            groups[cat]
              .map((g) => g.name)
              .join(', '),
        );
      });
      lines.push('');
      lines.push(
        c(
          ctx.isTty,
          ANSI.gray,
          `Abbreviations: ${Object.entries(FISH_ABBREVIATIONS)
            .map(([k, v]) => `${k}='${v}'`)
            .join(' · ')}`,
        ),
      );
      lines.push(c(ctx.isTty, ANSI.gray, "Run 'man <command>' for detailed usage."));
      return ok(lines.join('\n') + '\n');
    },
  },
  {
    name: 'man',
    category: 'Core',
    summary: 'Display manual page for a command',
    usage: 'man <command>',
    handler: (args, ctx) => {
      const name = args[0];
      if (!name) return fail('What manual page do you want?\n');
      if (FISH_ABBREVIATIONS[name]) {
        return ok(
          `${c(ctx.isTty, ANSI.bold, name.toUpperCase())}\n  Fish abbreviation expanding to: ${FISH_ABBREVIATIONS[name]}\n`,
        );
      }
      const spec = COMMAND_MAP[name];
      if (!spec) return fail(`No manual entry for ${name}\n`);
      return ok(
        [
          c(ctx.isTty, ANSI.bold + ANSI.cyan, `${spec.name.toUpperCase()}(1)`) +
            ` — ${spec.summary}`,
          '',
          c(ctx.isTty, ANSI.bold, 'SYNOPSIS'),
          `  ${spec.usage}`,
          '',
          c(ctx.isTty, ANSI.bold, 'CATEGORY'),
          `  ${spec.category}`,
        ].join('\n') + '\n',
      );
    },
  },
];

export const COMMAND_MAP: Record<string, CommandSpec> = Object.fromEntries(
  COMMAND_LIST.map((cmd) => [cmd.name, cmd]),
);

export const COMMAND_NAMES: string[] = Array.from(
  new Set([...Object.keys(COMMAND_MAP), ...Object.keys(FISH_ABBREVIATIONS)]),
).sort();
