import {
  COMMAND_MAP,
  COMMAND_NAMES,
  FISH_ABBREVIATIONS,
  type CommandResult,
  type ShellCommandContext,
  type ShellOverlayKind,
} from '@/core/shell/commands';
import {
  expandGlobPattern,
  parseCommandLine,
  ShellSyntaxError,
} from '@/core/shell/lexer';
import {
  normalizePath,
  vfsExists,
  vfsIsDir,
  vfsListDir,
  vfsReadText,
  vfsWriteText,
} from '@/core/vfs/vfs';
import githubData from '@/data/github.json';
import portfolioData from '@/data/portfolio.json';

const FISH_HISTORY_PATH = '/home/himanshu/.local/share/fish/fish_history';
const LOCAL_HISTORY_KEY = 'caelestia.fish_history.v1';

export interface ShellSessionCallbacks {
  windowId?: string;
  initialCwd?: string;
  onCwdChange?: (cwd: string) => void;
  onClearScreen?: () => void;
  onCloseWindow?: () => void;
  onOpenOverlay?: (overlay: ShellOverlayKind) => void;
  onFastfetch?: () => void;
}

export interface CompletionResult {
  line: string;
  cursor: number;
  candidates: string[];
}

function parseFishHistory(raw: string): string[] {
  const items: string[] = [];
  for (const line of raw.split('\n')) {
    const match = line.match(/^- cmd:\s*(.+)$/);
    if (match) {
      const cmd = match[1].replace(/\\n/g, '\n').trim();
      if (cmd) items.push(cmd);
    }
  }
  return items;
}

function serializeFishHistory(items: string[]): string {
  const nowSec = Math.floor(Date.now() / 1000);
  return items
    .slice(-500)
    .map((cmd) => `- cmd: ${cmd.replace(/\n/g, '\\n')}\n  when: ${nowSec}`)
    .join('\n') + '\n';
}

function commonPrefix(strings: string[]): string {
  if (strings.length === 0) return '';
  let prefix = strings[0];
  for (let i = 1; i < strings.length; i++) {
    while (!strings[i].startsWith(prefix)) {
      prefix = prefix.slice(0, -1);
      if (!prefix) return '';
    }
  }
  return prefix;
}

function expandAbbreviationsInCommand(input: string): string {
  // Expand Fish abbreviations only at command start positions (leading or after ; && || |)
  return input.replace(
    /(^|(?:&&|\|\||[;|])\s*)([A-Za-z0-9_-]+)(?=\s|$|[;|&|])/g,
    (full, prefix: string, word: string) => {
      const abbr = FISH_ABBREVIATIONS[word];
      return abbr ? `${prefix}${abbr}` : full;
    },
  );
}

export class ShellSession {
  public cwd: string;
  public env: Record<string, string>;
  public history: string[] = [];
  public startTime: number = Date.now();
  public lastExitCode = 0;
  public lastDurationMs = 0;

  private callbacks: ShellSessionCallbacks;

  constructor(callbacks: ShellSessionCallbacks = {}) {
    this.callbacks = callbacks;
    const initial = callbacks.initialCwd && vfsExists(callbacks.initialCwd) && vfsIsDir(callbacks.initialCwd)
      ? normalizePath(callbacks.initialCwd)
      : '/home/himanshu';
    this.cwd = initial;
    this.env = {
      HOME: '/home/himanshu',
      USER: 'himanshu',
      SHELL: '/usr/bin/fish',
      PWD: initial,
      OLDPWD: '/home/himanshu',
      TERM: 'xterm-256color',
      HOSTNAME: 'OMEN',
      PATH: '/usr/local/bin:/usr/bin:/bin',
      LANG: 'en_US.UTF-8',
      '?': '0',
    };
    this.loadHistory();
  }

  private loadHistory(): void {
    try {
      if (vfsExists(FISH_HISTORY_PATH)) {
        this.history = parseFishHistory(vfsReadText(FISH_HISTORY_PATH));
        return;
      }
    } catch {
      // Fallback to localStorage below
    }
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (Array.isArray(parsed)) {
            this.history = parsed.filter((x): x is string => typeof x === 'string');
          }
        }
      }
    } catch {
      this.history = [];
    }
  }

  private persistHistory(): void {
    const trimmed = this.history.slice(-500);
    this.history = trimmed;
    try {
      vfsWriteText(FISH_HISTORY_PATH, serializeFishHistory(trimmed));
    } catch {
      // Ignore if VFS is not yet mounted
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(trimmed));
      }
    } catch {
      // Ignore storage quota issues
    }
  }

  public recordHistory(cmd: string): void {
    const clean = cmd.trim();
    if (!clean) return;
    if (this.history[this.history.length - 1] !== clean) {
      this.history.push(clean);
      this.persistHistory();
    }
  }

  public clearHistory(): void {
    this.history = [];
    this.persistHistory();
  }

  public reverseSearch(query: string, startFromIndex?: number): { match: string | null; index: number } {
    const q = query.toLowerCase();
    const start = startFromIndex !== undefined ? Math.min(startFromIndex, this.history.length - 1) : this.history.length - 1;
    for (let i = start; i >= 0; i--) {
      if (!q || this.history[i].toLowerCase().includes(q)) {
        return { match: this.history[i], index: i };
      }
    }
    return { match: null, index: -1 };
  }

  private resolveGlob = (pattern: string): string[] => {
    const slashIdx = pattern.lastIndexOf('/');
    const dirToken = slashIdx === -1 ? '' : pattern.slice(0, slashIdx + 1);
    const filePattern = slashIdx === -1 ? pattern : pattern.slice(slashIdx + 1);

    if (dirToken.includes('*') || dirToken.includes('?')) {
      return [];
    }

    const searchDir = dirToken ? normalizePath(dirToken, this.cwd) : this.cwd;
    if (!vfsExists(searchDir) || !vfsIsDir(searchDir)) {
      return [];
    }

    const entries = vfsListDir(searchDir).map((e) => e.name);
    const matchedNames = expandGlobPattern(filePattern, entries);
    return matchedNames.map((name) => `${dirToken}${name}`);
  };

  public async execute(rawInput: string): Promise<CommandResult & { durationMs: number }> {
    const t0 = performance.now();
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return { stdout: '', stderr: '', exitCode: 0, durationMs: 0 };
    }

    this.recordHistory(trimmed);
    const expandedInput = expandAbbreviationsInCommand(trimmed);

    let chain;
    try {
      chain = parseCommandLine(expandedInput, this.env, this.resolveGlob);
    } catch (err) {
      const msg = err instanceof ShellSyntaxError ? err.message : 'Syntax error';
      this.lastExitCode = 2;
      this.env['?'] = '2';
      this.lastDurationMs = Math.round(performance.now() - t0);
      return {
        stdout: '',
        stderr: `fish: ${msg}\n`,
        exitCode: 2,
        durationMs: this.lastDurationMs,
      };
    }

    let combinedStdout = '';
    let combinedStderr = '';
    let exitCode = this.lastExitCode;

    for (const item of chain) {
      if (item.connector === 'and' && exitCode !== 0) continue;
      if (item.connector === 'or' && exitCode === 0) continue;

      const cmds = item.pipeline.commands;
      let pipeData = '';

      for (let ci = 0; ci < cmds.length; ci++) {
        const cmd = cmds[ci];
        if (cmd.argv.length === 0) continue;

        const [name, ...args] = cmd.argv;
        const isLastInPipe = ci === cmds.length - 1;
        const hasStdoutRedir = cmd.redirects.some((r) => r.fd === 1);
        const isTty = isLastInPipe && !hasStdoutRedir;

        // Handle inline VAR=val assignment when standalone
        if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(name) && args.length === 0) {
          const eq = name.indexOf('=');
          this.env[name.slice(0, eq)] = name.slice(eq + 1);
          exitCode = 0;
          pipeData = '';
          continue;
        }

        const spec = COMMAND_MAP[name];
        let res: CommandResult;

        if (!spec) {
          res = {
            stdout: '',
            stderr: `fish: Unknown command: ${name}\n`,
            exitCode: 127,
          };
        } else {
          const ctx: ShellCommandContext = {
            cwd: this.cwd,
            env: this.env,
            stdin: pipeData,
            isTty,
            windowId: this.callbacks.windowId,
            history: this.history,
            startTime: this.startTime,
            setCwd: (next) => {
              this.cwd = next;
              this.env.PWD = next;
              this.callbacks.onCwdChange?.(next);
            },
            setEnv: (k, v) => {
              this.env[k] = v;
            },
            clearHistory: () => this.clearHistory(),
            clearScreen: () => this.callbacks.onClearScreen?.(),
            closeWindow: () => this.callbacks.onCloseWindow?.(),
            openOverlay: (overlay) => this.callbacks.onOpenOverlay?.(overlay),
            printFastfetch: () => this.callbacks.onFastfetch?.(),
          };

          try {
            res = await spec.handler(args, ctx);
          } catch (err) {
            res = {
              stdout: '',
              stderr: `${name}: ${err instanceof Error ? err.message : 'Execution failed'}\n`,
              exitCode: 1,
            };
          }
        }

        // Process redirections
        let stdoutAfterRedir = res.stdout;
        let stderrAfterRedir = res.stderr;

        for (const redir of cmd.redirects) {
          const content = redir.fd === 1 ? stdoutAfterRedir : stderrAfterRedir;
          if (redir.target !== '/dev/null') {
            const targetPath = normalizePath(redir.target, this.cwd);
            try {
              if (redir.mode === 'append' && vfsExists(targetPath) && !vfsIsDir(targetPath)) {
                const prev = vfsReadText(targetPath);
                vfsWriteText(targetPath, prev + content);
              } else {
                vfsWriteText(targetPath, content);
              }
            } catch (err) {
              stderrAfterRedir += `fish: redirection failed (${redir.target}): ${err instanceof Error ? err.message : 'error'}\n`;
              res.exitCode = 1;
            }
          }
          if (redir.fd === 1) stdoutAfterRedir = '';
          else stderrAfterRedir = '';
        }

        if (stderrAfterRedir) {
          combinedStderr += stderrAfterRedir;
        }
        pipeData = stdoutAfterRedir;
        exitCode = res.exitCode;
        this.env['?'] = String(exitCode);
      }

      if (pipeData) {
        combinedStdout += pipeData;
      }
    }

    this.lastExitCode = exitCode;
    this.env['?'] = String(exitCode);
    this.lastDurationMs = Math.round(performance.now() - t0);

    return {
      stdout: combinedStdout,
      stderr: combinedStderr,
      exitCode,
      durationMs: this.lastDurationMs,
    };
  }

  public complete(line: string, cursor: number): CompletionResult {
    const before = line.slice(0, cursor);
    const after = line.slice(cursor);

    // Find start of current command segment after | && || ;
    const segMatch = before.match(/(?:^|&&|\|\||[;|])\s*([^|;&]*)$/);
    const segmentText = segMatch ? segMatch[1] : before;

    // Extract current token being typed
    const tokenMatch = segmentText.match(/([^\s]*)$/);
    const token = tokenMatch ? tokenMatch[1] : '';
    const tokenStartInLine = cursor - token.length;
    const wordsBefore = segmentText
      .slice(0, segmentText.length - token.length)
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    let candidates: string[] = [];

    if (wordsBefore.length === 0 && !token.includes('/')) {
      // Complete command names & abbreviations
      candidates = COMMAND_NAMES.filter((name) => name.startsWith(token));
    } else if (token.startsWith('-')) {
      const cmd = wordsBefore[0];
      const flagMap: Record<string, string[]> = {
        ls: ['-1', '-l', '-a', '-la', '--icons', '--group-directories-first'],
        eza: ['-1', '-l', '-a', '-la', '--icons', '--group-directories-first'],
        grep: ['-i', '-n', '-v', '-r'],
        tree: ['-L', '-a', '-d'],
        wc: ['-l', '-w', '-c'],
        sort: ['-r', '-n', '-u'],
        uniq: ['-c', '-d', '-u'],
        pacman: ['-Syu'],
        find: ['-name', '-type', '-maxdepth'],
      };
      candidates = (flagMap[cmd] ?? []).filter((f) => f.startsWith(token));
    } else {
      // Check subcommand completion first
      const cmd = wordsBefore[0];
      if (wordsBefore.length === 1) {
        const subMap: Record<string, string[]> = {
          hyprctl: ['monitors', 'clients', 'workspaces', 'activewindow', 'dispatch', 'keyword'],
          caelestia: ['scheme', 'mode', 'variant', 'toast', 'lock'],
          projects: ['list', 'view', 'open'],
          gh: ['status', 'repos', 'repo'],
          writing: ['list', 'read'],
          git: ['status', 'diff', 'log', 'branch'],
        };
        if (subMap[cmd]) {
          candidates = subMap[cmd].filter((s) => s.startsWith(token));
        }
      } else if (wordsBefore.length === 2) {
        if (cmd === 'projects' && (wordsBefore[1] === 'view' || wordsBefore[1] === 'open')) {
          candidates = portfolioData.projects.map((p) => p.id).filter((id) => id.startsWith(token));
        } else if (cmd === 'writing' && wordsBefore[1] === 'read') {
          candidates = portfolioData.writing.map((w) => w.slug).filter((s) => s.startsWith(token));
        } else if (cmd === 'caelestia' && wordsBefore[1] === 'mode') {
          candidates = ['dark', 'light'].filter((m) => m.startsWith(token));
        } else if (cmd === 'caelestia' && wordsBefore[1] === 'variant') {
          candidates = [
            'tonalspot',
            'vibrant',
            'expressive',
            'fidelity',
            'content',
            'fruitsalad',
            'rainbow',
            'neutral',
            'monochrome',
          ].filter((v) => v.startsWith(token));
        } else if (cmd === 'caelestia' && wordsBefore[1] === 'scheme') {
          candidates = ['list', 'dynamic', 'caelestia', 'catppuccin', 'dracula', 'everforest', 'gruvbox'].filter((s) =>
            s.startsWith(token),
          );
        } else if (cmd === 'hyprctl' && wordsBefore[1] === 'dispatch') {
          candidates = [
            'workspace',
            'togglespecialworkspace',
            'togglefloating',
            'fullscreen',
            'killactive',
          ].filter((d) => d.startsWith(token));
        }
      } else if (wordsBefore.length === 3 && cmd === 'gh' && wordsBefore[1] === 'repo' && wordsBefore[2] === 'view') {
        candidates = githubData.repos.map((r) => r.name).filter((n) => n.toLowerCase().startsWith(token.toLowerCase()));
      }

      // VFS path completion fallback / supplement
      if (candidates.length === 0) {
        const slashIdx = token.lastIndexOf('/');
        const dirPrefix = slashIdx === -1 ? '' : token.slice(0, slashIdx + 1);
        const partialName = slashIdx === -1 ? token : token.slice(slashIdx + 1);
        const lookupDir = dirPrefix ? normalizePath(dirPrefix, this.cwd) : this.cwd;

        if (vfsExists(lookupDir) && vfsIsDir(lookupDir)) {
          const entries = vfsListDir(lookupDir);
          candidates = entries
            .filter((e) => {
              if (!partialName.startsWith('.') && e.name.startsWith('.')) return false;
              return e.name.startsWith(partialName);
            })
            .map((e) => `${dirPrefix}${e.name}${e.isDirectory ? '/' : ''}`);
        }
      }
    }

    if (candidates.length === 0) {
      return { line, cursor, candidates: [] };
    }

    if (candidates.length === 1) {
      const replacement = candidates[0];
      const suffix = replacement.endsWith('/') ? '' : ' ';
      const nextLine = line.slice(0, tokenStartInLine) + replacement + suffix + after;
      return {
        line: nextLine,
        cursor: tokenStartInLine + replacement.length + suffix.length,
        candidates,
      };
    }

    const prefix = commonPrefix(candidates);
    if (prefix.length > token.length) {
      const nextLine = line.slice(0, tokenStartInLine) + prefix + after;
      return {
        line: nextLine,
        cursor: tokenStartInLine + prefix.length,
        candidates,
      };
    }

    return { line, cursor, candidates };
  }
}
