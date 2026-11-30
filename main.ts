// Entry: node /bot/main.ts. Solves every cube in /input (or
// MAKEFUN_INPUT_DIR) and writes /output/<id>/solution.txt (or
// MAKEFUN_OUTPUT_DIR). One fixed node budget per cube, counted, never the
// clock, so two runs write identical bytes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName, solveCube } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
// Fixed work per cube (search nodes across its six views). Deterministic:
// the same input always yields the same output bytes.
const PER_CUBE_NODES = 8000000;

for (const id of readdirSync(I).sort()) {
  const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const moves = solveCube(cube, PER_CUBE_NODES);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
}
