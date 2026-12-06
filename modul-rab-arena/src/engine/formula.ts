/**
 * Parser rumus kecil tanpa eval/Function. Mendukung + - * / ( ), persen,
 * variabel, serta min, max, round, ceil, floor. Semua penolakan eksplisit.
 */
const ALLOWED_FUNCTIONS = new Set(["min", "max", "round", "ceil", "floor", "abs"]);
const MAX_AST_CACHE = 512;

type Token =
  | { type: "number"; value: number }
  | { type: "ident"; value: string }
  | { type: "op"; value: string }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" };

type Evaluator = (vars: Record<string, number>) => number;

export class FormulaError extends Error {}

const astCache = new Map<string, Evaluator>();

function tokenize(source: string): Token[] {
  if (source.length > 300) throw new FormulaError("Rumus terlalu panjang (maksimum 300 karakter).");
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const char = source[i];
    if (char === " " || char === "\t" || char === "\n" || char === "\r") {
      i++;
      continue;
    }
    if ((char >= "0" && char <= "9") || char === ".") {
      let raw = "";
      let dots = 0;
      while (i < source.length) {
        const ch = source[i];
        if (ch >= "0" && ch <= "9") { raw += ch; i++; }
        else if (ch === ".") { dots++; raw += ch; i++; }
        else break;
      }
      if (dots > 1 || raw === ".") throw new FormulaError(`Angka tidak valid: ${raw}`);
      tokens.push({ type: "number", value: Number(raw) });
      continue;
    }
    if ((char >= "a" && char <= "z") || (char >= "A" && char <= "Z") || char === "_") {
      let raw = "";
      while (i < source.length) {
        const ch = source[i];
        if (
          (ch >= "a" && ch <= "z") ||
          (ch >= "A" && ch <= "Z") ||
          (ch >= "0" && ch <= "9") ||
          ch === "_"
        ) {
          raw += ch;
          i++;
        } else break;
      }
      tokens.push({ type: "ident", value: raw });
      continue;
    }
    if (char === "+" || char === "-" || char === "*" || char === "/") {
      tokens.push({ type: "op", value: char });
      i++;
      continue;
    }
    if (char === "(") {
      tokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (char === ")") {
      tokens.push({ type: "rparen" });
      i++;
      continue;
    }
    if (char === ",") {
      tokens.push({ type: "comma" });
      i++;
      continue;
    }
    throw new FormulaError(`Karakter tidak diizinkan: ${char}`);
  }
  return tokens;
}

function compileFormula(formula: string): Evaluator {
  const cached = astCache.get(formula);
  if (cached) return cached;
  if (!formula.trim()) throw new FormulaError("Rumus kosong.");
  const tokens = tokenize(formula);
  let pos = 0;
  let depth = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): Evaluator => {
    let left = parseTerm();
    while (peek()?.type === "op" && ((peek() as { value: string }).value === "+" || (peek() as { value: string }).value === "-")) {
      const op = (consume() as { value: string }).value;
      const right = parseTerm();
      const prev = left;
      left = op === "+" ? (vars) => prev(vars) + right(vars) : (vars) => prev(vars) - right(vars);
    }
    return left;
  };

  const parseTerm = (): Evaluator => {
    let left = parseUnary();
    while (peek()?.type === "op" && ((peek() as { value: string }).value === "*" || (peek() as { value: string }).value === "/")) {
      const op = (consume() as { value: string }).value;
      const right = parseUnary();
      const prev = left;
      if (op === "*") {
        left = (vars) => prev(vars) * right(vars);
      } else {
        left = (vars) => {
          const rhs = right(vars);
          if (rhs === 0) throw new FormulaError("Pembagian dengan nol.");
          return prev(vars) / rhs;
        };
      }
    }
    return left;
  };

  const parseUnary = (): Evaluator => {
    if (peek()?.type === "op") {
      const op = (consume() as { value: string }).value;
      if (op === "-") {
        const inner = parseUnary();
        return (vars) => -inner(vars);
      }
      if (op === "+") return parseUnary();
      throw new FormulaError(`Operator tidak valid: ${op}`);
    }
    return parsePrimary();
  };

  const parsePrimary = (): Evaluator => {
    const token = consume();
    if (!token) throw new FormulaError("Rumus belum lengkap.");
    if (token.type === "number") {
      const v = token.value;
      return () => v;
    }
    if (token.type === "lparen") {
      depth++;
      if (depth > 24) throw new FormulaError("Rumus terlalu bertingkat.");
      const inner = parseExpr();
      const close = consume();
      depth--;
      if (!close || close.type !== "rparen") throw new FormulaError("Kurung tutup belum ada.");
      return inner;
    }
    if (token.type === "ident") {
      if (peek()?.type === "lparen") {
        const fn = token.value.toLowerCase();
        if (!ALLOWED_FUNCTIONS.has(fn)) throw new FormulaError(`Fungsi tidak diizinkan: ${token.value}`);
        consume();
        const argFns: Evaluator[] = [];
        if (peek()?.type !== "rparen") {
          argFns.push(parseExpr());
          while (peek()?.type === "comma") {
            consume();
            argFns.push(parseExpr());
          }
        }
        if (!peek() || consume()?.type !== "rparen") throw new FormulaError("Kurung fungsi belum ditutup.");
        if (fn === "min") return (vars) => Math.min(...argFns.map((f) => f(vars)));
        if (fn === "max") return (vars) => Math.max(...argFns.map((f) => f(vars)));
        const first = argFns[0];
        if (!first) {
          if (fn === "round") return () => Math.round(0);
          if (fn === "ceil") return () => Math.ceil(0);
          if (fn === "floor") return () => Math.floor(0);
          return () => Math.abs(0);
        }
        if (fn === "round") return (vars) => Math.round(first(vars));
        if (fn === "ceil") return (vars) => Math.ceil(first(vars));
        if (fn === "floor") return (vars) => Math.floor(first(vars));
        return (vars) => Math.abs(first(vars));
      }
      const name = token.value;
      return (vars) => {
        if (!Object.prototype.hasOwnProperty.call(vars, name)) throw new FormulaError(`Variabel tidak dikenal: ${name}`);
        return vars[name];
      };
    }
    throw new FormulaError("Urutan rumus tidak valid.");
  };

  const evaluator = parseExpr();
  if (pos !== tokens.length) throw new FormulaError("Ada bagian rumus yang belum dipakai.");
  if (astCache.size >= MAX_AST_CACHE) {
    const oldest = astCache.keys().next().value;
    if (oldest !== undefined) astCache.delete(oldest);
  }
  astCache.set(formula, evaluator);
  return evaluator;
}

export function evaluateFormula(formula: string, vars: Record<string, number> = {}): number {
  const evaluator = compileFormula(formula);
  const result = evaluator(vars);
  if (!Number.isFinite(result)) throw new FormulaError("Hasil rumus bukan angka finite.");
  return result;
}

export function previewFormula(formula: string, vars: Record<string, number>) {
  try {
    const value = evaluateFormula(formula, vars);
    return { ok: true as const, value: Math.round(value * 100) / 100 };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Rumus tidak valid." };
  }
}
