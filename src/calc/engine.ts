export type AngleMode = 'DEG' | 'RAD' | 'GRAD';

export interface Rational {
  num: bigint;
  den: bigint;
}

export class CalcError extends Error {
  position: number;
  constructor(message: string, position = 0) {
    super(message);
    this.position = position;
  }
}

function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

export function makeRational(num: bigint, den: bigint): Rational {
  if (den === 0n) throw new CalcError('Zero se divide nahi kar sakte!');
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  const g = gcdBigInt(num, den);
  return { num: num / g, den: den / g };
}

export function decimalStringToRational(str: string): Rational | null {
  if (!/^-?\d+(?:\.\d+)?$/.test(str)) return null;
  const neg = str.startsWith('-');
  const abs = neg ? str.slice(1) : str;
  const parts = abs.split('.');
  if (parts.length === 1) {
    const n = BigInt(parts[0]);
    return makeRational(neg ? -n : n, 1n);
  }
  const fracLen = parts[1].length;
  if (fracLen > 12) return null;
  const den = 10n ** BigInt(fracLen);
  const num = BigInt(parts[0] + parts[1]);
  return makeRational(neg ? -num : num, den);
}

export function addRational(a: Rational, b: Rational): Rational {
  return makeRational(a.num * b.den + b.num * a.den, a.den * b.den);
}
export function subRational(a: Rational, b: Rational): Rational {
  return makeRational(a.num * b.den - b.num * a.den, a.den * b.den);
}
export function mulRational(a: Rational, b: Rational): Rational {
  return makeRational(a.num * b.num, a.den * b.den);
}
export function divRational(a: Rational, b: Rational): Rational {
  if (b.num === 0n) throw new CalcError('Zero se divide nahi kar sakte!');
  return makeRational(a.num * b.den, a.den * b.num);
}

export function formatRational(r: Rational): string {
  if (r.den === 1n) return r.num.toString();
  return `${r.num.toString()}/${r.den.toString()}`;
}

export function formatMixedRational(r: Rational): string {
  if (r.den === 1n) return r.num.toString();
  const neg = r.num < 0n;
  const absNum = neg ? -r.num : r.num;
  const whole = absNum / r.den;
  const rem = absNum % r.den;
  if (whole === 0n) return `${neg ? '-' : ''}${rem}/${r.den}`;
  return `${neg ? '-' : ''}${whole} ${rem}/${r.den}`;
}

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) {
    throw new CalcError('Number bahut bada hai ya undefined hai!');
  }
  if (Math.abs(n) < 1e-12) return '0';
  // Snap tiny floating-point noise like 0.1 + 0.2 = 0.30000000000000004
  const rounded = Number(n.toPrecision(12));
  if (Math.abs(rounded) >= 1e12 || (Math.abs(rounded) > 0 && Math.abs(rounded) < 1e-7)) {
    return rounded.toExponential(8).replace(/\.?0+e/, 'e');
  }
  return String(rounded);
}

export type Token =
  | { type: 'number'; value: string; pos: number }
  | { type: 'ident'; value: string; pos: number }
  | { type: 'op'; value: string; pos: number }
  | { type: 'lparen'; pos: number }
  | { type: 'rparen'; pos: number }
  | { type: 'comma'; pos: number };

const FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'cosec',
  'csc',
  'sec',
  'cot',
  'asin',
  'acos',
  'atan',
  'acosec',
  'acsc',
  'asec',
  'acot',
  'log',
  'ln',
  'logbase',
  'sqrt',
  'cbrt',
  'nroot',
  'abs',
  'exp',
  'round',
  'gcd',
  'lcm',
]);

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  π: Math.PI,
  e: Math.E,
};

export function tokenize(input: string): Token[] {
  const src = input
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/√/g, 'sqrt')
    .replace(/∛/g, 'cbrt');

  const rawTokens: Token[] = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      const start = i;
      let seenDot = ch === '.';
      i++;
      while (i < src.length && /[0-9.]/.test(src[i])) {
        if (src[i] === '.') {
          if (seenDot) throw new CalcError('Number me do decimal point nahi aa sakte.', i);
          seenDot = true;
        }
        i++;
      }
      // Scientific notation e.g. 1.5e-4 or 2E+3
      if (i < src.length && (src[i] === 'e' || src[i] === 'E')) {
        const next = src[i + 1];
        if (next && (/[0-9]/.test(next) || ((next === '+' || next === '-') && /[0-9]/.test(src[i + 2] || '')))) {
          i++;
          if (src[i] === '+' || src[i] === '-') i++;
          while (i < src.length && /[0-9]/.test(src[i])) i++;
        }
      }
      const val = src.slice(start, i);
      if (val === '.') throw new CalcError('Galat decimal point.', start);
      rawTokens.push({ type: 'number', value: val, pos: start });
      continue;
    }

    if (ch === 'π') {
      rawTokens.push({ type: 'ident', value: 'π', pos: i });
      i++;
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i++;
      const word = src.slice(start, i);
      const lower = word.toLowerCase();
      if (lower === 'npr' || lower === 'ncr' || lower === 'mod') {
        rawTokens.push({ type: 'op', value: lower, pos: start });
      } else {
        rawTokens.push({ type: 'ident', value: word, pos: start });
      }
      continue;
    }

    if (ch === '(') {
      rawTokens.push({ type: 'lparen', pos: i });
      i++;
      continue;
    }
    if (ch === ')') {
      rawTokens.push({ type: 'rparen', pos: i });
      i++;
      continue;
    }
    if (ch === ',') {
      rawTokens.push({ type: 'comma', pos: i });
      i++;
      continue;
    }

    if ('+-*/^!%'.includes(ch)) {
      rawTokens.push({ type: 'op', value: ch, pos: i });
      i++;
      continue;
    }

    throw new CalcError(`Unknown symbol "${ch}"`, i);
  }

  // Insert implicit multiplication: 2π, 3(4+5), (2)(3), π(4), 2sin(30), 5!2
  const out: Token[] = [];
  for (let k = 0; k < rawTokens.length; k++) {
    const cur = rawTokens[k];
    if (k > 0) {
      const prev = rawTokens[k - 1];
      const prevEndsValue =
        prev.type === 'number' ||
        prev.type === 'rparen' ||
        (prev.type === 'op' && (prev.value === '!' || prev.value === '%')) ||
        (prev.type === 'ident' && !FUNCTIONS.has(prev.value.toLowerCase()));
      const curStartsValue =
        cur.type === 'lparen' || cur.type === 'ident' || cur.type === 'number';

      if (prevEndsValue && curStartsValue) {
        out.push({ type: 'op', value: '*', pos: cur.pos });
      }
    }
    out.push(cur);
  }

  return out;
}

export type AstNode =
  | { kind: 'num'; value: number; raw: string; pos: number }
  | { kind: 'var'; name: string; pos: number }
  | { kind: 'unary'; op: '-' | '+'; arg: AstNode; pos: number }
  | { kind: 'postfix'; op: '!' | '%'; arg: AstNode; pos: number }
  | { kind: 'binary'; op: string; left: AstNode; right: AstNode; pos: number }
  | { kind: 'call'; name: string; args: AstNode[]; pos: number };

export function parse(tokens: Token[]): AstNode {
  if (tokens.length === 0) throw new CalcError('Expression khali hai.', 0);
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => tokens[pos++];

  function parseExpression(): AstNode {
    return parseAddSub();
  }

  function parseAddSub(): AstNode {
    let node = parseMulDiv();
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = consume() as { type: 'op'; value: string; pos: number };
      const right = parseMulDiv();
      node = { kind: 'binary', op: op.value, left: node, right, pos: op.pos };
    }
    return node;
  }

  function parseMulDiv(): AstNode {
    let node = parseNprNcr();
    while (
      peek()?.type === 'op' &&
      ['*', '/', 'mod'].includes((peek() as { value: string }).value)
    ) {
      const op = consume() as { type: 'op'; value: string; pos: number };
      const right = parseNprNcr();
      node = { kind: 'binary', op: op.value, left: node, right, pos: op.pos };
    }
    return node;
  }

  function parseNprNcr(): AstNode {
    let node = parseUnary();
    while (
      peek()?.type === 'op' &&
      ['npr', 'ncr'].includes((peek() as { value: string }).value)
    ) {
      const op = consume() as { type: 'op'; value: string; pos: number };
      const right = parseUnary();
      node = { kind: 'binary', op: op.value, left: node, right, pos: op.pos };
    }
    return node;
  }

  function parseUnary(): AstNode {
    const tk = peek();
    if (tk?.type === 'op' && (tk.value === '-' || tk.value === '+')) {
      consume();
      const arg = parseUnary();
      return { kind: 'unary', op: tk.value as '-' | '+', arg, pos: tk.pos };
    }
    return parsePower();
  }

  function parsePower(): AstNode {
    const base = parsePostfix();
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      const op = consume() as { type: 'op'; value: string; pos: number };
      // Right-associative: 2^3^2 = 2^(3^2)
      const exp = parseUnary();
      return { kind: 'binary', op: '^', left: base, right: exp, pos: op.pos };
    }
    return base;
  }

  function parsePostfix(): AstNode {
    let node = parsePrimary();
    while (
      peek()?.type === 'op' &&
      ((peek() as { value: string }).value === '!' || (peek() as { value: string }).value === '%')
    ) {
      const op = consume() as { type: 'op'; value: '!' | '%'; pos: number };
      node = { kind: 'postfix', op: op.value, arg: node, pos: op.pos };
    }
    return node;
  }

  function parsePrimary(): AstNode {
    const tk = peek();
    if (!tk) throw new CalcError('Expression adhura hai.', tokens[tokens.length - 1]?.pos ?? 0);

    if (tk.type === 'number') {
      consume();
      const val = Number(tk.value);
      if (!Number.isFinite(val)) throw new CalcError('Invalid number.', tk.pos);
      return { kind: 'num', value: val, raw: tk.value, pos: tk.pos };
    }

    if (tk.type === 'lparen') {
      consume();
      const inner = parseExpression();
      const close = peek();
      if (!close || close.type !== 'rparen') {
        throw new CalcError('Closing bracket ")" missing hai.', tk.pos);
      }
      consume();
      return inner;
    }

    if (tk.type === 'ident') {
      consume();
      const lower = tk.value.toLowerCase();
      if (FUNCTIONS.has(lower)) {
        const next = peek();
        if (next?.type === 'lparen') {
          consume();
          const args: AstNode[] = [];
          if (peek()?.type !== 'rparen') {
            args.push(parseExpression());
            while (peek()?.type === 'comma') {
              consume();
              args.push(parseExpression());
            }
          }
          const close = peek();
          if (!close || close.type !== 'rparen') {
            throw new CalcError(`Function ${tk.value} ka ")" missing hai.`, tk.pos);
          }
          consume();
          return { kind: 'call', name: lower, args, pos: tk.pos };
        }
        // Allow prefix shorthand like sin 30 or sqrt 144
        const arg = parseUnary();
        return { kind: 'call', name: lower, args: [arg], pos: tk.pos };
      }
      return { kind: 'var', name: tk.value, pos: tk.pos };
    }

    throw new CalcError('Unexpected token in expression.', tk.pos);
  }

  const ast = parseExpression();
  if (pos < tokens.length) {
    throw new CalcError('Extra characters expression ke end me hain.', tokens[pos].pos);
  }
  return ast;
}

export interface EvalContext {
  angleMode: AngleMode;
  ans: number;
  vars: Record<string, number>;
}

function toRadians(val: number, mode: AngleMode): number {
  if (mode === 'RAD') return val;
  if (mode === 'DEG') return (val * Math.PI) / 180;
  return (val * Math.PI) / 200; // GRAD
}

function fromRadians(rad: number, mode: AngleMode): number {
  if (mode === 'RAD') return rad;
  if (mode === 'DEG') return (rad * 180) / Math.PI;
  return (rad * 200) / Math.PI;
}

function factorial(n: number, pos: number): number {
  if (!Number.isInteger(n) || n < 0) {
    throw new CalcError('Factorial sirf non-negative integers ka hota hai.', pos);
  }
  if (n > 170) throw new CalcError('Factorial overflow (> 170)!', pos);
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

function nPr(n: number, r: number, pos: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n) {
    throw new CalcError('nPr me 0 <= r <= n integer hona chahiye.', pos);
  }
  let res = 1;
  for (let i = 0; i < r; i++) res *= n - i;
  return res;
}

function nCr(n: number, r: number, pos: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n) {
    throw new CalcError('nCr me 0 <= r <= n integer hona chahiye.', pos);
  }
  const k = Math.min(r, n - r);
  let res = 1;
  for (let i = 1; i <= k; i++) {
    res = (res * (n - k + i)) / i;
  }
  return Math.round(res);
}

export function gcdInt(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export function lcmInt(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return Math.abs((Math.trunc(a) * Math.trunc(b)) / gcdInt(a, b));
}

function evalRationalAst(node: AstNode, ctx: EvalContext): Rational | null {
  if (node.kind === 'num') {
    return decimalStringToRational(node.raw);
  }
  if (node.kind === 'unary') {
    const r = evalRationalAst(node.arg, ctx);
    if (!r) return null;
    return node.op === '-' ? makeRational(-r.num, r.den) : r;
  }
  if (node.kind === 'binary' && ['+', '-', '*', '/'].includes(node.op)) {
    const l = evalRationalAst(node.left, ctx);
    const r = evalRationalAst(node.right, ctx);
    if (!l || !r) return null;
    if (node.op === '+') return addRational(l, r);
    if (node.op === '-') return subRational(l, r);
    if (node.op === '*') return mulRational(l, r);
    return divRational(l, r);
  }
  return null;
}

export function evaluateAst(node: AstNode, ctx: EvalContext): number {
  switch (node.kind) {
    case 'num':
      return node.value;

    case 'var': {
      const lower = node.name.toLowerCase();
      if (lower === 'ans') return ctx.ans;
      if (lower in CONSTANTS) return CONSTANTS[lower];
      const upper = node.name.toUpperCase();
      if (upper in ctx.vars) return ctx.vars[upper];
      throw new CalcError(`Unknown variable "${node.name}"`, node.pos);
    }

    case 'unary': {
      const v = evaluateAst(node.arg, ctx);
      return node.op === '-' ? -v : v;
    }

    case 'postfix': {
      const v = evaluateAst(node.arg, ctx);
      if (node.op === '!') return factorial(v, node.pos);
      return v / 100;
    }

    case 'binary': {
      const l = evaluateAst(node.left, ctx);
      const r = evaluateAst(node.right, ctx);
      switch (node.op) {
        case '+':
          return l + r;
        case '-':
          return l - r;
        case '*':
          return l * r;
        case '/':
          if (r === 0) throw new CalcError('Zero se divide nahi kar sakte!', node.pos);
          return l / r;
        case 'mod':
          if (r === 0) throw new CalcError('Zero se mod nahi nikal sakte!', node.pos);
          return l % r;
        case '^': {
          const val = Math.pow(l, r);
          if (!Number.isFinite(val)) throw new CalcError('Power domain/overflow error!', node.pos);
          return val;
        }
        case 'npr':
          return nPr(l, r, node.pos);
        case 'ncr':
          return nCr(l, r, node.pos);
        default:
          throw new CalcError(`Unknown operator ${node.op}`, node.pos);
      }
    }

    case 'call': {
      const args = node.args.map((a) => evaluateAst(a, ctx));
      const x = args[0];
      if (x === undefined) throw new CalcError(`${node.name} ke liye value chahiye.`, node.pos);

      switch (node.name) {
        case 'sin': {
          const s = Math.sin(toRadians(x, ctx.angleMode));
          return Math.abs(s) < 1e-12 ? 0 : s;
        }
        case 'cos': {
          const c = Math.cos(toRadians(x, ctx.angleMode));
          return Math.abs(c) < 1e-12 ? 0 : c;
        }
        case 'tan': {
          const rad = toRadians(x, ctx.angleMode);
          const c = Math.cos(rad);
          if (Math.abs(c) < 1e-12) {
            throw new CalcError('tan is angle par undefined (∞) hai!', node.pos);
          }
          const t = Math.tan(rad);
          return Math.abs(t) < 1e-12 ? 0 : t;
        }
        case 'cosec':
        case 'csc': {
          const s = Math.sin(toRadians(x, ctx.angleMode));
          if (Math.abs(s) < 1e-12) {
            throw new CalcError('cosec is angle par undefined (∞) hai!', node.pos);
          }
          return 1 / s;
        }
        case 'sec': {
          const c = Math.cos(toRadians(x, ctx.angleMode));
          if (Math.abs(c) < 1e-12) {
            throw new CalcError('sec is angle par undefined (∞) hai!', node.pos);
          }
          return 1 / c;
        }
        case 'cot': {
          const rad = toRadians(x, ctx.angleMode);
          const s = Math.sin(rad);
          if (Math.abs(s) < 1e-12) {
            throw new CalcError('cot is angle par undefined (∞) hai!', node.pos);
          }
          const c = Math.cos(rad);
          return Math.abs(c) < 1e-12 ? 0 : c / s;
        }
        case 'asin':
          if (x < -1 || x > 1) throw new CalcError('asin ki value -1 se 1 ke beech honi chahiye.', node.pos);
          return fromRadians(Math.asin(x), ctx.angleMode);
        case 'acos':
          if (x < -1 || x > 1) throw new CalcError('acos ki value -1 se 1 ke beech honi chahiye.', node.pos);
          return fromRadians(Math.acos(x), ctx.angleMode);
        case 'atan':
          return fromRadians(Math.atan(x), ctx.angleMode);
        case 'acosec':
        case 'acsc':
          if (Math.abs(x) < 1) throw new CalcError('acosec ke liye |x| >= 1 chahiye.', node.pos);
          return fromRadians(Math.asin(1 / x), ctx.angleMode);
        case 'asec':
          if (Math.abs(x) < 1) throw new CalcError('asec ke liye |x| >= 1 chahiye.', node.pos);
          return fromRadians(Math.acos(1 / x), ctx.angleMode);
        case 'acot':
          return fromRadians(x === 0 ? Math.PI / 2 : Math.atan(1 / x), ctx.angleMode);
        case 'log':
          if (x <= 0) throw new CalcError('log sirf positive numbers ka hota hai.', node.pos);
          return Math.log10(x);
        case 'ln':
          if (x <= 0) throw new CalcError('ln sirf positive numbers ka hota hai.', node.pos);
          return Math.log(x);
        case 'logbase': {
          const base = args[1];
          if (base === undefined || base <= 0 || base === 1 || x <= 0) {
            throw new CalcError('logbase(x, base) me x>0 aur base>0, base!=1 chahiye.', node.pos);
          }
          return Math.log(x) / Math.log(base);
        }
        case 'sqrt':
          if (x < 0) throw new CalcError('Negative number ka real square root nahi hota.', node.pos);
          return Math.sqrt(x);
        case 'cbrt':
          return Math.cbrt(x);
        case 'nroot': {
          const n = args[1];
          if (n === undefined || n === 0) throw new CalcError('nroot(x, n) me n != 0 chahiye.', node.pos);
          if (x < 0 && n % 2 === 0) throw new CalcError('Even root of negative number real nahi hota.', node.pos);
          return x < 0 ? -Math.pow(-x, 1 / n) : Math.pow(x, 1 / n);
        }
        case 'abs':
          return Math.abs(x);
        case 'exp':
          return Math.exp(x);
        case 'round': {
          const dec = args[1] ?? 0;
          const f = Math.pow(10, Math.max(0, Math.min(10, Math.trunc(dec))));
          return Math.round(x * f) / f;
        }
        case 'gcd':
          if (args.length < 2) throw new CalcError('gcd(a, b) me 2 numbers do.', node.pos);
          return gcdInt(x, args[1]);
        case 'lcm':
          if (args.length < 2) throw new CalcError('lcm(a, b) me 2 numbers do.', node.pos);
          return lcmInt(x, args[1]);
        default:
          throw new CalcError(`Unknown function ${node.name}`, node.pos);
      }
    }
  }
}

export interface EvalResult {
  value: number;
  formatted: string;
  rational: Rational | null;
  fractionFormatted: string | null;
  mixedFormatted: string | null;
}

export function evaluateExpression(expression: string, ctx: EvalContext): EvalResult {
  const tokens = tokenize(expression);
  const ast = parse(tokens);
  const rational = evalRationalAst(ast, ctx);
  const value = rational ? Number(rational.num) / Number(rational.den) : evaluateAst(ast, ctx);
  const formatted = formatNumber(value);
  return {
    value,
    formatted,
    rational,
    fractionFormatted: rational ? formatRational(rational) : null,
    mixedFormatted: rational ? formatMixedRational(rational) : null,
  };
}

// ---------- Maths Helpers & Solvers ----------

export function isPrime(n: number): boolean {
  if (!Number.isInteger(n) || n < 2) return false;
  if (n === 2) return true;
  if (n % 2 === 0) return false;
  for (let d = 3; d * d <= n; d += 2) {
    if (n % d === 0) return false;
  }
  return true;
}

export function primeFactorisation(n: number): number[] {
  if (!Number.isInteger(n) || n < 2) return [];
  const factors: number[] = [];
  let cur = n;
  while (cur % 2 === 0) {
    factors.push(2);
    cur /= 2;
  }
  for (let d = 3; d * d <= cur; d += 2) {
    while (cur % d === 0) {
      factors.push(d);
      cur /= d;
    }
  }
  if (cur > 1) factors.push(cur);
  return factors;
}

export function decimalToDMS(deg: number): { d: number; m: number; s: number } {
  const sign = deg < 0 ? -1 : 1;
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const remM = (abs - d) * 60;
  const m = Math.floor(remM);
  const s = Number(((remM - m) * 60).toFixed(2));
  return { d: d * sign, m, s };
}

export interface QuadraticSolution {
  discriminant: number;
  nature: string;
  roots: number[];
  steps: string[];
}

export function solveQuadratic(a: number, b: number, c: number): QuadraticSolution {
  if (a === 0) {
    throw new CalcError('Quadratic equation me a = 0 nahi ho sakta.');
  }
  const D = b * b - 4 * a * c;
  const steps = [
    `Di gayi equation: ${a}x² + (${b})x + (${c}) = 0`,
    `Step 1: Discriminant D = b² - 4ac = (${b})² - 4(${a})(${c}) = ${formatNumber(D)}`,
  ];
  if (D < 0) {
    steps.push('Step 2: Kyunki D < 0 hai, is equation ke koi real roots nahi hain (no real roots).');
    return { discriminant: D, nature: 'No real roots (D < 0)', roots: [], steps };
  }
  if (Math.abs(D) < 1e-12) {
    const r = -b / (2 * a);
    steps.push(`Step 2: D = 0 hai, isliye dono roots equal aur real hain.`);
    steps.push(`Step 3: x = -b / (2a) = ${formatNumber(-b)} / ${formatNumber(2 * a)} = ${formatNumber(r)}`);
    return { discriminant: 0, nature: 'Two equal real roots (D = 0)', roots: [r, r], steps };
  }
  const sqrtD = Math.sqrt(D);
  const r1 = (-b + sqrtD) / (2 * a);
  const r2 = (-b - sqrtD) / (2 * a);
  const roots = [r1, r2].sort((x, y) => x - y);
  steps.push(`Step 2: D > 0 hai, isliye do alag real roots honge.`);
  steps.push(
    `Step 3: x = (-b ± √D) / (2a) = (${formatNumber(-b)} ± ${formatNumber(sqrtD)}) / ${formatNumber(2 * a)}`,
  );
  steps.push(`Step 4: Roots = ${formatNumber(roots[0])} aur ${formatNumber(roots[1])}`);
  return { discriminant: D, nature: 'Two distinct real roots (D > 0)', roots, steps };
}

export function solveLinear(a: number, b: number, c: number): { x: number; steps: string[] } {
  if (a === 0) throw new CalcError('Linear equation me a = 0 nahi ho sakta.');
  const x = (c - b) / a;
  return {
    x,
    steps: [
      `Equation: ${a}x + (${b}) = ${c}`,
      `Step 1: ${b} ko right side bhejo: ${a}x = ${c} - (${b}) = ${formatNumber(c - b)}`,
      `Step 2: ${a} se divide karo: x = ${formatNumber(c - b)} / ${a} = ${formatNumber(x)}`,
    ],
  };
}

export function solveSimultaneous(
  a1: number,
  b1: number,
  c1: number,
  a2: number,
  b2: number,
  c2: number,
): { x: number; y: number; steps: string[] } {
  const det = a1 * b2 - a2 * b1;
  if (Math.abs(det) < 1e-12) {
    throw new CalcError('Lines parallel ya coincident hain (unique solution nahi hai).');
  }
  const x = (c1 * b2 - c2 * b1) / det;
  const y = (a1 * c2 - a2 * c1) / det;
  return {
    x,
    y,
    steps: [
      `Eq 1: ${a1}x + ${b1}y = ${c1}  |  Eq 2: ${a2}x + ${b2}y = ${c2}`,
      `Step 1: Determinant Δ = a1·b2 - a2·b1 = (${a1})(${b2}) - (${a2})(${b1}) = ${formatNumber(det)}`,
      `Step 2: x = (c1·b2 - c2·b1) / Δ = ${formatNumber(x)}`,
      `Step 3: y = (a1·c2 - a2·c1) / Δ = ${formatNumber(y)}`,
    ],
  };
}

export type UnitCategory =
  | 'length'
  | 'area'
  | 'volume'
  | 'mass'
  | 'time'
  | 'temperature'
  | 'speed'
  | 'angle';

export const UNIT_FACTORS: Record<Exclude<UnitCategory, 'temperature'>, Record<string, number>> = {
  length: { mm: 0.001, cm: 0.01, m: 1, km: 1000, inch: 0.0254, ft: 0.3048, mile: 1609.344 },
  area: { 'mm²': 1e-6, 'cm²': 1e-4, 'm²': 1, 'km²': 1e6, hectare: 10000, acre: 4046.8564 },
  volume: { mL: 1e-6, 'cm³': 1e-6, L: 0.001, 'm³': 1 },
  mass: { mg: 1e-6, g: 0.001, kg: 1, tonne: 1000, lb: 0.45359237 },
  time: { sec: 1, min: 60, hr: 3600, day: 86400 },
  speed: { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704 },
  angle: { deg: 1, rad: 180 / Math.PI, grad: 0.9 },
};

export function convertUnit(
  category: UnitCategory,
  value: number,
  from: string,
  to: string,
): number {
  if (category === 'temperature') {
    let celsius = value;
    if (from === 'F') celsius = ((value - 32) * 5) / 9;
    else if (from === 'K') celsius = value - 273.15;

    if (to === 'C') return celsius;
    if (to === 'F') return (celsius * 9) / 5 + 32;
    return celsius + 273.15;
  }
  const table = UNIT_FACTORS[category];
  const f1 = table[from];
  const f2 = table[to];
  if (!f1 || !f2) throw new CalcError('Invalid unit selected.');
  return (value * f1) / f2;
}
