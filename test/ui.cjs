'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
class Element {
  constructor() { this.children = []; this.listeners = {}; this.textContent = ''; this.value = ''; this.disabled = false; this.className = ''; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = [...items]; this.textContent = ''; }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  emit(type) { if (!this.disabled && this.listeners[type]) this.listeners[type](); }
}
const ids = Object.fromEntries(['source','example','compile','correct','diagnostic','back','step','run','pause','action','history','highlight','slots','stack','code','nodes'].map(id => [id, new Element()]));
const document = { getElementById: id => ids[id], createElement: () => new Element(), createTextNode: text => ({ textContent: text }) };
let tick = null;
const context = vm.createContext({ document, setInterval: fn => { tick = fn; return 1; }, clearInterval: () => { tick = null; } });
vm.runInContext(fs.readFileSync('src/core.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('docs/app.js', 'utf8'), context);
assert.match(ids.diagnostic.textContent, /Compiled/);
assert.equal(ids.slots.children.length, 2);
assert.match(ids.slots.children[0].children[0].textContent, /scope 0/);
assert.match(ids.slots.children[1].children[0].textContent, /scope 1/);
assert.ok(ids.code.children.length > 0 && ids.nodes.children.length > 0);
ids.step.emit('click');
assert.match(ids.action.textContent, /Executed #0 PUSH/);
assert.match(ids.history.textContent, /PC 1/);
ids.step.emit('click');
assert.match(ids.action.textContent, /STORE.*slot 0/);
assert.equal(ids.slots.children[0].children[1].textContent, '1');
ids.back.emit('click');
assert.match(ids.action.textContent, /Undid #1 STORE/);
assert.match(ids.slots.children[0].children[1].textContent, /uninitialized/);
ids.step.emit('click');
assert.equal(ids.slots.children[0].children[1].textContent, '1');
ids.source.value = 'int x = 9;'; ids.source.emit('input');
assert.equal(ids.step.disabled, true);
ids.example.value = 'invalid'; ids.example.emit('change');
assert.match(ids.diagnostic.textContent, /expected ';'/);
assert.equal(ids.step.disabled, true);
ids.correct.emit('click');
assert.match(ids.diagnostic.textContent, /Compiled/);
ids.run.emit('click');
assert.equal(ids.pause.disabled, false);
tick();
assert.match(ids.action.textContent, /Executed #0/);
ids.pause.emit('click');
assert.equal(tick, null);
assert.equal(ids.step.disabled, false);
ids.example.value = 'short'; ids.example.emit('change');
const actions = [];
while (!ids.step.disabled) { ids.step.emit('click'); actions.push(ids.action.textContent); }
assert.equal(ids.slots.children[2].children[1].textContent, '0');
assert.equal(actions.some(a => /LOAD.*slot 0/.test(a)), true);
assert.equal(actions.some(a => /LOAD.*slot 1/.test(a)), false);
assert.match(ids.diagnostic.textContent, /finished/);
console.log('PASS UI controls, reverse, source edits, diagnostic, correction, pause and short circuit (DOM double)');
