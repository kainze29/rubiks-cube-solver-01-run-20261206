// Rubik's Cube solver: Kociemba two-phase (own implementation, written from scratch)
// over a portfolio of 3 axes x {forward, inverse}, keeping the shortest verified
// solution per cube. Search counts nodes only, never the clock, so two runs write
// identical bytes. No network, no installs.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as S from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
// Node budget per portfolio configuration (3 axes x forward/inverse = 6 configs).
// 10M nodes/config: ~600M nodes for 10 cubes, ~25 s on this VM, under the 60 s wall.
const NODES_PER_CONFIG = 10_000_000;
const MAX_LENGTH = 22;

function solveCube(state) {
  const axes = S.axisRotations();
  const inv = S.invertState(state);
  let best = null;
  for (const rot of axes) {
    for (const [st, isInv] of [[state, false], [inv, true]]) {
      const rs = S.rotateState(st, rot);
      if (!rs) continue;
      const r = S.solve(rs, { maxLength: MAX_LENGTH, nodes: NODES_PER_CONFIG, first: false });
      if (!r.moves) continue;
      let moves = S.unrotateMoves(r.moves, rot);
      if (isInv) moves = S.invertMoves(moves);
      if (!best || moves.length < best.length) best = moves;
      if (best.length <= 15) return best; // at par or better, stop early
    }
  }
  return best;
}

S.initTables();
for (const id of readdirSync(I).sort()) {
  const text = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const state = S.fromFacelets(text);
  if (!state) throw new Error(`${id}/cube.txt names no cube`);
  const moves = solveCube(state);
  if (!moves) throw new Error(`${id}: no solution found`);
  // Verify by replay before writing.
  const chk = S.cloneState(state);
  S.applyMoves(chk, moves);
  if (!S.isSolved(chk)) throw new Error(`${id}: solution does not solve`);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(S.moveName).join(' ') + '\n');
}
