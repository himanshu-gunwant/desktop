export type QuoteKind = 'none' | 'single' | 'double';

export interface WordSegment {
  text: string;
  quote: QuoteKind;
  escaped?: boolean;
}

export type OperatorKind = '|' | '&&' | '||' | ';' | '>' | '>>' | '2>' | '2>>';

export type RawToken =
  | { kind: 'word'; segments: WordSegment[] }
  | { kind: 'op'; value: OperatorKind };

export interface RedirectSpec {
  fd: 1 | 2;
  mode: 'out' | 'append';
  target: string;
}

export interface ParsedCommand {
  argv: string[];
  redirects: RedirectSpec[];
}

export interface ParsedPipeline {
  commands: ParsedCommand[];
}

export interface ParsedChainItem {
  connector: 'start' | 'and' | 'or' | 'semi';
  pipeline: ParsedPipeline;
}

export class ShellSyntaxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShellSyntaxError';
  }
}

/**
 * Expand $VAR, ${VAR}, and $? inside a string using the supplied environment map.
 */
export function expandVariables(text: string, env: Record<string, string>): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '$') {
      const next = text[i + 1];
      if (next === '?') {
        out += env['?'] ?? '0';
        i += 2;
        continue;
      }
      if (next === '{') {
        const closeIdx = text.indexOf('}', i + 2);
        if (closeIdx !== -1) {
          const varName = text.slice(i + 2, closeIdx);
          if (varName === '?') {
            out += env['?'] ?? '0';
          } else if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(varName)) {
            out += env[varName] ?? '';
          } else {
            out += text.slice(i, closeIdx + 1);
          }
          i = closeIdx + 1;
          continue;
        }
      }
      if (next && /[A-Za-z_]/.test(next)) {
        let j = i + 2;
        while (j < text.length && /[A-Za-z0-9_]/.test(text[j])) {
          j++;
        }
        const varName = text.slice(i + 1, j);
        out += env[varName] ?? '';
        i = j;
        continue;
      }
    }
    out += text[i];
    i++;
  }
  return out;
}

/**
 * Expand leading unquoted ~ or ~/ to the provided home directory.
 */
export function expandTilde(word: string, home = '/home/himanshu'): string {
  const normalizedHome = home.replace(/\/+$/, '') || '/home/himanshu';
  if (word === '~') return normalizedHome;
  if (word.startsWith('~/')) return `${normalizedHome}/${word.slice(2)}`;
  return word;
}

/**
 * Convert a basic glob pattern (* and ?) into a RegExp for matching path segments or names.
 * By default, leading dots in filenames are not matched unless the pattern itself starts with '.'.
 */
export function matchGlob(pattern: string, candidate: string): boolean {
  if (!pattern) return candidate === '';
  // Reject hidden dotfile match unless pattern explicitly begins with '.'
  if (candidate.startsWith('.') && !pattern.startsWith('.')) {
    return false;
  }

  let regexStr = '^';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '*') {
      regexStr += '[^/]*';
    } else if (ch === '?') {
      regexStr += '[^/]';
    } else {
      regexStr += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  regexStr += '$';
  return new RegExp(regexStr).test(candidate);
}

/**
 * Filter a list of candidate names/paths against a glob pattern, returning sorted matches.
 */
export function expandGlobPattern(pattern: string, candidates: string[]): string[] {
  return candidates.filter((c) => matchGlob(pattern, c)).sort((a, b) => a.localeCompare(b));
}

/**
 * Tokenize a shell command string into words (preserving quote metadata) and operators.
 */
export function tokenize(input: string): RawToken[] {
  const tokens: RawToken[] = [];
  let i = 0;
  const len = input.length;

  let currentSegments: WordSegment[] | null = null;

  const ensureWord = () => {
    if (!currentSegments) currentSegments = [];
    return currentSegments;
  };

  const pushLiteral = (ch: string, quote: QuoteKind, escaped = false) => {
    const segs = ensureWord();
    const last = segs[segs.length - 1];
    if (last && last.quote === quote && Boolean(last.escaped) === escaped) {
      last.text += ch;
    } else {
      segs.push({ text: ch, quote, escaped });
    }
  };

  const flushWord = () => {
    if (currentSegments !== null) {
      tokens.push({ kind: 'word', segments: currentSegments });
      currentSegments = null;
    }
  };

  while (i < len) {
    const ch = input[i];

    // Whitespace outside quotes terminates the current word
    if (/\s/.test(ch)) {
      flushWord();
      i++;
      continue;
    }

    // Comment starting with unquoted # at word boundary
    if (ch === '#' && currentSegments === null) {
      while (i < len && input[i] !== '\n') i++;
      continue;
    }

    // Check 2-char and 1-char operators
    if (ch === '&' && input[i + 1] === '&') {
      flushWord();
      tokens.push({ kind: 'op', value: '&&' });
      i += 2;
      continue;
    }
    if (ch === '|' && input[i + 1] === '|') {
      flushWord();
      tokens.push({ kind: 'op', value: '||' });
      i += 2;
      continue;
    }
    if (ch === '|') {
      flushWord();
      tokens.push({ kind: 'op', value: '|' });
      i += 1;
      continue;
    }
    if (ch === ';') {
      flushWord();
      tokens.push({ kind: 'op', value: ';' });
      i += 1;
      continue;
    }
    if (ch === '>' && input[i + 1] === '>') {
      flushWord();
      tokens.push({ kind: 'op', value: '>>' });
      i += 2;
      continue;
    }
    if (ch === '>') {
      flushWord();
      tokens.push({ kind: 'op', value: '>' });
      i += 1;
      continue;
    }
    // Stderr redirection 2> or 2>> at word start
    if (ch === '2' && currentSegments === null && input[i + 1] === '>') {
      if (input[i + 2] === '>') {
        tokens.push({ kind: 'op', value: '2>>' });
        i += 3;
      } else {
        tokens.push({ kind: 'op', value: '2>' });
        i += 2;
      }
      continue;
    }

    // Single-quoted string
    if (ch === "'") {
      ensureWord();
      i++;
      let closed = false;
      let text = '';
      while (i < len) {
        if (input[i] === "'") {
          closed = true;
          i++;
          break;
        }
        text += input[i];
        i++;
      }
      if (!closed) {
        throw new ShellSyntaxError("Unterminated single quote (')");
      }
      currentSegments!.push({ text, quote: 'single' });
      continue;
    }

    // Double-quoted string
    if (ch === '"') {
      ensureWord();
      i++;
      let closed = false;
      let text = '';
      while (i < len) {
        const c = input[i];
        if (c === '"') {
          closed = true;
          i++;
          break;
        }
        if (c === '\\' && i + 1 < len) {
          const nxt = input[i + 1];
          if (nxt === '"' || nxt === '\\' || nxt === '$') {
            // Preserve escaped $ marker using NUL sentinel or split segment so $VAR isn't expanded
            if (nxt === '$') {
              if (text) {
                currentSegments!.push({ text, quote: 'double' });
                text = '';
              }
              currentSegments!.push({ text: '$', quote: 'double', escaped: true });
            } else {
              text += nxt;
            }
            i += 2;
            continue;
          }
          if (nxt === 'n') {
            text += '\n';
            i += 2;
            continue;
          }
          if (nxt === 't') {
            text += '\t';
            i += 2;
            continue;
          }
        }
        text += c;
        i++;
      }
      if (!closed) {
        throw new ShellSyntaxError('Unterminated double quote (")');
      }
      if (text || currentSegments!.length === 0) {
        currentSegments!.push({ text, quote: 'double' });
      }
      continue;
    }

    // Unquoted backslash escape
    if (ch === '\\') {
      if (i + 1 < len) {
        const nxt = input[i + 1];
        if (nxt === '\n') {
          i += 2;
          continue;
        }
        pushLiteral(nxt, 'none', true);
        i += 2;
        continue;
      }
      pushLiteral('\\', 'none', true);
      i++;
      continue;
    }

    pushLiteral(ch, 'none', false);
    i++;
  }

  flushWord();
  return tokens;
}

function expandWordSegments(
  segments: WordSegment[],
  env: Record<string, string>,
): { value: string; hasUnquotedGlob: boolean } {
  const home = env.HOME || '/home/himanshu';
  let value = '';
  let hasUnquotedGlob = false;

  for (let idx = 0; idx < segments.length; idx++) {
    const seg = segments[idx];
    let text = seg.text;

    if (seg.quote === 'single') {
      value += text;
      continue;
    }

    if (seg.quote === 'double') {
      if (!seg.escaped) {
        text = expandVariables(text, env);
      }
      value += text;
      continue;
    }

    // Unquoted segment
    if (seg.escaped) {
      value += text;
      continue;
    }

    // Leading tilde expansion on first segment if unquoted and unescaped
    if (idx === 0 && (text === '~' || text.startsWith('~/'))) {
      text = expandTilde(text, home);
    }

    text = expandVariables(text, env);
    if (text.includes('*') || text.includes('?')) {
      hasUnquotedGlob = true;
    }
    value += text;
  }

  return { value, hasUnquotedGlob };
}

/**
 * Parse a full command line into chained pipelines (&&, ||, ;) with pipes (|),
 * redirections (>, >>, 2>, 2>>), tilde/variable expansion, and optional globbing.
 */
export function parseCommandLine(
  input: string,
  env: Record<string, string>,
  globResolver?: (pattern: string) => string[],
): ParsedChainItem[] {
  const tokens = tokenize(input);
  if (tokens.length === 0) return [];

  const chain: ParsedChainItem[] = [];
  let currentConnector: ParsedChainItem['connector'] = 'start';
  let pipelineCommands: ParsedCommand[] = [];
  let currentArgv: string[] = [];
  let currentRedirects: RedirectSpec[] = [];

  const finalizeCommand = () => {
    if (currentArgv.length === 0 && currentRedirects.length === 0) {
      return false;
    }
    pipelineCommands.push({
      argv: currentArgv,
      redirects: currentRedirects,
    });
    currentArgv = [];
    currentRedirects = [];
    return true;
  };

  const finalizePipeline = () => {
    const ok = finalizeCommand();
    if (!ok && pipelineCommands.length === 0) {
      return false;
    }
    if (!ok) {
      throw new ShellSyntaxError('Unexpected end of pipeline after "|"');
    }
    chain.push({
      connector: currentConnector,
      pipeline: { commands: pipelineCommands },
    });
    pipelineCommands = [];
    return true;
  };

  let idx = 0;
  while (idx < tokens.length) {
    const tok = tokens[idx];

    if (tok.kind === 'word') {
      const { value, hasUnquotedGlob } = expandWordSegments(tok.segments, env);
      if (hasUnquotedGlob && globResolver) {
        const matches = globResolver(value);
        if (matches.length > 0) {
          currentArgv.push(...matches);
        } else {
          currentArgv.push(value);
        }
      } else {
        currentArgv.push(value);
      }
      idx++;
      continue;
    }

    // Operator token
    const op = tok.value;
    if (op === '>' || op === '>>' || op === '2>' || op === '2>>') {
      const nextTok = tokens[idx + 1];
      if (!nextTok || nextTok.kind !== 'word') {
        throw new ShellSyntaxError(`Expected file path after "${op}"`);
      }
      const { value: target } = expandWordSegments(nextTok.segments, env);
      currentRedirects.push({
        fd: op.startsWith('2') ? 2 : 1,
        mode: op.endsWith('>>') ? 'append' : 'out',
        target,
      });
      idx += 2;
      continue;
    }

    if (op === '|') {
      if (!finalizeCommand()) {
        throw new ShellSyntaxError('Unexpected "|" near start of command');
      }
      idx++;
      continue;
    }

    if (op === '&&' || op === '||' || op === ';') {
      if (!finalizePipeline()) {
        if (op === ';') {
          idx++;
          continue;
        }
        throw new ShellSyntaxError(`Unexpected "${op}" near start of command`);
      }
      currentConnector = op === '&&' ? 'and' : op === '||' ? 'or' : 'semi';
      idx++;
      continue;
    }
  }

  // Trailing tokens
  if (currentArgv.length > 0 || currentRedirects.length > 0) {
    finalizePipeline();
  } else if (pipelineCommands.length > 0) {
    throw new ShellSyntaxError('Unexpected end of command after "|"');
  } else if (
    chain.length > 0 &&
    (currentConnector === 'and' || currentConnector === 'or')
  ) {
    throw new ShellSyntaxError(
      `Unexpected end of command after "${currentConnector === 'and' ? '&&' : '||'}"`,
    );
  }

  return chain;
}
