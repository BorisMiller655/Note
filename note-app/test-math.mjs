// Тесты парсера математики: node --input-type=module < этот файл или node test-math.mjs
import { compile } from './src/lib/math.js'

const tests = [
  ['sin(pi/2)', 0, 1],
  ['x^3 - 3*x', 2, 2],
  ['2x', 3, 6],
  ['sqrt(16) + e^0', 0, 5],
  ['3!', 0, 6],
  ['101 + sin(x)/2', Math.PI / 2, 101.5],
  ['abs(-4)*log(100)', 0, 8],
  ['2(x+1)', 4, 10],
  ['e^(-x^2)', 1, Math.exp(-1)],
  ['-x^2', 3, -9],
  ['pi', 0, Math.PI],
  ['sin x', Math.PI / 2, 1],   // функция без скобок
  ['ln(e)', 0, 1],
  ['max(2,5)', 0, 5],
  ['x', 7, 7],
]

let ok = true
for (const [expr, x, exp] of tests) {
  let v, err = null
  try { v = compile(expr)(x) } catch (e) { err = e.message }
  const pass = !err && Math.abs(v - exp) < 1e-9
  if (!pass) ok = false
  console.log(`${pass ? 'OK  ' : 'FAIL'}  ${expr} @x=${x} => ${err || v}`)
}
console.log(ok ? 'ALL PASS' : 'FAILURES')
process.exit(ok ? 0 : 1)
