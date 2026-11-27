const MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
};

const MATH_FUNCTIONS: Record<string, (...args: number[]) => number> = {
  abs: Math.abs,
  acos: Math.acos,
  asin: Math.asin,
  atan: Math.atan,
  ceil: Math.ceil,
  cos: Math.cos,
  exp: Math.exp,
  floor: Math.floor,
  ln: Math.log,
  log: Math.log10,
  log10: Math.log10,
  log2: Math.log2,
  max: Math.max,
  min: Math.min,
  pow: Math.pow,
  round: Math.round,
  sin: Math.sin,
  sqrt: Math.sqrt,
  tan: Math.tan,
};

type Token =
  | { type: 'num'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '%' | '^' }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' };

const MAX_EXPR_LENGTH = 512;
const MAX_PARSE_DEPTH = 64;

function tokenize(expr: string): Token[] {
  if (expr.length > MAX_EXPR_LENGTH) {
    throw new Error('Expression too long');
  }
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let end = i;
      let sawDot = false;
      while (end < expr.length) {
        const c = expr[end];
        if (c === '.') {
          if (sawDot) throw new Error('Invalid number');
          sawDot = true;
          end++;
        } else if (/[0-9]/.test(c)) {
          end++;
        } else {
          break;
        }
      }
      if (end < expr.length && (expr[end] === 'e' || expr[end] === 'E')) {
        const next = expr[end + 1];
        const digitsStart = next === '+' || next === '-' ? end + 2 : end + 1;
        let expEnd = digitsStart;
        while (expEnd < expr.length && /[0-9]/.test(expr[expEnd])) expEnd++;
        if (expEnd === digitsStart) throw new Error('Invalid exponent');
        end = expEnd;
      }
      const num = Number(expr.slice(i, end));
      if (!Number.isFinite(num)) throw new Error('Invalid number');
      tokens.push({ type: 'num', value: num });
      i = end;
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      let end = i + 1;
      while (end < expr.length && /[A-Za-z0-9_]/.test(expr[end])) end++;
      tokens.push({ type: 'ident', value: expr.slice(i, end).toLowerCase() });
      i = end;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%' || ch === '^') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }

    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }

    throw new Error(`Unexpected token "${ch}"`);
  }

  return tokens;
}

class SafeMathParser {
  private readonly tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  parse(): number {
    if (this.tokens.length === 0) {
      throw new Error('Empty expression');
    }
    const result = this.parseAddSub(0);
    if (this.pos < this.tokens.length) {
      throw new Error('Unexpected trailing input');
    }
    return result;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private nextDepth(depth: number): number {
    if (depth >= MAX_PARSE_DEPTH) {
      throw new Error('Expression nesting too deep');
    }
    return depth + 1;
  }

  private parseAddSub(depth: number): number {
    const d = this.nextDepth(depth);
    let left = this.parseMulDiv(d);
    while (true) {
      const tok = this.peek();
      if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        this.pos++;
        const right = this.parseMulDiv(d);
        left = tok.value === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  private parseMulDiv(depth: number): number {
    const d = this.nextDepth(depth);
    let left = this.parseUnary(d);
    while (true) {
      const tok = this.peek();
      if (tok?.type === 'op' && (tok.value === '*' || tok.value === '/' || tok.value === '%')) {
        this.pos++;
        const right = this.parseUnary(d);
        if (tok.value === '*') left *= right;
        else if (tok.value === '/') {
          if (right === 0) throw new Error('Division by zero');
          left /= right;
        } else {
          if (right === 0) throw new Error('Modulo by zero');
          left %= right;
        }
      } else {
        break;
      }
    }
    return left;
  }

  private parseUnary(depth: number): number {
    const d = this.nextDepth(depth);
    const tok = this.peek();
    if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      this.pos++;
      const val = this.parseUnary(d);
      return tok.value === '-' ? -val : val;
    }
    return this.parsePower(d);
  }

  private parsePower(depth: number): number {
    const d = this.nextDepth(depth);
    const base = this.parsePrimary(d);
    const tok = this.peek();
    if (tok?.type === 'op' && tok.value === '^') {
      this.pos++;
      const exp = this.parseUnary(d);
      return Math.pow(base, exp);
    }
    return base;
  }

  private parsePrimary(depth: number): number {
    const d = this.nextDepth(depth);
    const tok = this.peek();
    if (!tok) throw new Error('Unexpected end of expression');

    if (tok.type === 'num') {
      this.pos++;
      return tok.value;
    }

    if (tok.type === 'ident') {
      this.pos++;
      const after = this.peek();
      if (after?.type === 'paren' && after.value === '(') {
        const fn = Object.prototype.hasOwnProperty.call(MATH_FUNCTIONS, tok.value)
          ? MATH_FUNCTIONS[tok.value]
          : undefined;
        if (!fn) throw new Error(`Unknown function "${tok.value}"`);
        this.pos++;
        const args: number[] = [];
        const closeImmediately = this.peek();
        if (closeImmediately?.type === 'paren' && closeImmediately.value === ')') {
          throw new Error(`Function "${tok.value}" requires an argument`);
        }
        args.push(this.parseAddSub(d));
        while (this.peek()?.type === 'comma') {
          this.pos++;
          args.push(this.parseAddSub(d));
        }
        const close = this.peek();
        if (close?.type !== 'paren' || close.value !== ')') {
          throw new Error('Missing closing parenthesis');
        }
        this.pos++;
        return fn(...args);
      }

      if (Object.prototype.hasOwnProperty.call(MATH_CONSTANTS, tok.value)) {
        return MATH_CONSTANTS[tok.value];
      }
      throw new Error(`Unknown symbol "${tok.value}"`);
    }

    if (tok.type === 'paren' && tok.value === '(') {
      this.pos++;
      const val = this.parseAddSub(d);
      const close = this.peek();
      if (close?.type !== 'paren' || close.value !== ')') {
        throw new Error('Missing closing parenthesis');
      }
      this.pos++;
      return val;
    }

    throw new Error('Unexpected token');
  }
}

export function safeEvaluateMath(
  expr: string,
): { ok: true; formatted: string; raw: string } | { ok: false; error: string } {
  const trimmed = expr.trim();
  if (!trimmed) return { ok: false, error: '' };
  try {
    const normalized = trimmed
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/−/g, '-')
      .replace(/π/g, 'pi');
    const tokens = tokenize(normalized);
    const val = new SafeMathParser(tokens).parse();
    if (!Number.isFinite(val)) return { ok: false, error: 'Result is not finite' };
    const clean = Number.isInteger(val) ? String(val) : String(Number(val.toPrecision(12)));
    return { ok: true, formatted: clean, raw: clean };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid expression' };
  }
}
