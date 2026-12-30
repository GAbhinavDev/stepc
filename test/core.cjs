'use strict';
const assert = require('node:assert/strict');
const { compile, Machine } = require('../src/core.js');
function run(source, limit = 256) {
  const program = compile(source), machine = new Machine(program, limit), events = [];
  while (!machine.done()) events.push(machine.step());
  return { program, machine, events };
}
const shadow = run('int x = 1; { int x = 2; x = x + 3; } x = x + 1;');
assert.equal(shadow.program.symbols.length, 2);
assert.notEqual(shadow.program.symbols[0].scope, shadow.program.symbols[1].scope);
assert.deepEqual(shadow.machine.state().values, [2, null]);
assert.ok(shadow.events.some(e => e.op === 'STORE' && e.slot === 1));
const final = shadow.machine.state();
const count = shadow.events.length;
for (let i = 0; i < count; i++) assert.equal(shadow.machine.back(), true);
assert.equal(shadow.machine.back(), false);
while (!shadow.machine.done()) shadow.machine.step();
assert.deepEqual(shadow.machine.state(), final);
for (const ins of shadow.program.code) {
  assert.ok(ins.node >= 0 && ins.start >= 0 && ins.end > ins.start);
  assert.ok(ins.end <= shadow.program.source.length);
}
const short = run('int a = 0; int b = 7; int c = a && b;');
assert.deepEqual(short.machine.state().values, [0, 7, 0]);
assert.equal(short.events.some(e => e.op === 'LOAD' && e.slot === 1), false);
const shortOr = run('int a = 1; int b = 7; int c = a || b;');
assert.deepEqual(shortOr.machine.state().values, [1, 7, 1]);
assert.equal(shortOr.events.some(e => e.op === 'LOAD' && e.slot === 1), false);
const overflow = new Machine(compile('int x = 2147483647 + 1;'));
while (overflow.program.code[overflow.state().pc].op !== 'ADD') overflow.step();
const beforeError = overflow.state(), depth = overflow.history.length;
assert.throws(() => overflow.step(), /overflow/);
assert.deepEqual(overflow.state(), beforeError);
assert.equal(overflow.history.length, depth);
const self = new Machine(compile('int x = x;'));
assert.throws(() => self.step(), /uninitialized/);
assert.deepEqual(self.state(), { pc: 0, stack: [], values: [null] });
assert.throws(() => compile('int x = 1 / 2;'), /unexpected character/);
const bounded = run('int x = 1; x = x + 2; x = x + 3;', 2);
assert.equal(bounded.machine.back(), true);
assert.equal(bounded.machine.back(), true);
assert.equal(bounded.machine.back(), false);
assert.throws(() => compile('int x = 1 x = 2;'), /expected ';'/);
assert.throws(() => compile('int x = y;'), /unknown variable 'y'/);
assert.throws(() => compile('int x = 1; int x = 2;'), /duplicate variable 'x'/);
let seed = 0x5eed1234;
function random() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; }
for (let i = 0; i < 1000; i++) {
  const a = random() % 1000, b = random() % 1000, c = random() % 1000;
  const source = `int a = ${a}; int b = ${b}; int c = (a + b < ${c}) || (a && b);`;
  const actual = run(source).machine.state().values;
  const expected = [a, b, (a + b < c || (a !== 0 && b !== 0)) ? 1 : 0];
  assert.deepEqual(actual, expected, `case ${i}: ${source}`);
}
console.log('PASS scopes, source maps, short circuit, reverse/replay, history bound, diagnostics and 1000 seeded programs');
