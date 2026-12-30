'use strict';
const byId = id => document.getElementById(id);
const examples = {
  shadow: 'int x = 1;\n{\n  int x = 2;\n  x = x + 3;\n}\nx = x + 1;',
  short: 'int gate = 0;\nint cost = 7;\nint answer = gate && cost;',
  invalid: 'int x = 1\nx = x + 1;'
};
const correction = 'int x = 1;\nx = x + 1;';
let program = null, machine = null, timer = null, last = null, dirty = false;
function stop() { if (timer !== null) clearInterval(timer); timer = null; }
function compileNow() {
  stop(); last = null; dirty = false;
  try {
    program = StepC.compile(byId('source').value); machine = new StepC.Machine(program, 64);
    byId('diagnostic').textContent = 'Compiled. Ready to step.';
  } catch (e) {
    program = null; machine = null;
    byId('diagnostic').textContent = 'Diagnostic: ' + e.message;
  }
  render();
}
function slotValue(v) { return v === null ? 'not live / uninitialized' : String(v); }
function changed(before, after) {
  const parts = [];
  program.symbols.forEach(s => {
    if (before.values[s.slot] !== after.values[s.slot])
      parts.push(s.name + ' [scope ' + s.scope + ', slot ' + s.slot + ']: ' + slotValue(before.values[s.slot]) + ' → ' + slotValue(after.values[s.slot]));
  });
  return parts.length ? parts.join('; ') : 'No slot changed';
}
function forward() {
  if (!machine || dirty || machine.done()) { stop(); render(); return; }
  const before = machine.state();
  try {
    const ins = machine.step(), after = machine.state();
    last = { ins, message: 'Executed #' + ins.offset + ' ' + instruction(ins) + ' · ' + changed(before, after) };
    byId('diagnostic').textContent = 'Compiled. ' + (machine.done() ? 'Program finished.' : 'Ready to step.');
  } catch (e) { stop(); byId('diagnostic').textContent = 'Runtime diagnostic: ' + e.message; }
  if (machine.done()) stop();
  render();
}
function backward() {
  if (!machine || dirty) return;
  stop(); const before = machine.state();
  if (machine.back()) {
    const after = machine.state(), ins = { offset: after.pc, ...program.code[after.pc] };
    last = { ins, message: 'Undid #' + ins.offset + ' ' + instruction(ins) + ' · ' + changed(before, after) };
    byId('diagnostic').textContent = 'Restored the state before this instruction.';
  }
  render();
}
function instruction(ins) {
  const arg = ins.slot !== undefined ? ' slot ' + ins.slot : ins.value !== undefined ? ' ' + ins.value : ins.target !== undefined ? ' → ' + ins.target : '';
  return ins.op + arg;
}
function render() {
  const ready = !!machine && !dirty;
  byId('step').disabled = !ready || machine.done() || timer !== null;
  byId('run').disabled = !ready || machine.done() || timer !== null;
  byId('back').disabled = !ready || !machine.history.length || timer !== null;
  byId('pause').disabled = timer === null;
  byId('action').textContent = last ? last.message + ' · node #' + last.ins.node + ' [' + last.ins.start + ', ' + last.ins.end + ')' : 'No instruction executed yet';
  byId('history').textContent = ready ? 'PC ' + machine.state().pc + ' / ' + program.code.length + ' · ' + machine.history.length + ' of 64 snapshots available · ' + machine.discarded + ' evicted' : 'Compile a valid program to start';
  const view = byId('highlight'); view.replaceChildren();
  if (ready) {
    const ins = last ? last.ins : program.code[machine.state().pc];
    if (ins) {
      view.append(document.createTextNode(program.source.slice(0, ins.start)));
      const mark = document.createElement('mark'); mark.textContent = program.source.slice(ins.start, ins.end); view.append(mark);
      view.append(document.createTextNode(program.source.slice(ins.end)));
    } else view.textContent = program.source;
  }
  const slots = byId('slots'); slots.replaceChildren();
  if (ready) program.symbols.forEach(s => {
    const row = document.createElement('div'); row.className = 'slot';
    const name = document.createElement('strong'); name.textContent = s.name + ' · scope ' + s.scope + ' / slot ' + s.slot;
    const value = document.createElement('span'); value.textContent = slotValue(machine.state().values[s.slot]);
    row.append(name, value); slots.append(row);
  });
  byId('stack').textContent = ready ? 'Operand stack: [' + machine.state().stack.join(', ') + ']' : '';
  const code = byId('code'), nodes = byId('nodes'); code.replaceChildren(); nodes.replaceChildren();
  if (ready) {
    program.code.forEach((ins, i) => {
      const li = document.createElement('li');
      li.textContent = '#' + i + '  ' + instruction(ins) + '  · node #' + ins.node + ' [' + ins.start + ', ' + ins.end + ')';
      if (i === machine.state().pc) li.className = 'next';
      if (last && i === last.ins.offset) li.className += ' last';
      code.append(li);
    });
    program.nodes.forEach(n => {
      const li = document.createElement('li'); li.textContent = '#' + n.id + ' ' + n.type + ' [' + n.start + ', ' + n.end + ')  ' + program.source.slice(n.start, n.end).replace(/\s+/g, ' ');
      if (last && n.id === last.ins.node) li.className = 'last';
      nodes.append(li);
    });
  }
}
byId('compile').addEventListener('click', compileNow);
byId('step').addEventListener('click', forward);
byId('back').addEventListener('click', backward);
byId('run').addEventListener('click', () => { if (machine && !dirty && !machine.done() && timer === null) { timer = setInterval(forward, 350); render(); } });
byId('pause').addEventListener('click', () => { stop(); render(); });
byId('source').addEventListener('input', () => { stop(); dirty = true; last = null; byId('diagnostic').textContent = 'Source changed. Compile to reset.'; render(); });
byId('example').addEventListener('change', () => { byId('source').value = examples[byId('example').value]; compileNow(); });
byId('correct').addEventListener('click', () => { byId('source').value = correction; compileNow(); });
byId('source').value = examples.shadow;
compileNow();
