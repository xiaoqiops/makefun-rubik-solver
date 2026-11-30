// Rubik's Cube solver: Herbert Kociemba's two-phase algorithm, implemented from
// the algorithm's definitions (cubie model, coordinates, move and pruning tables,
// depth-first search with iterative deepening). No third-party code; the tables
// are built at start-up by breadth-first search, and every search is cut off by
// a fixed node budget, never by the clock, so two runs write identical bytes.
//
// Cube conventions (Kociemba's): the facelet string is 54 letters, faces in the
// order U, R, F, D, L, B, nine facelets each, read row by row as the face is
// seen from outside with U up for R, F, L and B, F at the bottom of U's picture
// and F at the top of D's. A move is a face letter for a clockwise quarter turn
// as seen looking at that face, with 2 for a half turn or ' for a
// counter-clockwise quarter turn; each counts one move (half-turn metric).
// Moves are numbered face * 3 + power: power 0 quarter, 1 half, 2 counter.
//
// Corners are numbered URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB (0..7) and edges
// UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR (0..11). A cube is four
// arrays: cp (which corner cubie sits at each corner position), co (each
// corner's twist, 0..2), ep, eo (edge permutation and flip, 0..1). Applying a
// move replaces each position's cubie with the one the move brings there.

export const FACES = 'URFDLB';

// The six face turns: for each, cp/ep say which cubie moves into each
// position, and co/eo say how its orientation changes. Derived from the
// geometry: a clockwise quarter turn of a face, seen looking at that face,
// cycles the four corners and four edges of the layer, twists the corners
// that move between the U/D axis and the side faces (R, F, L, B quarter
// turns), and flips the four edges of the layer for F and B quarter turns.
// U and D turns neither twist nor flip; half turns neither twist nor flip.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Facelet numbers 1..9 on a face, in the net:
//              U1 U2 U3
//              U4 U5 U6
//              U7 U8 U9
//    L1 L2 L3  F1 F2 F3  R1 R2 R3  B1 B2 B3
//    L4 L5 L6  F4 F5 F6  R4 R5 R6  B4 B5 B6
//    L7 L8 L9  F7 F8 F9  R7 R8 R9  B7 B8 B9
//              D1 D2 D3
//              D4 D5 D6
//              D7 D8 D9
const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
// The three facelets of each corner position, in the order [U-or-D facelet,
// then the other two]; the two facelets of each edge position.
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

/** A cube in cubie form. Plain arrays; cloned by value. */
export class Cube {
  constructor(o) {
    this.cp = o ? o.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = o ? o.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = o ? o.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = o ? o.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  clone() { return new Cube(this); }
  cornerMultiply(m) {
    const cp = new Array(8), co = new Array(8);
    for (let to = 0; to < 8; to++) {
      const from = m.cp[to];
      cp[to] = this.cp[from];
      co[to] = (this.co[from] + m.co[to]) % 3;
    }
    this.cp = cp; this.co = co;
    return this;
  }
  edgeMultiply(m) {
    const ep = new Array(12), eo = new Array(12);
    for (let to = 0; to < 12; to++) {
      const from = m.ep[to];
      ep[to] = this.ep[from];
      eo[to] = (this.eo[from] + m.eo[to]) % 2;
    }
    this.ep = ep; this.eo = eo;
    return this;
  }
  /** Applies move number m (face * 3 + power). */
  turn(m) {
    const face = BASIC[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) this.cornerMultiply(face).edgeMultiply(face);
    return this;
  }
  apply(moves) { for (const m of moves) this.turn(m); return this; }
  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++)
      out[CORNER_FACELET[i][(n + this.co[i]) % 3]] = CORNER_COLOR[this.cp[i]][n];
    for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++)
      out[EDGE_FACELET[i][(n + this.eo[i]) % 2]] = EDGE_COLOR[this.ep[i]][n];
    return out.join('');
  }
  /** The cube a facelet string names, or null when it names none a cube can be in. */
  static fromFacelets(s) {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const c = new Cube();
    const seenC = new Set();
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
      const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
      const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
      if (j < 0 || seenC.has(j)) return null;
      seenC.add(j);
      c.cp[i] = j; c.co[i] = ori;
    }
    const seenE = new Set();
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
      let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
      let o = 0;
      if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
      if (j < 0 || seenE.has(j)) return null;
      seenE.add(j);
      c.ep[i] = j; c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
  /** The inverse cube: the sequence that undoes this one. */
  inverse() {
    const inv = new Cube();
    for (let i = 0; i < 8; i++) { inv.cp[this.cp[i]] = i; inv.co[this.cp[i]] = (3 - this.co[i]) % 3; }
    for (let i = 0; i < 12; i++) { inv.ep[this.ep[i]] = i; inv.eo[this.ep[i]] = this.eo[i]; }
    return inv;
  }
}

export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
export const parseMoves = (text) => {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
};
/** The inverse of a move sequence: reversed, each move inverted. */
export function invertMoves(moves) {
  return moves.slice().reverse().map((m) => {
    const face = (m / 3) | 0, p = m % 3;
    return face * 3 + (p === 0 ? 2 : p === 2 ? 0 : 1);
  });
}

// ---------------------------------------------------------------- whole-cube rotations
// A rotation moves every facelet to a new position; rotating a cube and then
// renaming the colours so the centres read U, R, F, D, L, B again is a symmetry
// of the cube. Solving the rotated cube and mapping each move back through the
// inverse face map solves the original. The three rotations used here put a
// different pair of faces on the U/D axis, so each searches a different
// phase-1 subgroup; together with the inverse cube that is six views of one cube.
const AXIS = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] };
const PIC_UP = { U: [0, 0, -1], R: [0, 1, 0], F: [0, 1, 0], D: [0, 0, 1], L: [0, 1, 0], B: [0, 1, 0] };
const PIC_RIGHT = { U: [1, 0, 0], R: [0, 0, -1], F: [1, 0, 0], D: [1, 0, 0], L: [0, 0, 1], B: [-1, 0, 0] };
// Coordinates x right, y up, z toward the viewer (F). faceletPos[i] is where
// facelet i sits, faceletNormal[i] the face it belongs to.
const faceletPos = [], faceletNormal = [];
for (const face of FACES) {
  const n = AXIS[face], u = PIC_UP[face], r = PIC_RIGHT[face];
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
    faceletPos.push([0, 1, 2].map((k) => n[k] + (1 - row) * u[k] + (col - 1) * r[k]));
    faceletNormal.push(n);
  }
}
const posKey = (p, n) => p.join(',') + '|' + n.join(',');
const indexByPos = new Map();
faceletPos.forEach((p, i) => indexByPos.set(posKey(p, faceletNormal[i]), i));
function rotationPerm(turn) {
  // perm[i]: the facelet now at position i came from position perm[i].
  const perm = new Array(54);
  for (let i = 0; i < 54; i++) {
    const p2 = [0, 1, 2].map((k) => turn(faceletPos[i])[k]);
    const n2 = [0, 1, 2].map((k) => turn(faceletNormal[i])[k]);
    perm[i] = indexByPos.get(posKey(p2, n2));
  }
  return perm;
}
function faceMapOf(perm) {
  // Which face a layer moves to: the centre sticker of face f sits at 9f+4;
  // it moves to the position i with perm[i] = 9f+4.
  const inv = new Array(54);
  for (let i = 0; i < 54; i++) inv[perm[i]] = i;
  const fm = {};
  for (let f = 0; f < 6; f++) fm[FACES[f]] = FACES[(inv[9 * f + 4] / 9) | 0];
  return fm;
}
function rotateFacelets(s, perm) {
  const moved = new Array(54);
  for (let i = 0; i < 54; i++) moved[i] = s[perm[i]];
  const rename = {};
  for (let fi = 0; fi < 6; fi++) rename[moved[9 * fi + 4]] = FACES[fi];
  return moved.map((ch) => rename[ch]).join('');
}
// The two quarter turns that change the U/D axis: about x (U/D -> F/B) and
// about z (U/D -> L/R). Each is stored with the face map that sends a move of
// the rotated cube back to a move of the original.
function makeRotation(turn) {
  const perm = rotationPerm(turn);
  const fm = faceMapOf(perm);
  const back = {};
  for (const k in fm) back[fm[k]] = k;
  return { perm, back };
}
export const ROTATIONS = [
  null, // identity: no rotation
  makeRotation(([x, y, z]) => [x, -z, y]), // about x
  makeRotation(([x, y, z]) => [-y, x, z]), // about z
];
/** The rotated cube (as a Cube), or the cube itself for the identity rotation. */
export function rotatedCube(cube, rot) {
  if (rot === null) return cube;
  return Cube.fromFacelets(rotateFacelets(cube.toFacelets(), rot.perm));
}
/** Maps a move sequence on a rotated cube back to moves on the original. */
export function unrotateMoves(moves, rot) {
  if (rot === null) return moves;
  return moves.map((m) => FACES.indexOf(rot.back[moveName(m)[0]]) * 3 + (m % 3));
}

// ---------------------------------------------------------------- coordinates
// A coordinate is a numbering of one aspect of a cube: corner twist (0..2186),
// edge flip (0..2047), the slice edges FR, FL, BL, BR (0..11879 = which four of
// the twelve positions they sit in, times how they are ordered), the corners
// URF..DLF (0..20159), the edges UR..DF (0..20159), the edges UR..UL and
// UB..DF (0..1319 each). Each has get (cube -> number) and set (number -> a
// cube showing it, other cubies left at -1 or solved), built on the factorial
// number system for permutations and the binomial ranking for combinations.

const cnk = (n, k) => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) { s *= i; s /= j; }
  return s;
};
const factorial = (n) => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
const rotateLeft = (a, l, r) => { const t = a[l]; for (let i = l; i < r; i++) a[i] = a[i + 1]; a[r] = t; };
const rotateRight = (a, l, r) => { const t = a[r]; for (let i = r; i > l; i--) a[i] = a[i - 1]; a[l] = t; };

// Numbering of the cubies start..end (corners or edges) among all positions.
// fromEnd ranks the combination from the last position down, which puts the
// "slice edges all in slice positions" combination at rank 0 for FRtoBR.
function permutationIndex(corners, start, end, fromEnd = false) {
  const maxOur = end - start;
  const maxB = factorial(maxOur + 1);
  const maxAll = corners ? 7 : 11;
  const name = corners ? 'cp' : 'ep';
  const our = new Array(maxOur + 1).fill(0);
  return {
    set(cube, index) {
      for (let i = 0; i <= maxOur; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      const perm = cube[name];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= maxOur; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) { rotateRight(our, 0, j); k--; }
      }
      let x = maxOur;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const c = cnk(maxAll - j, x + 1);
          if (a - c >= 0) { perm[j] = our[maxOur - x]; a -= c; x--; }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const c = cnk(j, x + 1);
          if (a - c >= 0) { perm[j] = our[x]; a -= c; x--; }
        }
      }
      return cube;
    },
    get(cube) {
      const perm = cube[name];
      for (let i = 0; i <= maxOur; i++) our[i] = -1;
      let a = 0, b = 0, x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) {
            a += cnk(maxAll - j, x + 1);
            our[maxOur - x] = perm[j];
            x++;
          }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= perm[j] && perm[j] <= end) {
            a += cnk(j, x + 1);
            our[x] = perm[j];
            x++;
          }
        }
      }
      for (let j = maxOur; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) { rotateLeft(our, 0, j); k++; }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
  };
}

const COORD = {
  twist: {
    set(cube, twist) {
      let parity = 0;
      for (let i = 6; i >= 0; i--) {
        const ori = twist % 3;
        twist = (twist / 3) | 0;
        cube.co[i] = ori;
        parity += ori;
      }
      cube.co[7] = (3 - (parity % 3)) % 3;
      return cube;
    },
    get(cube) {
      let v = 0;
      for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i];
      return v;
    },
  },
  flip: {
    set(cube, flip) {
      let parity = 0;
      for (let i = 10; i >= 0; i--) {
        const ori = flip % 2;
        flip = (flip / 2) | 0;
        cube.eo[i] = ori;
        parity += ori;
      }
      cube.eo[11] = (2 - (parity % 2)) % 2;
      return cube;
    },
    get(cube) {
      let v = 0;
      for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i];
      return v;
    },
  },
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};

const cornerParity = (cube) => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};

// ---------------------------------------------------------------- tables
const N_TWIST = 2187, N_FLIP = 2048, N_FRtoBR = 11880, N_SLICE = 495, N_SLICE2 = 24;
const N_URFtoDLF = 20160, N_URtoDF = 20160, N_URtoUL = 1320, N_UBtoDF = 1320;
// Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2 (quarter turns only
// on U and D; half turns elsewhere). These are exactly the moves that keep a
// cube inside the subgroup G1 = <U, D, R2, F2, L2, B2>.
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;
// A quarter turn is an odd permutation of the corners (a 4-cycle), a half
// turn even: so a move flips the corner parity unless it is a half turn.
const parityAfter = (parity, m) => parity ^ (m % 3 === 1 ? 0 : 1);

// Moves allowed after a move of face f: never the same face twice running
// (that would be one move), and of two opposite faces only in the order
// U D, R L, F B, since opposite faces commute. last = 6 means no last move.
const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (let face = 0; face < 6; face++)
    if (last === 6 || (face !== last && face !== last - 3))
      for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  return Int8Array.from(out);
});
const NEXT2 = Array.from({ length: 7 }, (_, last) =>
  Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))));

const T = { ready: false };

// Move table for one coordinate: table[i * 18 + m] is the coordinate after
// move m. Built by setting a cube to each coordinate value, turning it, and
// reading the coordinate back.
function moveTable(corners, coord, size) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  const apply = corners ? 'cornerMultiply' : 'edgeMultiply';
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        cube[apply](BASIC[j]);
        table[i * 18 + j * 3 + k] = COORD[coord].get(cube);
      }
      cube[apply](BASIC[j]);
    }
  }
  return table;
}

// Breadth-first distances from 0 over `moves`, with next(i, m) the successor
// of state i under move m. Queue-based: each state is expanded once.
function pruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  table[0] = 0;
  queue[0] = 0;
  let head = 0, tail = 1;
  while (head < tail) {
    const i = queue[head++];
    const d = table[i] + 1;
    for (const m of moves) {
      const j = next(i, m);
      if (table[j] === 255) { table[j] = d; queue[tail++] = j; }
    }
  }
  return table;
}

export function initTables() {
  if (T.ready) return;
  T.twist = moveTable(true, 'twist', N_TWIST);
  T.flip = moveTable(false, 'flip', N_FLIP);
  T.FRtoBR = moveTable(false, 'FRtoBR', N_FRtoBR);
  T.URFtoDLF = moveTable(true, 'URFtoDLF', N_URFtoDLF);
  T.URtoDF = moveTable(false, 'URtoDF', N_URtoDF);
  T.URtoUL = moveTable(false, 'URtoUL', N_URtoUL);
  T.UBtoDF = moveTable(false, 'UBtoDF', N_UBtoDF);
  // Slice-only move table: where the four slice edges sit after a move
  // depends only on where they sat, not on their order, so the FRtoBR table
  // with the order part set to 0 gives it.
  T.slice = new Int32Array(N_SLICE * 18);
  {
    const cube = new Cube();
    for (let s = 0; s < N_SLICE; s++) {
      COORD.FRtoBR.set(cube, s * N_SLICE2);
      for (let j = 0; j < 6; j++) {
        for (let k = 0; k < 3; k++) {
          cube.edgeMultiply(BASIC[j]);
          T.slice[s * 18 + j * 3 + k] = (COORD.FRtoBR.get(cube) / N_SLICE2) | 0;
        }
        cube.edgeMultiply(BASIC[j]);
      }
    }
  }
  // Merging the two halves of the UR..DF edges: inside G1 the edges UR, UF,
  // UL sit only in the eight U/D positions, so their coordinate is under 336
  // (= ways to choose 3 of 8 positions, times their order), and likewise for
  // UB, DR, DF; the merged coordinate is the UR..DF coordinate of the cube
  // holding both halves, or -1 when the halves claim the same position.
  T.merge = new Int32Array(336 * 336);
  {
    const a = new Cube(), b = new Cube();
    for (let x = 0; x < 336; x++) {
      for (let y = 0; y < 336; y++) {
        COORD.URtoUL.set(a, x);
        COORD.UBtoDF.set(b, y);
        let bad = false;
        for (let i = 0; i < 8; i++) {
          if (a.ep[i] !== -1) {
            if (b.ep[i] !== -1) { bad = true; break; }
            b.ep[i] = a.ep[i];
          }
        }
        T.merge[x * 336 + y] = bad ? -1 : COORD.URtoDF.get(b);
      }
    }
  }
  // Combined (twist, flip) distances: exact for the pair of orientation
  // coordinates, hence a third lower bound on the moves to G1, stronger than
  // either marginal table alone. BFS over 2187 * 2048 states.
  T.twistFlip = new Uint8Array(N_TWIST * N_FLIP).fill(255);
  {
    const dist = T.twistFlip;
    const queue = new Int32Array(N_TWIST * N_FLIP);
    dist[0] = 0;
    queue[0] = 0;
    let head = 0, tail = 1;
    while (head < tail) {
      const i = queue[head++];
      const tw = (i / N_FLIP) | 0, fl = i % N_FLIP;
      const d = dist[i] + 1;
      const tb = tw * 18, fb = fl * 18;
      for (let m = 0; m < 18; m++) {
        const j = T.twist[tb + m] * N_FLIP + T.flip[fb + m];
        if (dist[j] === 255) { dist[j] = d; queue[tail++] = j; }
      }
    }
  }
  const all18 = Array.from({ length: 18 }, (_, m) => m);
  // Phase-1 distances: (slice, twist) and (slice, flip). Each is exact for
  // its pair of coordinates, hence a lower bound on the moves to G1.
  T.sliceTwist = pruningTable(N_SLICE * N_TWIST, all18, (i, m) => {
    const slice = i % N_SLICE, twist = (i / N_SLICE) | 0;
    return T.twist[twist * 18 + m] * N_SLICE + T.slice[slice * 18 + m];
  });
  T.sliceFlip = pruningTable(N_SLICE * N_FLIP, all18, (i, m) => {
    const slice = i % N_SLICE, flip = (i / N_SLICE) | 0;
    return T.flip[flip * 18 + m] * N_SLICE + T.slice[slice * 18 + m];
  });
  // Phase-2 distances: (corners + slice edges, parity) and (UR..DF edges +
  // slice edges, parity), over phase-2 moves only. Inside G1 the FRtoBR
  // coordinate is just the order of the four slice edges (0..23).
  T.sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (T.URFtoDLF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + parityAfter(parity, m);
  });
  T.sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (T.URtoDF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + parityAfter(parity, m);
  });
  T.ready = true;
}

// ---------------------------------------------------------------- the search
// Two-phase search, per view of the cube. Phase 1 walks the cube to the
// subgroup G1 = <U, D, R2, F2, L2, B2> (corners and edges oriented, slice
// edges in the slice); phase 2 walks inside G1 to solved. Both phases are
// iterative deepening over their pruning tables, and the search keeps the
// shortest complete solution it finds until its node budget is spent. The
// node budget is the only cut-off, so the search is fully deterministic.
//
// A phase-1 solution whose last move is itself a phase-2 move is skipped: the
// same complete solution is found again with that move counted in phase 2,
// from a shorter phase 1.

function solveView(cube, nodes, shared) {
  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube);
  const slice0 = (frtobr0 / N_SLICE2) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube);
  const urtoul0 = COORD.URtoUL.get(cube);
  const ubtodf0 = COORD.UBtoDF.get(cube);

  const path = new Int8Array(64);
  let spent = 0;
  let stop = false;

  // Hoisted table references: the search's inner loop reads these millions
  // of times, so they live in locals, not behind the T object.
  const TF = T.flip, TT = T.twist, TS = T.slice;
  const TU = T.URtoDF, TC = T.URFtoDLF, TB = T.FRtoBR;
  const PSF = T.sliceFlip, PST = T.sliceTwist, PTF = T.twistFlip;
  const PU = T.sliceURtoDFParity, PC = T.sliceURFtoDLFParity;
  const dist1 = (flip, twist, slice) => {
    const a = PSF[495 * flip + slice];
    const b = PST[495 * twist + slice];
    const c = PTF[2048 * twist + flip];
    return a > b ? (a > c ? a : c) : (b > c ? b : c);
  };
  // Cheap filter bound (two small tables only): the combined twist+flip
  // table is 4.5 MB and randomly read, so it is used at node entry, where
  // it prunes whole subtrees, not in the per-candidate filter.
  const dist1f = (flip, twist, slice) => {
    const a = PSF[495 * flip + slice];
    const b = PST[495 * twist + slice];
    return a > b ? a : b;
  };
  const dist2 = (urtodf, urftodlf, frtobr, parity) => {
    const a = PU[(24 * urtodf + frtobr) * 2 + parity];
    const b = PC[(24 * urftodlf + frtobr) * 2 + parity];
    return a > b ? a : b;
  };

  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return urtodf === 0 && urftodlf === 0 && frtobr === 0 && parity === 0;
    if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1,
        TU[urtodf * 18 + m], TC[urftodlf * 18 + m],
        TB[frtobr * 18 + m], parityAfter(parity, m), (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1) {
    let urftodlf = urftodlf0, frtobr = frtobr0, parity = parity0;
    let urtoul = urtoul0, ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = TC[urftodlf * 18 + m];
      frtobr = TB[frtobr * 18 + m];
      parity = parityAfter(parity, m);
      urtoul = T.URtoUL[urtoul * 18 + m];
      ubtodf = T.UBtoDF[ubtodf * 18 + m];
    }
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < shared.bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        shared.best = Array.from(path.subarray(0, d1 + d2));
        shared.bestLen = d1 + d2;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodes) { stop = true; return; }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const cf = TF[flip * 18 + m], ct = TT[twist * 18 + m], cs = TS[slice * 18 + m];
      // Pre-filter: a child whose dist1 already exceeds its remaining depth
      // would be pruned on entry; skipping it here saves the visit (and the
      // node it would have cost), so the budget covers more useful nodes.
      if (dist1f(cf, ct, cs) > togo - 1) continue;
      path[depth] = m;
      phase1(depth + 1, togo - 1, cf, ct, cs, (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < shared.bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return Math.min(spent, nodes);
}

// Six views of one cube: three choices of which faces sit on the U/D axis
// (each searches a different phase-1 subgroup), each as the cube itself and
// as its inverse (a solution of the inverse, reversed and inverted, solves
// the cube). The shortest solution over the six views wins.
function solveCube(cube, perCubeNodes) {
  initTables();
  const shared = { best: null, bestLen: 23 }; // accept solutions up to 22 moves
  const identityShare = Math.floor(perCubeNodes / 3);
  const otherShare = Math.floor((perCubeNodes - identityShare) / 5);
  // The identity view goes first and holds the largest share, so a first
  // solution is found early; the other views then improve on it.
  const views = [
    { rot: null, inv: false, nodes: identityShare },
    { rot: null, inv: true, nodes: otherShare },
    { rot: ROTATIONS[1], inv: false, nodes: otherShare },
    { rot: ROTATIONS[1], inv: true, nodes: otherShare },
    { rot: ROTATIONS[2], inv: false, nodes: otherShare },
    { rot: ROTATIONS[2], inv: true, nodes: otherShare },
  ];
  for (const v of views) {
    let c = rotatedCube(cube, v.rot);
    if (v.inv) c = c.inverse();
    const before = shared.bestLen;
    solveView(c, v.nodes, shared);
    if (shared.bestLen < before) {
      // shared.best is a solution of the viewed cube; map it back to the
      // original cube (inverse first, then un-rotate).
      let mv = shared.best;
      if (v.inv) mv = invertMoves(mv);
      if (v.rot !== null) mv = unrotateMoves(mv, v.rot);
      shared.best = mv;
    }
  }
  // Safety net: a cube must always be answered. If no view found anything
  // (not expected: the identity view alone finds one well inside its share),
  // one bounded rescue pass on the identity view, at twice the per-cube
  // budget. It is a single pass, so a pathological cube cannot eat the
  // 60-second wall; in all testing it has never run. If it still finds
  // nothing, solveCube returns null and main.ts writes an empty solution.
  if (shared.best === null) {
    solveView(cube, 2 * perCubeNodes, shared);
  }
  return shared.best;
}

export { solveCube, COORD, T };
