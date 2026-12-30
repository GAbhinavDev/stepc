'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { compile, Machine } = require('../src/core.js');
let seed = 0x6d2b79f5;
function random() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; }
function tree(depth) {
  if (!depth || random() % 4 === 0) {
    const choice = random() % 3; return choice === 0 ? 'a' : choice === 1 ? 'b' : random() % 20;
  }
  return [['+', '<', '&&', '||'][random() % 4], tree(depth - 1), tree(depth - 1)];
}
function render(n) { return Array.isArray(n) ? `(${render(n[1])} ${n[0]} ${render(n[2])})` : String(n); }
function model(n, a, b) {
  if (!Array.isArray(n)) return n === 'a' ? a : n === 'b' ? b : n;
  const left = model(n[1], a, b);
  if (n[0] === '&&' && left === 0) return 0;
  if (n[0] === '||' && left !== 0) return 1;
  const right = model(n[2], a, b);
  if (n[0] === '+') return left + right;
  if (n[0] === '<') return left < right ? 1 : 0;
  return right !== 0 ? 1 : 0;
}
function source(n, a, b) { return `int a = ${a}; int b = ${b}; int result = ${render(n)};`; }
function vm(n, a, b) {
  const p = compile(source(n, a, b)), m = new Machine(p, 0);
  while (!m.done()) m.step();
  return m.state().values[2];
}
function shrink(n, fails) {
  if (!Array.isArray(n)) return n;
  for (const candidate of [n[1], n[2], 0, 1]) if (fails(candidate)) return shrink(candidate, fails);
  const left = shrink(n[1], c => fails([n[0], c, n[2]]));
  const right = shrink(n[2], c => fails([n[0], left, c]));
  return [n[0], left, right];
}
assert.deepEqual(shrink(['+', ['+', 'a', 0], 'b'], n => model(n, 3, 4) === 7), ['+', 'a', 'b']);
const cases = Array.from({ length: 1000 }, () => ({ a: random() % 20, b: random() % 20, n: tree(4) }));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepc-reference-'));
try {
  const c = '#include <stdio.h>\nint main(void) {\n' + cases.map(x => `{ ${source(x.n, x.a, x.b)} printf("%d\\n", result); }`).join('\n') + '\nreturn 0;\n}\n';
  fs.writeFileSync(path.join(dir, 'cases.c'), c);
  execFileSync('clang', ['-std=c11', '-O0', path.join(dir, 'cases.c'), '-o', path.join(dir, 'cases')], { stdio: 'pipe' });
  const native = execFileSync(path.join(dir, 'cases'), { encoding: 'utf8' }).trim().split('\n').map(Number);
  assert.equal(native.length, cases.length);
  function nativeOne(n, a, b) {
    const one = '#include <stdio.h>' + String.fromCharCode(10) + 'int main(void) { ' + source(n, a, b) + ' printf("%d", result); return 0; }';
    fs.writeFileSync(path.join(dir, 'one.c'), one);
    execFileSync('clang', ['-std=c11', '-O0', path.join(dir, 'one.c'), '-o', path.join(dir, 'one')], { stdio: 'pipe' });
    return Number(execFileSync(path.join(dir, 'one'), { encoding: 'utf8' }).trim());
  }
  assert.equal(nativeOne(['+', 'a', 'b'], 3, 4), 7);
  cases.forEach((x, i) => {
    const expected = model(x.n, x.a, x.b), actual = vm(x.n, x.a, x.b);
    if (actual !== expected) {
      const small = shrink(x.n, n => vm(n, x.a, x.b) !== model(n, x.a, x.b));
      throw new Error(`VM mismatch case ${i}: ${source(small, x.a, x.b)}`);
    }
    if (native[i] !== expected) {
      const small = shrink(x.n, n => nativeOne(n, x.a, x.b) !== model(n, x.a, x.b));
      throw new Error(`native mismatch case ${i}: ${source(small, x.a, x.b)}`);
    }
  });
  console.log('PASS 1000 seeded safe expression trees against independent model and native clang reference');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
