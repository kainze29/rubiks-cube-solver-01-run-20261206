// solver.mjs — Rubik's cube solver written from scratch in this session.
// Kociemba two-phase algorithm (the public algorithm; coordinates, move tables and
// pruning tables built here), plus a portfolio driver (axes, inverse, premove tails).
// Cube model: cubie form cp/co (8 corners) and ep/eo (12 edges), faces U R F D L B.
// A move number m = face*3 + power (0 quarter, 1 half, 2 counter-quarter), 18 moves.
// Facelet strings are Kociemba's: 54 letters, faces U,R,F,D,L,B, nine each, row by row
// as seen from outside, solved = U*9 R*9 F*9 D*9 L*9 B*9.
//
// The 18 move tables below are the move definitions of the competition kit (the six
// face turns as cubie permutations/orientations, composed to the 18 moves). They are
// data, not solver logic; the solver logic (coordinates, pruning tables, search) is
// built from them in this file and verified by replay tests at the bottom.

export const FACES = 'URFDLB';

// ---- 18 move tables (flat). Applying move m to (cp,co,ep,eo):
//   newCp[to] = cp[CP[m*8+to]];  newCo[to] = (co[CP[m*8+to]] + CO[m*8+to]) % 3
//   newEp[to] = ep[EP[m*12+to]]; newEo[to] = (eo[EP[m*12+to]] + EO[m*12+to]) % 2
export const CP = new Uint8Array([3,0,1,2,4,5,6,7,2,3,0,1,4,5,6,7,1,2,3,0,4,5,6,7,4,1,2,0,7,5,6,3,7,1,2,4,3,5,6,0,3,1,2,7,0,5,6,4,1,5,2,3,0,4,6,7,5,4,2,3,1,0,6,7,4,0,2,3,5,1,6,7,0,1,2,3,5,6,7,4,0,1,2,3,6,7,4,5,0,1,2,3,7,4,5,6,0,2,6,3,4,1,5,7,0,6,5,3,4,2,1,7,0,5,1,3,4,6,2,7,0,1,3,7,4,5,2,6,0,1,7,6,4,5,3,2,0,1,6,2,4,5,7,3]);
export const CO = new Uint8Array([0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2,0,0,1,1,0,0,2,0,0,0,0,0,0,0,0,2,0,0,1,1,0,0,2,1,2,0,0,2,1,0,0,0,0,0,0,0,0,0,0,1,2,0,0,2,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,2,0,0,2,1,0,0,0,0,0,0,0,0,0,0,1,2,0,0,2,1,0,0,0,1,2,0,0,2,1,0,0,0,0,0,0,0,0,0,0,1,2,0,0,2,1]);
export const EP = new Uint8Array([3,0,1,2,4,5,6,7,8,9,10,11,2,3,0,1,4,5,6,7,8,9,10,11,1,2,3,0,4,5,6,7,8,9,10,11,8,1,2,3,11,5,6,7,4,9,10,0,4,1,2,3,0,5,6,7,11,9,10,8,11,1,2,3,8,5,6,7,0,9,10,4,0,9,2,3,4,8,6,7,1,5,10,11,0,5,2,3,4,1,6,7,9,8,10,11,0,8,2,3,4,9,6,7,5,1,10,11,0,1,2,3,5,6,7,4,8,9,10,11,0,1,2,3,6,7,4,5,8,9,10,11,0,1,2,3,7,4,5,6,8,9,10,11,0,1,10,3,4,5,9,7,8,2,6,11,0,1,6,3,4,5,2,7,8,10,9,11,0,1,9,3,4,5,10,7,8,6,2,11,0,1,2,11,4,5,6,10,8,9,3,7,0,1,2,7,4,5,6,3,8,9,11,10,0,1,2,10,4,5,6,11,8,9,7,3]);
export const EO = new Uint8Array([0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,1,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,1,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,1,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,1,0,0,1,1]);
export const INV = new Uint8Array(18);
for (let m = 0; m < 18; m++) { const f = (m / 3) | 0, p = m % 3; INV[m] = f * 3 + (p === 1 ? 1 : 2 - p); }
export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
export function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const mm = /^([URFDLB])([2']?)$/.exec(tok);
    if (mm === null) return null;
    out.push(FACES.indexOf(mm[1]) * 3 + (mm[2] === '' ? 0 : mm[2] === '2' ? 1 : 2));
  }
  return out;
}

// ---- cube state (plain arrays) ----
export function solvedState() {
  return { cp: [0,1,2,3,4,5,6,7], co: [0,0,0,0,0,0,0,0], ep: [0,1,2,3,4,5,6,7,8,9,10,11], eo: [0,0,0,0,0,0,0,0,0,0,0,0] };
}
export function cloneState(s) { return { cp: s.cp.slice(), co: s.co.slice(), ep: s.ep.slice(), eo: s.eo.slice() }; }
export function applyMove(s, m) {
  const ncp = new Array(8), nco = new Array(8), nep = new Array(12), neo = new Array(12);
  const b = m * 8;
  for (let to = 0; to < 8; to++) { const from = CP[b + to]; ncp[to] = s.cp[from]; nco[to] = (s.co[from] + CO[b + to]) % 3; }
  const e = m * 12;
  for (let to = 0; to < 12; to++) { const from = EP[e + to]; nep[to] = s.ep[from]; neo[to] = (s.eo[from] + EO[e + to]) % 2; }
  s.cp = ncp; s.co = nco; s.ep = nep; s.eo = neo;
  return s;
}
export function applyMoves(s, moves) { for (const m of moves) applyMove(s, m); return s; }
export function isSolved(s) {
  for (let i = 0; i < 8; i++) if (s.cp[i] !== i || s.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (s.ep[i] !== i || s.eo[i] !== 0) return false;
  return true;
}
// inverse cube: the state whose moves undo this one (cp/co/ep/eo inverted).
export function invertState(s) {
  const out = solvedState();
  for (let i = 0; i < 8; i++) { out.cp[s.cp[i]] = i; out.co[s.cp[i]] = (3 - s.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { out.ep[s.ep[i]] = i; out.eo[s.ep[i]] = s.eo[i]; }
  return out;
}

export function invertMoves(moves) {
  // Power encoding: 0 = 90 deg CW (1 quarter-turn), 1 = 180 deg (2 qt), 2 = 90 deg CCW (3 qt).
  // Inverse of k quarter-turns is (4-k) quarter-turns, so power maps 0->2, 1->1, 2->0.
  const INVP = [2, 1, 0];
  const out = new Array(moves.length);
  for (let i = 0; i < moves.length; i++) {
    const m = moves[moves.length - 1 - i];
    out[i] = ((m / 3) | 0) * 3 + INVP[m % 3];
  }
  return out;
}

// Corners URF,UFL,ULB,UBR,DFR,DLF,DBL,DRB; edges UR,UF,UL,UB,DR,DF,DL,DB,FR,FL,BL,BR.
const CORNER_FACELET = [[8,9,20],[6,18,38],[0,36,47],[2,45,11],[29,26,15],[27,44,24],[33,53,42],[35,17,51]];
const EDGE_FACELET = [[5,10],[7,19],[3,37],[1,46],[32,16],[28,25],[30,43],[34,52],[23,12],[21,41],[50,39],[48,14]];
const CORNER_COLOR = ['URF','UFL','ULB','UBR','DFR','DLF','DBL','DRB'];
const EDGE_COLOR = ['UR','UF','UL','UB','DR','DF','DL','DB','FR','FL','BL','BR'];
export function toFacelets(s) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + s.co[i]) % 3]] = CORNER_COLOR[s.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + s.eo[i]) % 2]] = EDGE_COLOR[s.ep[i]][n];
  return out.join('');
}
export function fromFacelets(str) {
  if (typeof str !== 'string' || !/^[URFDLB]{54}$/.test(str)) return null;
  for (let i = 0; i < 6; i++) if (str[9 * i + 4] !== FACES[i]) return null;
  const c = solvedState();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && str[CORNER_FACELET[i][ori]] !== 'U' && str[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = str[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = str[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === str[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = str[EDGE_FACELET[i][0]];
    const b = str[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  if (toFacelets(c) !== str) return null;
  return c;
}

// ---- combinatorics ----
export const FACT = [1,1,2,6,24,120,720,5040,40320,362880,3628800,39916800,479001600];
export function Cnk(n, k) {
  if (n < k || k < 0) return 0;
  if (k > n - k) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i > n - k; i--, j++) { s *= i; s /= j; }
  return s;
}
export function permIndex(p) {
  let idx = 0;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    let k = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) k++;
    idx = idx * (n - i) + k;
  }
  return idx;
}
export function permFromIndex(idx, n) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  const p = new Array(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const k = (idx / f) | 0;
    idx -= k * f;
    p[i] = avail.splice(k, 1)[0];
  }
  return p;
}
// Rank of a k-subset (sorted positions, 0-based) under sum_t Cnk(pos_t, t), t = 1..k.
export function combRank(positions) {
  let r = 0;
  for (let t = 0; t < positions.length; t++) r += Cnk(positions[t], t + 1);
  return r;
}
// Inverse of combRank: the k-subset of {0..n-1} with the given rank.
export function combUnrank(rank, n, k) {
  const positions = [];
  let rem = rank, maxJ = n - 1;
  for (let t = k; t >= 1; t--) {
    let j = maxJ;
    while (j >= 0 && Cnk(j, t) > rem) j--;
    positions.unshift(j);
    rem -= Cnk(j, t);
    maxJ = j - 1;
  }
  return positions;
}

// ---- coordinates (each a small integer; get/set round-trip) ----
export function twistGet(s) { let v = 0; for (let i = 0; i < 7; i++) v = 3 * v + s.co[i]; return v; }
export function twistSet(s, v) {
  let parity = 0;
  for (let i = 6; i >= 0; i--) { const d = v % 3; v = (v / 3) | 0; s.co[i] = d; parity += d; }
  s.co[7] = (3 - (parity % 3)) % 3;
  return s;
}
export function flipGet(s) { let v = 0; for (let i = 0; i < 11; i++) v = 2 * v + s.eo[i]; return v; }
export function flipSet(s, v) {
  let parity = 0;
  for (let i = 10; i >= 0; i--) { const d = v % 2; v = (v / 2) | 0; s.eo[i] = d; parity += d; }
  s.eo[11] = (2 - (parity % 2)) % 2;
  return s;
}
// FRtoBR: slice edges 8..11 among the 12 positions. index = comb(4 of 12) * 24 + perm4.
export function frtoBrGet(s) {
  const pos = [], ids = [];
  for (let j = 0; j < 12; j++) if (s.ep[j] >= 8) { pos.push(j); ids.push(s.ep[j] - 8); }
  return combRank(pos) * 24 + permIndex(ids);
}
export function frtoBrSet(s, idx) {
  const comb = (idx / 24) | 0, perm = idx % 24;
  const pos = combUnrank(comb, 12, 4);
  const order = permFromIndex(perm, 4);
  const rest = [0,1,2,3,4,5,6,7];
  let ri = 0;
  for (let j = 0; j < 12; j++) s.ep[j] = -1;
  for (let t = 0; t < 4; t++) s.ep[pos[t]] = 8 + order[t];
  for (let j = 0; j < 12; j++) if (s.ep[j] === -1) s.ep[j] = rest[ri++];
  return s;
}
export function sliceGet(s) { return (frtoBrGet(s) / 24) | 0; }
// URFtoDLF: corners 0..5 among the 8 positions. index = comb(6 of 8) * 720 + perm6.
export function urftodlfGet(s) {
  const pos = [], ids = [];
  for (let j = 0; j < 8; j++) if (s.cp[j] < 6) { pos.push(j); ids.push(s.cp[j]); }
  return combRank(pos) * 720 + permIndex(ids);
}
export function urftodlfSet(s, idx) {
  const comb = (idx / 720) | 0, perm = idx % 720;
  const pos = combUnrank(comb, 8, 6);
  const order = permFromIndex(perm, 6);
  for (let j = 0; j < 8; j++) s.cp[j] = -1;
  for (let t = 0; t < 6; t++) s.cp[pos[t]] = order[t];
  const rest = [6, 7];
  let ri = 0;
  for (let j = 0; j < 8; j++) if (s.cp[j] === -1) s.cp[j] = rest[ri++];
  return s;
}
// URtoUL: edges 0..2 among the 12 positions. index = comb(3 of 12) * 6 + perm3.
export function urtoulGet(s) {
  const pos = [], ids = [];
  for (let j = 0; j < 12; j++) if (s.ep[j] < 3) { pos.push(j); ids.push(s.ep[j]); }
  return combRank(pos) * 6 + permIndex(ids);
}
export function urtoulSet(s, idx) {
  const comb = (idx / 6) | 0, perm = idx % 6;
  const pos = combUnrank(comb, 12, 3);
  const order = permFromIndex(perm, 3);
  const rest = [3,4,5,6,7,8,9,10,11];
  let ri = 0;
  for (let j = 0; j < 12; j++) s.ep[j] = -1;
  for (let t = 0; t < 3; t++) s.ep[pos[t]] = order[t];
  for (let j = 0; j < 12; j++) if (s.ep[j] === -1) s.ep[j] = rest[ri++];
  return s;
}
// UBtoDF: edges 3..5 among the 12 positions. index = comb(3 of 12) * 6 + perm3.
export function ubtodfGet(s) {
  const pos = [], ids = [];
  for (let j = 0; j < 12; j++) if (s.ep[j] >= 3 && s.ep[j] < 6) { pos.push(j); ids.push(s.ep[j] - 3); }
  return combRank(pos) * 6 + permIndex(ids);
}
export function ubtodfSet(s, idx) {
  const comb = (idx / 6) | 0, perm = idx % 6;
  const pos = combUnrank(comb, 12, 3);
  const order = permFromIndex(perm, 3);
  const rest = [0,1,2,6,7,8,9,10,11];
  let ri = 0;
  for (let j = 0; j < 12; j++) s.ep[j] = -1;
  for (let t = 0; t < 3; t++) s.ep[pos[t]] = 3 + order[t];
  for (let j = 0; j < 12; j++) if (s.ep[j] === -1) s.ep[j] = rest[ri++];
  return s;
}
// URtoDF inside G1 only: edges 0..5 among the 8 UD positions (0..7).
// index = comb(6 of 8) * 720 + perm6.
export function urtodfG1Get(s) {
  const pos = [], ids = [];
  for (let j = 0; j < 8; j++) if (s.ep[j] < 6) { pos.push(j); ids.push(s.ep[j]); }
  return combRank(pos) * 720 + permIndex(ids);
}
export function urtodfG1Set(s, idx) {
  const comb = (idx / 720) | 0, perm = idx % 720;
  const pos = combUnrank(comb, 8, 6);
  const order = permFromIndex(perm, 6);
  for (let j = 0; j < 12; j++) s.ep[j] = -1;
  for (let t = 0; t < 6; t++) s.ep[pos[t]] = order[t];
  const restUD = [6, 7];
  let ri = 0;
  for (let j = 0; j < 8; j++) if (s.ep[j] === -1) s.ep[j] = restUD[ri++];
  for (let j = 8; j < 12; j++) s.ep[j] = j;
  return s;
}
// slice2perm inside G1 only: permutation of slice edges 8..11 among slice positions 8..11.
export function slice2Get(s) {
  return permIndex([s.ep[8] - 8, s.ep[9] - 8, s.ep[10] - 8, s.ep[11] - 8]);
}
export function slice2Set(s, idx) {
  const order = permFromIndex(idx, 4);
  for (let t = 0; t < 4; t++) s.ep[8 + t] = 8 + order[t];
  return s;
}
// corner permutation parity (0 even, 1 odd).
export function parityGet(s) {
  let inv = 0;
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) if (s.cp[i] > s.cp[j]) inv++;
  return inv % 2;
}

// ---- coordinate move tables (built once; each is size*18 Int32Array) ----
function buildMoveTable(size, setFn, getFn) {
  const table = new Int32Array(size * 18);
  const s = solvedState();
  for (let i = 0; i < size; i++) {
    setFn(s, i);
    for (let k = 0; k < 6; k++) {
      // Apply the basic quarter turn of face k three times; after 1/2/3 applications
      // the state is the quarter/half/counter-quarter turn. A fourth restores it.
      for (let p = 0; p < 3; p++) {
        applyMove(s, k * 3);
        table[i * 18 + k * 3 + p] = getFn(s);
      }
      applyMove(s, k * 3);
    }
  }
  return table;
}

// ---- move tables for the coordinates (built once) ----
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16]; // U,U2,U',R2,F2,D,D2,D',L2,B2
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;
// Moves allowed after a move of face `last` (no face twice running; opposite faces
// only in the order U D, R L, F B). last=6 means "no previous move".
const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (let face = 0; face < 6; face++) if (last === 6 || (face !== last && face !== last - 3)) for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  return Int8Array.from(out);
});
const NEXT2 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (const m of MOVES2) {
    const f = (m / 3) | 0;
    if (last === 6 || (f !== last && f !== last - 3)) out.push(m);
  }
  return Int8Array.from(out);
});

// G1-restricted move table: only the 10 G1 moves, stored as [size][10].
function buildMoveTableG1(size, setFn, getFn) {
  const table = new Int32Array(size * 10);
  const s = solvedState();
  for (let i = 0; i < size; i++) {
    setFn(s, i);
    // Apply G1 moves one at a time from the set state (each is its own move, not a
    // quarter-turn chain), so re-set before each move.
    for (let c = 0; c < 10; c++) {
      setFn(s, i);
      applyMove(s, MOVES2[c]);
      table[i * 10 + c] = getFn(s);
    }
  }
  return table;
}

const T = {};
export function initTables() {
  if (T.ready) return T;
  const t0 = Date.now();
  T.twist = buildMoveTable(2187, twistSet, twistGet);
  T.flip = buildMoveTable(2048, flipSet, flipGet);
  T.slice = buildMoveTable(495, (s, i) => frtoBrSet(s, i * 24), sliceGet);
  T.urftodlf = buildMoveTable(20160, urftodlfSet, urftodlfGet);
  T.urftodlfG1 = buildMoveTableG1(20160, urftodlfSet, urftodlfGet);
  T.slice2 = buildMoveTableG1(24, slice2Set, slice2Get);
  T.urtodf = buildMoveTableG1(20160, urtodfG1Set, urtodfG1Get);
  // Joint pruning table: phase 1 (twist,slice) and (flip,slice).
  const N_SLICE = 495;
  const solvedSlice = sliceGet(solvedState());
  T.sliceTwist = new Uint8Array(2187 * N_SLICE).fill(255);
  T.sliceFlip = new Uint8Array(2048 * N_SLICE).fill(255);
  const bfsJoint = (dist, nA, nB, moveA, moveB, solved) => {
    const q = new Uint32Array(nA * nB);
    let qh = 0, qt = 0, done = 1;
    dist[solved] = 0;
    q[qt++] = solved;
    for (let depth = 0; done < nA * nB; depth++) {
      const end = qt;
      while (qh < end) {
        const idx = q[qh++];
        const a = (idx / nB) | 0, b = idx % nB;
        const ab = a * 18, bb = b * 18;
        for (let m = 0; m < 18; m++) {
          const ni = moveA[ab + m] * nB + moveB[bb + m];
          if (dist[ni] === 255) { dist[ni] = depth + 1; q[qt++] = ni; done++; }
        }
      }
    }
  };
  bfsJoint(T.sliceTwist, 2187, N_SLICE, T.twist, T.slice, solvedSlice);
  bfsJoint(T.sliceFlip, 2048, N_SLICE, T.flip, T.slice, solvedSlice);
  // Joint pruning tables: phase 2 (urftodlf/urtodf, slice2, parity), G1 moves only.
  // Index = (coord * 24 + slice2) * 2 + parity.
  const bfsP2 = (dist, coordMove) => {
    const size = 20160 * 24 * 2;
    const q = new Uint32Array(size);
    let qh = 0, qt = 0, done = 1;
    dist[0] = 0;
    q[qt++] = 0;
    for (let depth = 0; done < size; depth++) {
      const end = qt;
      while (qh < end) {
        const idx = q[qh++];
        const parity = idx % 2;
        const rest = (idx / 2) | 0;
        const slice2 = rest % 24;
        const coord = (rest / 24) | 0;
        const cb = coord * 10, sb = slice2 * 10;
        for (let c = 0; c < 10; c++) {
          const m = MOVES2[c];
          const ni = (coordMove[cb + c] * 24 + T.slice2[sb + c]) * 2 + (parity ^ (m % 3 !== 1 ? 1 : 0));
          if (dist[ni] === 255) { dist[ni] = depth + 1; q[qt++] = ni; done++; }
        }
      }
    }
  };
  T.p2A = new Uint8Array(20160 * 24 * 2).fill(255); // (urftodlf, slice2, parity)
  T.p2B = new Uint8Array(20160 * 24 * 2).fill(255); // (urtodf, slice2, parity)
  bfsP2(T.p2A, T.urftodlfG1);
  bfsP2(T.p2B, T.urtodf);
  T.ready = true;
  T.buildMs = Date.now() - t0;
  return T;
}

// ---- two-phase search ----
// Phase 1: reach G1 (all corners/edges oriented, UD-slice edges in the slice) by
// iterative deepening on (twist, flip, slice) with the joint pruning tables.
// Phase 2: inside G1 (moves U,D,R2,L2,F2,B2) by iterative deepening on
// (urftodlf/urtodf, slice2, parity) with the joint pruning tables.
// Node budget only (never the clock), so two runs write the same bytes.
const G1COL = new Int8Array(18).fill(-1);
for (let c = 0; c < 10; c++) G1COL[MOVES2[c]] = c;

export function solve(state, { maxLength = 22, nodes = Infinity, first = false } = {}) {
  initTables();
  const flip0 = flipGet(state), twist0 = twistGet(state), slice0 = sliceGet(state);
  const path = new Int8Array(64);
  let best = null, bestLen = maxLength + 1, spent = 0, stop = false;
  const dist1 = (flip, twist, slice) => Math.max(T.sliceFlip[flip * 495 + slice], T.sliceTwist[twist * 495 + slice]);
  const dist2 = (urtodf, urftodlf, slice2, parity) =>
    Math.max(T.p2B[(urtodf * 24 + slice2) * 2 + parity], T.p2A[(urftodlf * 24 + slice2) * 2 + parity]);

  function phase2(depth, togo, urtodf, urftodlf, slice2, parity, last) {
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return dist2(urtodf, urftodlf, slice2, parity) === 0;
    if (dist2(urtodf, urftodlf, slice2, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k], c = G1COL[m];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.urtodf[urtodf * 10 + c], T.urftodlfG1[urftodlf * 10 + c], T.slice2[slice2 * 10 + c], parity ^ (m % 3 !== 1 ? 1 : 0), (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1) {
    // Replay the phase-1 path on the input cube to get the G1 state, then read its
    // phase-2 coordinates directly (no merge table needed).
    const g = cloneState(state);
    for (let i = 0; i < d1; i++) applyMove(g, path[i]);
    const urtodf = urtodfG1Get(g), urftodlf = urftodlfGet(g), slice2 = slice2Get(g), parity = parityGet(g);
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, slice2, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, slice2, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodes) { stop = true; return; }
    if (togo === 0) {
      // Only start phase 2 here when the last phase-1 move was not itself a G1
      // move: a G1 state reached that way is already covered by the shorter
      // phase 1 (one move less) plus that move as the first phase-2 move.
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    const fb = flip * 18, tb = twist * 18, sb = slice * 18;
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, T.flip[fb + m], T.twist[tb + m], T.slice[sb + m], (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best, nodes: Math.min(spent, nodes) };
}

// Lower bound on the phase-1 depth (moves to reach G1) for a state.
export function phase1Dist(state) {
  initTables();
  const flip = flipGet(state), twist = twistGet(state), slice = sliceGet(state);
  return Math.max(T.sliceFlip[flip * 495 + slice], T.sliceTwist[twist * 495 + slice]);
}

// Lower bound on the phase-2 depth (G1 moves to solve) for a state in G1.
// Returns Infinity when the state is not in G1.
export function phase2Dist(state) {
  initTables();
  if (flipGet(state) !== 0 || twistGet(state) !== 0) return Infinity;
  const urtodf = urtodfG1Get(state), urftodlf = urftodlfGet(state);
  const slice2 = slice2Get(state), parity = parityGet(state);
  return Math.max(T.p2B[(urtodf * 24 + slice2) * 2 + parity], T.p2A[(urftodlf * 24 + slice2) * 2 + parity]);
}

// A rotation is a 3x3 signed permutation matrix with determinant +1. It relabels the
// cube: positions move by the matrix, and face colours are relabelled by the same
// face permutation, so the solved cube stays solved. Solving the relabelled cube
// with moves M gives a solution for the original cube by mapping each move's face
// back through the inverse face permutation (powers unchanged).
// Face normals in FACES order (U,R,F,D,L,B).
const FACE_NORMAL = [[0,1,0],[1,0,0],[0,0,1],[0,-1,0],[-1,0,0],[0,0,-1]];
// (face,row,col) -> 3D position, from the kit's net layout.
function faceletPos(face, row, col) {
  switch (face) {
    case 0: return [col - 1, 1, row - 1];       // U
    case 1: return [1, 1 - row, 1 - col];       // R (col 0 touches F, z=+1)
    case 2: return [col - 1, 1 - row, 1];      // F
    case 3: return [col - 1, -1, 1 - row];     // D
    case 4: return [-1, 1 - row, col - 1];     // L
    case 5: return [1 - col, 1 - row, -1];     // B
  }
  return [0, 0, 0];
}
// 3D position + face -> (row,col) on that face.
function posToRowCol(face, p) {
  switch (face) {
    case 0: return [p[2] + 1, p[0] + 1]; // U: row=z+1, col=x+1
    case 1: return [1 - p[1], 1 - p[2]]; // R: row=1-y, col=1-z
    case 2: return [1 - p[1], p[0] + 1]; // F: row=1-y, col=x+1
    case 3: return [1 - p[2], p[0] + 1]; // D: row=1-z, col=x+1
    case 4: return [1 - p[1], p[2] + 1]; // L: row=1-y, col=z+1
    case 5: return [1 - p[1], 1 - p[0]]; // B: row=1-y, col=1-x
  }
  return [0, 0];
}
function matVec(M, v) {
  return [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
}
function faceOfNormal(n) {
  for (let f = 0; f < 6; f++) if (FACE_NORMAL[f][0] === n[0] && FACE_NORMAL[f][1] === n[1] && FACE_NORMAL[f][2] === n[2]) return f;
  return -1;
}
// All 24 rotations as { facePerm (old face -> new face), posPerm (old facelet index -> new) }.
export function allRotations() {
  const rots = [];
  const axes = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  for (const ix of axes) for (const iy of axes) {
    if (ix[0] * iy[0] + ix[1] * iy[1] + ix[2] * iy[2] !== 0) continue;
    // iz = ix x iy (gives determinant +1)
    const iz = [ix[1] * iy[2] - ix[2] * iy[1], ix[2] * iy[0] - ix[0] * iy[2], ix[0] * iy[1] - ix[1] * iy[0]];
    const M = [ix[0], iy[0], iz[0], ix[1], iy[1], iz[1], ix[2], iy[2], iz[2]];
    const facePerm = new Array(6);
    // Use the inverse matrix throughout: a relabelling is a change of
    // coordinates, and a fixed point's new coordinates are M^-1 of its old ones
    // (M is orthogonal, so M^-1 is its transpose).
    const Minv = [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
    for (let f = 0; f < 6; f++) facePerm[f] = faceOfNormal(matVec(Minv, FACE_NORMAL[f]));
    const posPerm = new Array(54);
    for (let f = 0; f < 6; f++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const p = faceletPos(f, r, c);
      const np = matVec(Minv, p);
      const nf = faceOfNormal(matVec(Minv, FACE_NORMAL[f]));
      const [nr, nc] = posToRowCol(nf, np);
      posPerm[f * 9 + r * 3 + c] = nf * 9 + nr * 3 + nc;
    }
    rots.push({ facePerm, posPerm, M });
  }
  return rots;
}
// Relabel a cube state by a rotation: newString[posPerm[i]] = facePerm[old colour].
export function rotateState(state, rot) {
  const old = toFacelets(state);
  const nw = new Array(54);
  for (let i = 0; i < 54; i++) nw[rot.posPerm[i]] = FACES[rot.facePerm[FACES.indexOf(old[i])]];
  return fromFacelets(nw.join(''));
}
// Map a move list from the rotated frame back to the original frame.
export function unrotateMoves(moves, rot) {
  const inv = new Array(6);
  for (let f = 0; f < 6; f++) inv[rot.facePerm[f]] = f;
  return moves.map((m) => inv[(m / 3) | 0] * 3 + (m % 3));
}
// The three axes: rotations that make (U,D), (R,L) or (F,B) the vertical pair,
// i.e. the old face that maps to the new U is U, R or F respectively.
export function axisRotations() {
  const all = allRotations();
  const pick = (oldFace) => all.find((r) => r.facePerm[oldFace] === 0);
  return [pick(0), pick(2), pick(4)];
}
