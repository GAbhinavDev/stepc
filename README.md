# StepC — bounded stepping prototype

This local prototype compiles a deliberately small C-like language to a stack-machine instruction array. It is **not** a C compiler and does not claim full C compatibility. Source offsets are UTF-16 indices into the input; each instruction carries a syntax-node ID and span. Scope IDs and slots distinguish shadowed names.

Supported: `int name = expression;`, assignment, nested blocks, nonnegative decimal integer literals, names, parentheses, `+`, `<`, `&&` and `||`. Conditions produce 0 or 1 with short-circuit evaluation. Reads before initialization and signed 32-bit addition overflow stop the step without changing machine state. There are no loops, functions, pointers, I/O, comments or arbitrary C. The input is limited to 10,000 UTF-16 code units; this is not a security sandbox.

`Machine` snapshots PC, operand stack and slots before each successful instruction. `back()` restores one snapshot; re-execution is deterministic for this language. History is bounded to a caller-specified 0–4096 snapshots (default 256); discarded snapshots cannot be recovered. A block clears its slots on exit. The machine exposes the instruction offset and node/span for each step.

## Test

Requires Node.js. Run `sh run`. Tests cover scope shadowing, source spans, both short-circuit paths, failed-step atomicity, diagnostics, bounded history, reversing and replaying, plus 1,000 reproducibly seeded instances of one safe expression template against independent arithmetic expectations. This is not broad language conformance. A second suite generates 1,000 bounded expression trees (seed 0x6d2b79f5), compares the VM with an independent evaluator and a native clang-compiled C reference, and attempts subtree reduction on mismatches. The generated inputs are side-effect-free and additions stay in range. This is a reference comparison, not a native build of StepC. `sh run` now also requires clang. A native or WebAssembly build of StepC is not yet implemented.

## Local interface

Open `docs/index.html` in a browser. Compile the examples or edit the supported grammar; step, reverse, run or pause. The source highlight and lists show node IDs and instruction offsets; scope and slot IDs distinguish same-named variables. The UI keeps 64 snapshots and displays evictions. The invalid example has a missing semicolon and a correction button. It makes no network requests. `test/ui.cjs` exercises controls with a DOM double, not a full browser or accessibility audit.
