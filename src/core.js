'use strict';
// A deliberately small C-like language, not a C compiler.
function compile(source) {
  if (typeof source !== 'string' || source.length > 10000) throw new Error('source must be at most 10000 characters');
  const tokens = [], re = /\s+|[A-Za-z_][A-Za-z_0-9]*|[0-9]+|&&|\|\||[{}();=+<]/y;
  let pos = 0;
  while (pos < source.length) {
    re.lastIndex = pos;
    const m = re.exec(source);
    if (!m) throw new Error(`unexpected character at ${pos}`);
    const start = pos; pos = re.lastIndex;
    if (!/^\s/.test(m[0])) tokens.push({ text: m[0], start, end: pos });
  }
  tokens.push({ text: '<eof>', start: pos, end: pos });
  let at = 0, nextId = 0;
  const nodes = [];
  function node(type, start, end, extra = {}) {
    const n = { id: nextId++, type, start, end, ...extra }; nodes.push(n); return n;
  }
  function peek() { return tokens[at]; }
  function take(text) {
    const t = peek();
    if (t.text !== text) throw new Error(`expected '${text}' at ${t.start}, found '${t.text}'`);
    at++; return t;
  }
  function identifier() {
    const t = peek();
    if (!/^[A-Za-z_][A-Za-z_0-9]*$/.test(t.text) || t.text === 'int') throw new Error(`expected identifier at ${t.start}`);
    at++; return t;
  }
  function primary() {
    const t = peek();
    if (t.text === '(') { take('('); const e = expression(); take(')'); return e; }
    if (/^[0-9]+$/.test(t.text)) {
      at++; const value = Number(t.text);
      if (!Number.isInteger(value) || value > 2147483647) throw new Error(`integer out of range at ${t.start}`);
      return node('literal', t.start, t.end, { value });
    }
    const id = identifier(); return node('reference', id.start, id.end, { name: id.text });
  }
  function binary(sub, ops) {
    let left = sub();
    while (ops.includes(peek().text)) {
      const op = tokens[at++].text, right = sub();
      left = node('binary', left.start, right.end, { op, left, right });
    }
    return left;
  }
  function add() { return binary(primary, ['+']); }
  function less() { return binary(add, ['<']); }
  function and() { return binary(less, ['&&']); }
  function expression() { return binary(and, ['||']); }
  function statement() {
    if (peek().text === '{') {
      const start = take('{').start, body = [];
      while (peek().text !== '}' && peek().text !== '<eof>') body.push(statement());
      const end = take('}').end; return node('block', start, end, { body });
    }
    if (peek().text === 'int') {
      const start = take('int').start, id = identifier(); take('=');
      const value = expression(), end = take(';').end;
      return node('declare', start, end, { name: id.text, value });
    }
    const id = identifier(); take('='); const value = expression(), end = take(';').end;
    return node('assign', id.start, end, { name: id.text, value });
  }
  const body = [];
  while (peek().text !== '<eof>') body.push(statement());
  const symbols = [], code = [], scopes = [{ id: 0, names: new Map(), slots: [] }];
  let nextScope = 1;
  function lookup(name, n) {
    for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].names.has(name)) return scopes[i].names.get(name);
    throw new Error(`unknown variable '${name}' at ${n.start}`);
  }
  function emit(op, n, extra = {}) {
    const i = code.length; code.push({ op, node: n.id, start: n.start, end: n.end, ...extra }); return i;
  }
  function expr(n) {
    if (n.type === 'literal') { emit('PUSH', n, { value: n.value }); return; }
    if (n.type === 'reference') { emit('LOAD', n, { slot: lookup(n.name, n) }); return; }
    expr(n.left);
    if (n.op === '&&' || n.op === '||') {
      const jump = emit(n.op === '&&' ? 'JZ' : 'JNZ', n, { target: -1 });
      expr(n.right); emit('BOOL', n);
      const end = emit('JMP', n, { target: -1 });
      code[jump].target = code.length;
      emit('PUSH', n, { value: n.op === '&&' ? 0 : 1 });
      code[end].target = code.length;
    } else {
      expr(n.right); emit(n.op === '+' ? 'ADD' : 'LT', n);
    }
  }
  function stmt(n) {
    if (n.type === 'block') {
      const scope = { id: nextScope++, names: new Map(), slots: [] }; scopes.push(scope);
      n.body.forEach(stmt);
      for (const slot of scope.slots) emit('CLEAR', n, { slot });
      scopes.pop(); return;
    }
    if (n.type === 'declare') {
      const scope = scopes[scopes.length - 1];
      if (scope.names.has(n.name)) throw new Error(`duplicate variable '${n.name}' at ${n.start}`);
      const slot = symbols.length;
      symbols.push({ slot, name: n.name, scope: scope.id, node: n.id });
      scope.names.set(n.name, slot); scope.slots.push(slot);
      expr(n.value); emit('STORE', n, { slot }); return;
    }
    const slot = lookup(n.name, n); expr(n.value); emit('STORE', n, { slot });
  }
  body.forEach(stmt);
  return { source, nodes, body, symbols, code };
}
class Machine {
  constructor(program, limit = 256) {
    if (!Number.isInteger(limit) || limit < 0 || limit > 4096) throw new Error('history limit must be 0..4096');
    this.program = program; this.limit = limit; this.history = []; this.discarded = 0;
    this.current = { pc: 0, stack: [], values: program.symbols.map(() => null) };
  }
  state() { return { pc: this.current.pc, stack: [...this.current.stack], values: [...this.current.values] }; }
  done() { return this.current.pc === this.program.code.length; }
  step() {
    if (this.done()) return null;
    const before = this.state(), next = this.state(), ins = this.program.code[next.pc++];
    if (!ins) throw new Error('invalid program counter');
    const pop = () => { if (!next.stack.length) throw new Error('stack underflow'); return next.stack.pop(); };
    switch (ins.op) {
      case 'PUSH': next.stack.push(ins.value); break;
      case 'LOAD': {
        const value = next.values[ins.slot];
        if (value === null || value === undefined) throw new Error(`uninitialized slot ${ins.slot}`);
        next.stack.push(value); break;
      }
      case 'STORE': next.values[ins.slot] = pop(); break;
      case 'CLEAR': next.values[ins.slot] = null; break;
      case 'BOOL': next.stack.push(pop() === 0 ? 0 : 1); break;
      case 'JZ': if (pop() === 0) next.pc = ins.target; break;
      case 'JNZ': if (pop() !== 0) next.pc = ins.target; break;
      case 'JMP': next.pc = ins.target; break;
      case 'LT': { const b = pop(), a = pop(); next.stack.push(a < b ? 1 : 0); break; }
      case 'ADD': {
        const b = pop(), a = pop(), sum = a + b;
        if (sum < -2147483648 || sum > 2147483647) throw new Error('integer overflow');
        next.stack.push(sum); break;
      }
      default: throw new Error(`unknown instruction ${ins.op}`);
    }
    if (this.limit > 0) {
      if (this.history.length === this.limit) { this.history.shift(); this.discarded++; }
      this.history.push(before);
    } else this.discarded++;
    this.current = next;
    return { offset: before.pc, ...ins };
  }
  back() {
    if (!this.history.length) return false;
    this.current = this.history.pop(); return true;
  }
}
const StepC = { compile, Machine };
if (typeof module !== 'undefined' && module.exports) module.exports = StepC;
if (typeof globalThis !== 'undefined') globalThis.StepC = StepC;
