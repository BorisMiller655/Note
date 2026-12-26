// ============================================================
// Мини-калькулятор математических выражений (для заметок-графиков)
// Поддержка: + - * / ^ % !, скобки, функции, константы, переменная x
// Токенизация + рекурсивный спуск. Быстрый, без зависимостей.
// ============================================================

const FUNCS = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, exp: Math.exp,
  ln: Math.log, log: Math.log10, log2: Math.log2, log10: Math.log10,
  floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
  min: Math.min, max: Math.max, pow: Math.pow, atan2: Math.atan2, mod: (a, b) => a % b,
}
const CONSTS = { pi: Math.PI, e: Math.E, tau: Math.PI * 2, phi: (1 + Math.sqrt(5)) / 2 }

function tokenize(src) {
  const t = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    if (/\s/.test(ch)) { i++; continue }
    if (/[0-9.]/.test(ch)) {
      let j = i
      while (j < src.length && /[0-9._]/.test(src[j])) j++
      // экспонента: 1e-3
      if (src[j] === 'e' && /[0-9+-]/.test(src[j + 1] || '')) {
        j++
        if (/[+-]/.test(src[j])) j++
        while (j < src.length && /[0-9]/.test(src[j])) j++
      }
      t.push({ k: 'num', v: parseFloat(src.slice(i, j).replace(/_/g, '')) })
      i = j
      continue
    }
    if (/[a-zA-Zα-ωΑ-Ω_]/.test(ch)) {
      let j = i
      while (j < src.length && /[a-zA-Z0-9α-ωΑ-Ω_]/.test(src[j])) j++
      t.push({ k: 'id', v: src.slice(i, j).toLowerCase() })
      i = j
      continue
    }
    if (ch === '!') { t.push({ k: '!' }); i++; continue } // постфиксный факториал
    if ('+-*/^%(),;'.includes(ch)) { t.push({ k: ch }); i++; continue }
    // синонимы
    if (ch === '·' || ch === '∗') { t.push({ k: '*' }); i++; continue }
    if (ch === '√') { t.push({ k: 'id', v: 'sqrt' }); i++; continue }
    if (ch === 'π') { t.push({ k: 'id', v: 'pi' }); i++; continue }
    throw new Error('Неизвестный символ: ' + ch)
  }
  return t
}

export function compile(src) {
  const toks = tokenize(src)
  let pos = 0
  const peek = () => toks[pos]
  const eat = (k) => { if (!peek() || peek().k !== k) throw new Error('Ожидался "' + k + '"'); pos++ }

  // хвост степени: base ^ powerExpr (правоассоц)
  function powerTail(base) {
    if (peek() && peek().k === '^') {
      pos++
      const ex = powerExpr()
      return (x) => Math.pow(base(x), ex(x))
    }
    return base
  }

  // первичный токен (без унарных минусов — они обрабатываются в unary)
  function primary() {
    const tk = peek()
    if (!tk) throw new Error('Неожиданный конец выражения')
    if (tk.k === 'num') { pos++; return powerTail(() => tk.v) }
    if (tk.k === '(') { pos++; const inner = expr(); eat(')'); return powerTail(inner) }
    if (tk.k === 'id') {
      pos++
      const name = tk.v
      // явный вызов функции: f(...)
      if (peek() && peek().k === '(') {
        pos++
        const args = []
        if (peek() && peek().k === ')') { pos++ }
        else {
          for (;;) {
            args.push(expr())
            if (peek() && peek().k === ',') { pos++; continue }
            eat(')')
            break
          }
        }
        const fn = FUNCS[name]
        if (!fn) throw new Error('Неизвестная функция: ' + name)
        const call = (x) => fn(...args.map(a => a(x)))
        return powerTail(call)
      }
      // без скобок: константа, переменная x или функция от следующего аргумента: sin x, ln 2
      if (name in CONSTS) { const v = CONSTS[name]; return powerTail(() => v) }
      if (name === 'x') return powerTail((x) => x)
      const fn = FUNCS[name]
      if (fn) { const arg = atom(); const call = (x) => fn(arg(x)); return powerTail(call) }
      throw new Error('Неизвестный идентификатор: ' + name)
    }
    throw new Error('Лишний токен: ' + tk.k)
  }

  // унарные +/- перед атомом
  function atom() {
    if (peek() && peek().k === '-') { pos++; const v = atom(); return (x) => -v(x) }
    if (peek() && peek().k === '+') { pos++; return atom() }
    return primary()
  }

  // power (правоассоц): unary ^ power  — унарный минус связывается сильнее ^.
  // Отдельная функция, чтобы вызовы из primary (sin x^2) не зацикливались.
  function powerExpr() {
    const base = atom()
    if (peek() && peek().k === '^') {
      pos++
      const ex = powerExpr()
      return (x) => Math.pow(base(x), ex(x))
    }
    return base
  }

  // степенной уровень внутри primary-аргументов: atom (степень уже обработана в primary)
  function power() {
    return atom()
  }

  // postfix factorial
  function postfix() {
    let v = power()
    while (peek() && peek().k === '!') { pos++; const inner = v; v = (x) => fact(inner(x)) }
    return v
  }
  function fact(n) {
    if (n < 0 || !Number.isFinite(n)) return NaN
    n = Math.round(n)
    let r = 1
    for (let i = 2; i <= n; i++) r *= i
    return r
  }

  function mulDiv() {
    let left = postfix()
    while (peek() && (peek().k === '*' || peek().k === '/' || peek().k === '%')) {
      const op = peek().k
      pos++
      const right = postfix()
      const l = left
      left = op === '*' ? (x) => l(x) * right(x)
        : op === '/' ? (x) => l(x) / right(x)
        : (x) => l(x) % right(x)
    }
    // неявное умножение: 2x, 2(x+1), x sin(x) — но НЕ после числа (иначе '2 pi' станет аргументом pi-выражения некорректно для "3! 2" и т.п.)
    const nx = peek()
    if (nx && (nx.k === 'id' || nx.k === '(')) {
      const right = mulDiv()
      const l = left
      return (x) => l(x) * right(x)
    }
    return left
  }

  function expr() {
    let left = mulDiv()
    while (peek() && (peek().k === '+' || peek().k === '-')) {
      const op = peek().k
      pos++
      const right = mulDiv()
      const l = left
      left = op === '+' ? (x) => l(x) + right(x) : (x) => l(x) - right(x)
    }
    return left
  }

  const f = expr()
  if (pos < toks.length) throw new Error('Лишние символы в конце выражения')
  return f
}

export function evaluate(expr, x = 0) {
  return compile(expr)(x)
}
