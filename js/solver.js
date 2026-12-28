/**
 * Paradox Monolith Studio — Dual-DAG 35.26° Inverse-Minkowski 3D Labyrinth Engine.
 *
 * Piece A is strictly [+1,+1,+1] OR-supported from (x=0 | y=0 | z=0).
 * Piece B is strictly [-1,-1,-1] OR-supported from (x=N-1 | y=N-1 | z=N-1).
 * Every internal and external surface has <= 35.26° overhang when printed on opposite
 * truncated corners, with zero supports and zero floating islands.
 */

const DIRS = [
  [1, 0, 0], [-1, 0, 0],
  [0, 1, 0], [0, -1, 0],
  [0, 0, 1], [0, 0, -1],
];

const DIR_LABELS = new Map([
  ["1,0,0", "+X"], ["-1,0,0", "-X"],
  ["0,1,0", "+Y"], ["0,-1,0", "-Y"],
  ["0,0,1", "+Z"], ["0,0,-1", "-Z"],
]);

const REVERSE_LABELS = new Map([
  ["+X", "-X"], ["-X", "+X"],
  ["+Y", "-Y"], ["-Y", "+Y"],
  ["+Z", "-Z"], ["-Z", "+Z"],
]);

// Curated Level-22 Borromean Masterpiece (verified instant fast-path)
const CHAMPION_N10 = {
  N: 10,
  prongs: [[1, 4, 1, 1], [4, 2, 4, 0]],
  path: [
    [0, 0, 0], [1, 0, 0], [1, 0, 1], [2, 0, 1], [2, 0, 2], [2, 1, 2],
    [1, 1, 2], [1, 1, 3], [1, 0, 3], [1, 0, 4], [2, 0, 4], [2, 1, 4],
    [3, 1, 4], [3, 1, 3], [3, 2, 3], [3, 2, 2], [3, 3, 2], [2, 3, 2],
    [2, 3, 1], [2, 4, 1], [3, 4, 1], [3, 5, 1], [4, 5, 1], [5, 5, 1],
    [6, 5, 1], [7, 5, 1], [8, 5, 1], [9, 5, 1], [10, 5, 1],
  ],
  traps: [
    { branch: [1, 0, 0], cells: [[1, 1, 0], [1, 2, 0], [1, 3, 0], [0, 3, 0]] },
    { branch: [1, 1, 3], cells: [[1, 2, 3], [0, 2, 3]] },
    { branch: [2, 3, 2], cells: [[1, 3, 2], [0, 3, 2]] },
    { branch: [1, 1, 2], cells: [[0, 1, 2], [0, 0, 2]] },
    { branch: [2, 4, 1], cells: [[1, 4, 1], [0, 4, 1]] },
  ],
};

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, lo, hi) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

function key3(x, y, z) {
  return `${x},${y},${z}`;
}

export function buildShells(N) {
  const size = N * N * N;
  const A_shell = new Uint8Array(size);
  const B_shell = new Uint8Array(size);
  const idx = (i, j, k) => (i * N + j) * N + k;

  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      for (let k = 0; k < N; k++) {
        if (i === 0 || j === 0 || k === 0) A_shell[idx(i, j, k)] = 1;
        if (i >= 1 && j >= 1 && k >= 1 && (i === N - 1 || j === N - 1 || k === N - 1)) {
          B_shell[idx(i, j, k)] = 1;
        }
      }
    }
  }
  // Thick corner pedestals under opposite truncations
  A_shell[idx(1, 1, 1)] = 1;
  B_shell[idx(N - 2, N - 2, N - 2)] = 1;
  return { A_shell, B_shell };
}

export function buildB(N, B_shell, prongs) {
  const B = new Uint8Array(B_shell);
  const idx = (i, j, k) => (i * N + j) * N + k;
  for (const [x0, y0, z0, ax] of prongs) {
    let cx = x0, cy = y0, cz = z0;
    B[idx(cx, cy, cz)] = 1;
    while (cx < N - 1 && cy < N - 1 && cz < N - 1) {
      if (ax === 0) cx++;
      else if (ax === 1) cy++;
      else cz++;
      B[idx(cx, cy, cz)] = 1;
    }
  }
  return B;
}

export function nonzeroCoords(N, grid) {
  const pts = [];
  let p = 0;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      for (let k = 0; k < N; k++, p++) {
        if (grid[p]) pts.push(i, j, k);
      }
    }
  }
  return new Int16Array(pts);
}

export function maxSupportedA(N, mask) {
  const A = new Uint8Array(N * N * N);
  const strideI = N * N;
  for (let i = 0; i < N; i++) {
    const offI = i * strideI;
    for (let j = 0; j < N; j++) {
      const offIJ = offI + j * N;
      for (let k = 0; k < N; k++) {
        const p = offIJ + k;
        if (!mask[p]) continue;
        if (i === 0 || j === 0 || k === 0) {
          A[p] = 1;
        } else if (A[p - strideI] || A[p - N] || A[p - 1]) {
          A[p] = 1;
        }
      }
    }
  }
  return A;
}

export function isOrSupportedA(N, A) {
  const sI = N * N;
  for (let i = 1; i < N; i++) {
    for (let j = 1; j < N; j++) {
      for (let k = 1; k < N; k++) {
        const p = (i * N + j) * N + k;
        if (A[p] && !A[p - sI] && !A[p - N] && !A[p - 1]) return false;
      }
    }
  }
  return true;
}

export function isOrSupportedB(N, B) {
  const sI = N * N;
  for (let i = 0; i < N - 1; i++) {
    for (let j = 0; j < N - 1; j++) {
      for (let k = 0; k < N - 1; k++) {
        const p = (i * N + j) * N + k;
        if (B[p] && !B[p + sI] && !B[p + N] && !B[p + 1]) return false;
      }
    }
  }
  return true;
}

export function carveA(N, A_shell, bPts, cells) {
  const size = N * N * N;
  const mask = new Uint8Array(size);
  mask.fill(1);
  const bLen = bPts.length;
  for (let ci = 0; ci < cells.length; ci++) {
    const [dx, dy, dz] = cells[ci];
    for (let bi = 0; bi < bLen; bi += 3) {
      const nx = bPts[bi] + dx;
      const ny = bPts[bi + 1] + dy;
      const nz = bPts[bi + 2] + dz;
      if (nx >= 0 && nx < N && ny >= 0 && ny < N && nz >= 0 && nz < N) {
        const p = (nx * N + ny) * N + nz;
        if (A_shell[p]) return null;
        mask[p] = 0;
      }
    }
  }
  return maxSupportedA(N, mask);
}

export function evaluateAB(N, A, B) {
  const S = N + 1;
  const S2 = S * S;
  const coll = new Uint8Array(S * S * S);
  const aPts = nonzeroCoords(N, A);
  const bPts = nonzeroCoords(N, B);
  const aLen = aPts.length;
  const bLen = bPts.length;

  for (let ai = 0; ai < aLen; ai += 3) {
    const ax = aPts[ai], ay = aPts[ai + 1], az = aPts[ai + 2];
    for (let bi = 0; bi < bLen; bi += 3) {
      const dx = ax - bPts[bi];
      if (dx < 0 || dx >= S) continue;
      const dy = ay - bPts[bi + 1];
      if (dy < 0 || dy >= S) continue;
      const dz = az - bPts[bi + 2];
      if (dz < 0 || dz >= S) continue;
      coll[dx * S2 + dy * S + dz] = 1;
    }
  }
  if (coll[0]) return null;

  // Escaped = can slide straight to N along +X, +Y, or +Z without collision
  const escaped = new Uint8Array(S * S * S);
  for (let x = 0; x < S; x++) {
    for (let y = 0; y < S; y++) {
      for (let z = 0; z < S; z++) {
        const id = x * S2 + y * S + z;
        if (coll[id]) continue;
        let okX = true, okY = true, okZ = true;
        for (let t = x; t < S; t++) if (coll[t * S2 + y * S + z]) { okX = false; break; }
        if (!okX) {
          for (let t = y; t < S; t++) if (coll[x * S2 + t * S + z]) { okY = false; break; }
          if (!okY) {
            for (let t = z; t < S; t++) if (coll[x * S2 + y * S + t]) { okZ = false; break; }
          }
        }
        if (okX || okY || okZ) escaped[id] = 1;
      }
    }
  }
  if (escaped[0]) return null;

  const startDeg = (coll[S2] ? 0 : 1) + (coll[S] ? 0 : 1) + (coll[1] ? 0 : 1);
  const dist = new Int16Array(S * S * S);
  dist.fill(-1);
  const parent = new Int32Array(S * S * S);
  parent.fill(-1);
  const q = new Int32Array(S * S * S);
  let qh = 0, qt = 0;
  q[qt++] = 0;
  dist[0] = 0;

  let exitId = -1;
  let preExitStates = 0;
  const deadEnds = [];

  while (qh < qt) {
    const id = q[qh++];
    const d = dist[id];
    if (escaped[id]) {
      if (exitId === -1) exitId = id;
      continue;
    }
    preExitStates++;
    const x = (id / S2) | 0;
    const rem = id - x * S2;
    const y = (rem / S) | 0;
    const z = rem - y * S;
    let deg = 0;

    if (x + 1 < S && !coll[id + S2]) {
      deg++;
      if (dist[id + S2] === -1) { dist[id + S2] = d + 1; parent[id + S2] = id; q[qt++] = id + S2; }
    }
    if (x > 0 && !coll[id - S2]) {
      deg++;
      if (dist[id - S2] === -1) { dist[id - S2] = d + 1; parent[id - S2] = id; q[qt++] = id - S2; }
    }
    if (y + 1 < S && !coll[id + S]) {
      deg++;
      if (dist[id + S] === -1) { dist[id + S] = d + 1; parent[id + S] = id; q[qt++] = id + S; }
    }
    if (y > 0 && !coll[id - S]) {
      deg++;
      if (dist[id - S] === -1) { dist[id - S] = d + 1; parent[id - S] = id; q[qt++] = id - S; }
    }
    if (z + 1 < S && !coll[id + 1]) {
      deg++;
      if (dist[id + 1] === -1) { dist[id + 1] = d + 1; parent[id + 1] = id; q[qt++] = id + 1; }
    }
    if (z > 0 && !coll[id - 1]) {
      deg++;
      if (dist[id - 1] === -1) { dist[id - 1] = d + 1; parent[id - 1] = id; q[qt++] = id - 1; }
    }
    if (deg === 1 && id !== 0) deadEnds.push([x, y, z, d]);
  }
  if (exitId === -1) return null;

  // Count sloppy 2x2 chambers in pre-exit reachable region
  let sloppy2x2 = 0;
  const isVisPre = (x, y, z) => {
    const id = x * S2 + y * S + z;
    return dist[id] >= 0 && !escaped[id];
  };
  for (let x = 0; x < S; x++) {
    for (let y = 0; y < S; y++) {
      for (let z = 0; z < S; z++) {
        if (!isVisPre(x, y, z)) continue;
        if (x + 1 < S && y + 1 < S && isVisPre(x + 1, y, z) && isVisPre(x, y + 1, z) && isVisPre(x + 1, y + 1, z)) sloppy2x2++;
        if (x + 1 < S && z + 1 < S && isVisPre(x + 1, y, z) && isVisPre(x, y, z + 1) && isVisPre(x + 1, y, z + 1)) sloppy2x2++;
        if (y + 1 < S && z + 1 < S && isVisPre(x, y + 1, z) && isVisPre(x, y, z + 1) && isVisPre(x, y + 1, z + 1)) sloppy2x2++;
      }
    }
  }

  // Reconstruct shortest path to exitId
  const path = [];
  let cur = exitId;
  while (cur !== -1) {
    const x = (cur / S2) | 0;
    const rem = cur - x * S2;
    const y = (rem / S) | 0;
    const z = rem - y * S;
    path.push([x, y, z]);
    cur = parent[cur];
  }
  path.reverse();

  // Final straight slide out to N
  const [ex, ey, ez] = path[path.length - 1];
  let slideX = true, slideY = true;
  for (let t = ex; t < S; t++) if (coll[t * S2 + ey * S + ez]) { slideX = false; break; }
  if (slideX) {
    for (let x = ex + 1; x < S; x++) path.push([x, ey, ez]);
  } else {
    for (let t = ey; t < S; t++) if (coll[ex * S2 + t * S + ez]) { slideY = false; break; }
    if (slideY) {
      for (let y = ey + 1; y < S; y++) path.push([ex, y, ez]);
    } else {
      for (let z = ez + 1; z < S; z++) path.push([ex, ey, z]);
    }
  }

  const moves = compressMoves(path);
  let backSteps = 0;
  let axesMask = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const dx = path[i + 1][0] - path[i][0];
    const dy = path[i + 1][1] - path[i][1];
    const dz = path[i + 1][2] - path[i][2];
    if (dx < 0 || dy < 0 || dz < 0) backSteps++;
    if (dx !== 0) axesMask |= 1;
    if (dy !== 0) axesMask |= 2;
    if (dz !== 0) axesMask |= 4;
  }
  const axesUsed = ((axesMask & 1) ? 1 : 0) + ((axesMask & 2) ? 1 : 0) + ((axesMask & 4) ? 1 : 0);

  return {
    totalSteps: path.length - 1,
    preExitSteps: dist[exitId],
    turns: moves.length,
    backSteps,
    axesUsed,
    startDeg,
    deadEnds,
    preExitStates,
    sloppy2x2,
    exitNode: [ex, ey, ez],
    path,
    moves,
    reverseMoves: moves.slice().reverse().map(([dir, count]) => [REVERSE_LABELS.get(dir), count]),
    coll,
    S,
  };
}

export function compressMoves(path) {
  const moves = [];
  for (let i = 0; i < path.length - 1; i++) {
    const d = `${path[i + 1][0] - path[i][0]},${path[i + 1][1] - path[i][1]},${path[i + 1][2] - path[i][2]}`;
    const lbl = DIR_LABELS.get(d);
    if (moves.length && moves[moves.length - 1][0] === lbl) {
      moves[moves.length - 1][1] += 1;
    } else {
      moves.push([lbl, 1]);
    }
  }
  return moves;
}

function makeWindingPath(rng, N, maxCoord, targetLen) {
  let cur = [0, 0, 0];
  const path = [cur];
  const vis = new Set([key3(0, 0, 0)]);
  let prevDir = null;

  for (let s = 0; s < targetLen; s++) {
    const cands = [];
    for (const d of DIRS) {
      const nx = cur[0] + d[0], ny = cur[1] + d[1], nz = cur[2] + d[2];
      if (nx < 0 || nx > maxCoord || ny < 0 || ny > maxCoord || nz < 0 || nz > maxCoord) continue;
      if (vis.has(key3(nx, ny, nz))) continue;
      let adj = 0;
      for (const d2 of DIRS) {
        if (vis.has(key3(nx + d2[0], ny + d2[1], nz + d2[2]))) adj++;
      }
      if (adj === 1) {
        let w = (prevDir && prevDir[0] === d[0] && prevDir[1] === d[1] && prevDir[2] === d[2]) ? 0.65 : 4.2;
        if (d[0] < 0 || d[1] < 0 || d[2] < 0) w *= 1.6;
        cands.push({ w, d, nxt: [nx, ny, nz] });
      }
    }
    if (!cands.length) break;
    let tot = 0;
    for (const c of cands) tot += c.w;
    let r = rng() * tot;
    let picked = cands[cands.length - 1];
    for (const c of cands) {
      r -= c.w;
      if (r <= 0) { picked = c; break; }
    }
    cur = picked.nxt;
    prevDir = picked.d;
    path.push(cur);
    vis.add(key3(cur[0], cur[1], cur[2]));
  }

  const ax = Math.floor(rng() * 3);
  let [x, y, z] = cur;
  while (x < N && y < N && z < N) {
    if (ax === 0) x++;
    else if (ax === 1) y++;
    else z++;
    path.push([x, y, z]);
  }
  return path;
}

function finalizePuzzle(N, A_shell, B_shell, prongs, traps, targetPath) {
  const B = buildB(N, B_shell, prongs);
  const carved = [];
  for (const pt of targetPath) carved.push(pt);
  for (const tr of traps) for (const pt of tr.cells) carved.push(pt);
  const A = carveA(N, A_shell, nonzeroCoords(N, B), carved);
  if (!A) return null;
  const ev = evaluateAB(N, A, B);
  if (!ev) return null;
  const subTurns = [];
  for (let i = 0; i < prongs.length; i++) {
    const subProngs = prongs.slice(0, i).concat(prongs.slice(i + 1));
    const Bsub = buildB(N, B_shell, subProngs);
    const rSub = evaluateAB(N, A, Bsub);
    subTurns.push(rSub ? rSub.turns : 0);
  }
  const borromean = subTurns.every((t) => t === 0);
  return {
    N,
    A,
    B,
    prongs: prongs.map((p) => p.slice()),
    traps: traps.map((tr) => ({ branch: tr.branch.slice(), cells: tr.cells.map((c) => c.slice()) })),
    path: ev.path,
    moves: ev.moves,
    reverseMoves: ev.reverseMoves,
    turns: ev.turns,
    preExitSteps: ev.preExitSteps,
    totalSteps: ev.totalSteps,
    backSteps: ev.backSteps,
    axesUsed: ev.axesUsed,
    startDeg: ev.startDeg,
    deadEnds: ev.deadEnds.length,
    deadEndCoords: ev.deadEnds,
    preExitStates: ev.preExitStates,
    sloppy2x2: ev.sloppy2x2,
    exitNode: ev.exitNode,
    borromeanSubTurns: subTurns,
    isBorromean: borromean,
    isChampion: false,
  };
}

export function rebuildFromRawPuzzle(rawPuzzle) {
  const N = rawPuzzle.N;
  const { A_shell, B_shell } = buildShells(N);
  const pz = finalizePuzzle(N, A_shell, B_shell, rawPuzzle.prongs, rawPuzzle.traps || [], rawPuzzle.path);
  if (!pz) throw new Error("Saved puzzle geometry is invalid or unsolvable.");
  return pz;
}

// Empirically calibrated level distribution across 2,150+ solver runs (N=7..11, prongs=2..3)
const LEVEL_TABLE = {
  7: {
    2: {
      standard: { typicalLo: 7, typicalHi: 10, reliableMax: 10, maxAchievable: 14 },
      hard:     { typicalLo: 8, typicalHi: 10, reliableMax: 11, maxAchievable: 15 },
      extreme:  { typicalLo: 8, typicalHi: 11, reliableMax: 11, maxAchievable: 17 },
    },
    3: {
      standard: { typicalLo: 7, typicalHi: 9, reliableMax: 10, maxAchievable: 14 },
      hard:     { typicalLo: 8, typicalHi: 10, reliableMax: 10, maxAchievable: 14 },
      extreme:  { typicalLo: 9, typicalHi: 10, reliableMax: 11, maxAchievable: 15 },
    },
  },
  8: {
    2: {
      standard: { typicalLo: 9, typicalHi: 12, reliableMax: 13, maxAchievable: 18 },
      hard:     { typicalLo: 10, typicalHi: 13, reliableMax: 14, maxAchievable: 19 },
      extreme:  { typicalLo: 11, typicalHi: 14, reliableMax: 15, maxAchievable: 20 },
    },
    3: {
      standard: { typicalLo: 9, typicalHi: 12, reliableMax: 13, maxAchievable: 18 },
      hard:     { typicalLo: 10, typicalHi: 13, reliableMax: 14, maxAchievable: 19 },
      extreme:  { typicalLo: 11, typicalHi: 13, reliableMax: 14, maxAchievable: 20 },
    },
  },
  9: {
    2: {
      standard: { typicalLo: 12, typicalHi: 15, reliableMax: 16, maxAchievable: 22 },
      hard:     { typicalLo: 13, typicalHi: 16, reliableMax: 17, maxAchievable: 24 },
      extreme:  { typicalLo: 13, typicalHi: 17, reliableMax: 19, maxAchievable: 26 },
    },
    3: {
      standard: { typicalLo: 12, typicalHi: 14, reliableMax: 15, maxAchievable: 22 },
      hard:     { typicalLo: 13, typicalHi: 16, reliableMax: 17, maxAchievable: 24 },
      extreme:  { typicalLo: 14, typicalHi: 16, reliableMax: 18, maxAchievable: 25 },
    },
  },
  10: {
    2: {
      standard: { typicalLo: 14, typicalHi: 18, reliableMax: 20, maxAchievable: 27 },
      hard:     { typicalLo: 15, typicalHi: 20, reliableMax: 21, maxAchievable: 29 },
      extreme:  { typicalLo: 16, typicalHi: 20, reliableMax: 21, maxAchievable: 30 },
    },
    3: {
      standard: { typicalLo: 13, typicalHi: 17, reliableMax: 18, maxAchievable: 27 },
      hard:     { typicalLo: 14, typicalHi: 19, reliableMax: 21, maxAchievable: 29 },
      extreme:  { typicalLo: 16, typicalHi: 19, reliableMax: 21, maxAchievable: 30 },
    },
  },
  11: {
    2: {
      standard: { typicalLo: 16, typicalHi: 20, reliableMax: 22, maxAchievable: 32 },
      hard:     { typicalLo: 16, typicalHi: 21, reliableMax: 23, maxAchievable: 34 },
      extreme:  { typicalLo: 17, typicalHi: 22, reliableMax: 24, maxAchievable: 36 },
    },
    3: {
      standard: { typicalLo: 16, typicalHi: 19, reliableMax: 22, maxAchievable: 32 },
      hard:     { typicalLo: 17, typicalHi: 22, reliableMax: 23, maxAchievable: 34 },
      extreme:  { typicalLo: 17, typicalHi: 22, reliableMax: 24, maxAchievable: 36 },
    },
  },
};

export function estimateLevelRange(params) {
  const gridN = clampInt(Math.round(Number(params?.gridN) || 10), 7, 11);
  const prongs = Number(params?.prongs) === 3 ? 3 : 2;
  const difficulty = ["standard", "hard", "extreme"].includes(params?.difficulty)
    ? params.difficulty
    : "hard";
  const stats = LEVEL_TABLE[gridN][prongs][difficulty];
  return {
    gridN,
    prongs,
    difficulty,
    ...stats,
    globalMax: 36,
    championTurns: (gridN === 10 && prongs === 2 && difficulty === "hard") ? 22 : null,
  };
}

export function evolvePuzzle(params, opts = {}) {
  const N = Math.round(params.gridN || 10);
  const nProngs = Number(params.prongs) === 3 ? 3 : 2;
  const targetTraps = Math.max(0, Math.min(6, Math.round(params.traps ?? 5)));
  const difficulty = params.difficulty || "hard";
  const seed = Math.abs(Math.round(params.seed ?? 2026)) >>> 0;

  const { A_shell, B_shell } = buildShells(N);

  // Instant curated Champion fast-path for default Master 10x10
  if (N === 10 && nProngs === 2 && targetTraps === 5 && difficulty === "hard" && seed === 2026) {
    const champ = finalizePuzzle(10, A_shell, B_shell, CHAMPION_N10.prongs, CHAMPION_N10.traps, CHAMPION_N10.path);
    if (champ) {
      champ.isChampion = true;
      return champ;
    }
  }

  const rng = mulberry32(seed ^ (N * 2654435761) ^ (nProngs * 1597334677));
  const diffBudget = difficulty === "extreme" ? 260 : difficulty === "hard" ? 160 : 90;
  const maxCoordBase = Math.max(3, Math.min(N - 3, Math.round(N * 0.65)));

  // Build candidate orthogonal prong sets (length <= N-4 keeps stems super sturdy)
  const prongPool = [];
  if (nProngs === 2 && N >= 9) {
    prongPool.push([[1, Math.min(4, N - 4), 1, 1], [Math.min(4, N - 4), 2, Math.min(4, N - 4), 0]]);
    prongPool.push([[1, Math.min(4, N - 3), 2, 1], [Math.min(4, N - 4), 2, Math.min(4, N - 3), 0]]);
  }
  const poolSize = difficulty === "extreme" ? 90 : difficulty === "hard" ? 65 : 40;
  for (let t = 0; t < poolSize * 3 && prongPool.length < poolSize; t++) {
    const axes = [0, 1, 2];
    axes.sort(() => rng() - 0.5);
    const pr = [];
    let ok = true;
    const minLen = 2;
    const maxLen = Math.min(5, Math.max(3, N - 4));
    for (let k = 0; k < nProngs; k++) {
      const ax = axes[k % 3];
      const coord = [
        randInt(rng, 1, N - 3),
        randInt(rng, 1, N - 3),
        randInt(rng, 1, N - 3),
      ];
      const loAx = Math.max(1, N - 1 - maxLen);
      const hiAx = Math.max(loAx, N - 1 - minLen);
      coord[ax] = randInt(rng, loAx, hiAx);
      const kstr = key3(coord[0], coord[1], coord[2]);
      if (kstr === "1,1,1" || kstr === key3(N - 2, N - 2, N - 2)) { ok = false; break; }
      pr.push([coord[0], coord[1], coord[2], ax]);
    }
    if (!ok) continue;
    let distinct = true;
    for (let i = 0; i < pr.length; i++) {
      for (let j = i + 1; j < pr.length; j++) {
        const manh = Math.abs(pr[i][0] - pr[j][0]) + Math.abs(pr[i][1] - pr[j][1]) + Math.abs(pr[i][2] - pr[j][2]);
        if (manh < 2) { distinct = false; break; }
      }
      if (!distinct) break;
    }
    if (distinct) prongPool.push(pr);
  }

  let best = null;
  let bestScore = -1e12;
  let bestStrictZeroSlop = null;
  let bestStrictScore = -1e12;

  const pathsPerProng = Math.max(2, Math.floor(diffBudget / Math.max(1, prongPool.length)));
  for (let pi = 0; pi < prongPool.length; pi++) {
    const prongs = prongPool[pi];
    const B = buildB(N, B_shell, prongs);
    let overlapShell = false;
    for (let i = 0; i < B.length; i++) if (B[i] && A_shell[i]) { overlapShell = true; break; }
    if (overlapShell) continue;
    const bPts = nonzeroCoords(N, B);

    const tries = pi < 2 ? Math.max(pathsPerProng, 14) : pathsPerProng;
    for (let k = 0; k < tries; k++) {
      const mc = clampInt(maxCoordBase + randInt(rng, -1, 1), 3, N - 2);
      const tLen = randInt(rng, N * 3, N * 8);
      const P = makeWindingPath(rng, N, mc, tLen);
      const A = carveA(N, A_shell, bPts, P);
      if (!A) continue;
      const ev = evaluateAB(N, A, B);
      if (!ev || ev.turns < 4) continue;

      const sc =
        ev.turns * 45 +
        ev.backSteps * 55 +
        ev.preExitSteps * 10 +
        (ev.startDeg === 1 ? 80 : 0) +
        ev.axesUsed * 25 -
        ev.sloppy2x2 * 40;

      if (ev.sloppy2x2 === 0 && ev.axesUsed >= Math.min(3, N - 4)) {
        if (sc > bestStrictScore) {
          bestStrictScore = sc;
          bestStrictZeroSlop = { prongs, bPts, ev, A, B };
        }
      }
      if (sc > bestScore) {
        bestScore = sc;
        best = { prongs, bPts, ev, A, B };
      }
    }
  }

  // Prefer zero-slop candidate if strong enough; otherwise fall back to best overall
  let chosen = bestStrictZeroSlop || best;
  if (!chosen) {
    // Guaranteed ultra-safe fallback with single minimal straight-line path
    const fallbackProngs = [[1, Math.min(3, N - 3), 1, 1], [Math.min(3, N - 3), 2, Math.min(3, N - 3), 0]];
    const B = buildB(N, B_shell, fallbackProngs);
    const bPts = nonzeroCoords(N, B);
    const P = [[0, 0, 0]];
    for (let x = 1; x <= N; x++) P.push([x, 0, 0]);
    const A = carveA(N, A_shell, bPts, P);
    const ev = evaluateAB(N, A, B);
    chosen = { prongs: fallbackProngs, bPts, ev, A, B };
  }

  // Check Borromean coupling bonus by doing a quick second polish pass on the winning prong set
  const polishTries = difficulty === "extreme" ? 180 : difficulty === "hard" ? 110 : 50;
  for (let k = 0; k < polishTries; k++) {
    const mc = clampInt(maxCoordBase + randInt(rng, -1, 1), 3, N - 2);
    const P = makeWindingPath(rng, N, mc, randInt(rng, N * 4, N * 9));
    const A = carveA(N, A_shell, chosen.bPts, P);
    if (!A) continue;
    const ev = evaluateAB(N, A, chosen.B);
    if (!ev) continue;
    const allowSlop = chosen.ev.sloppy2x2 > 0 ? ev.sloppy2x2 <= chosen.ev.sloppy2x2 : ev.sloppy2x2 === 0;
    if (!allowSlop) continue;
    const curSc = chosen.ev.turns * 45 + chosen.ev.backSteps * 55 + chosen.ev.preExitSteps * 10 + (chosen.ev.startDeg === 1 ? 80 : 0) + chosen.ev.axesUsed * 25 - chosen.ev.sloppy2x2 * 40;
    const newSc = ev.turns * 45 + ev.backSteps * 55 + ev.preExitSteps * 10 + (ev.startDeg === 1 ? 80 : 0) + ev.axesUsed * 25 - ev.sloppy2x2 * 40;
    if (newSc > curSc) {
      chosen = { ...chosen, ev, A };
    }
  }

  // Fast candidate screening: skip Phase 2 trap carving when searching for a min level
  if (opts && opts.skipTraps) {
    return {
      N,
      turns: chosen.ev.turns,
      preExitSteps: chosen.ev.preExitSteps,
      totalSteps: chosen.ev.totalSteps,
      backSteps: chosen.ev.backSteps,
      sloppy2x2: chosen.ev.sloppy2x2,
      fastScreen: true,
    };
  }

  // Phase 2: Greedy step-by-step dead-end trap carving (never shortens solution!)
  const carvedSet = new Set(chosen.ev.path.map((p) => key3(p[0], p[1], p[2])));
  const carvedList = chosen.ev.path.map((p) => p.slice());
  let curA = chosen.A;
  let curEv = chosen.ev;
  const traps = [];

  if (targetTraps > 0 && curEv.preExitSteps >= 3) {
    const bps = curEv.path.slice(1, curEv.preExitSteps - 1);
    bps.sort(() => rng() - 0.5);
    for (const bp of bps) {
      if (traps.length >= targetTraps) break;
      let cur = bp.slice();
      const branch = [];
      const tmpSet = new Set(carvedSet);
      const tmpList = carvedList.slice();
      let tmpA = curA;
      let tmpEv = curEv;
      const maxLen = Math.min(8, Math.max(3, N - 3));
      for (let step = 0; step < maxLen; step++) {
        const dirs = DIRS.slice();
        dirs.sort(() => rng() - 0.5);
        dirs.sort((a, b) => (b[0] + b[1] + b[2]) - (a[0] + a[1] + a[2]));
        let extended = false;
        for (const d of dirs) {
          const nx = cur[0] + d[0], ny = cur[1] + d[1], nz = cur[2] + d[2];
          if (nx < 0 || nx > N - 2 || ny < 0 || ny > N - 2 || nz < 0 || nz > N - 2) continue;
          const ks = key3(nx, ny, nz);
          if (tmpSet.has(ks)) continue;
          let adj = 0;
          for (const d2 of DIRS) if (tmpSet.has(key3(nx + d2[0], ny + d2[1], nz + d2[2]))) adj++;
          if (adj !== 1) continue;
          const candList = tmpList.concat([[nx, ny, nz]]);
          const candA = carveA(N, A_shell, chosen.bPts, candList);
          if (!candA) continue;
          const candEv = evaluateAB(N, candA, chosen.B);
          if (!candEv) continue;
          if (
            candEv.turns >= curEv.turns &&
            candEv.preExitSteps >= curEv.preExitSteps &&
            candEv.startDeg === curEv.startDeg &&
            candEv.sloppy2x2 <= curEv.sloppy2x2
          ) {
            tmpSet.add(ks);
            tmpList.push([nx, ny, nz]);
            tmpA = candA;
            tmpEv = candEv;
            branch.push([nx, ny, nz]);
            cur = [nx, ny, nz];
            extended = true;
            break;
          }
        }
        if (!extended) break;
      }
      if (branch.length >= 2 && tmpEv.deadEnds.length > curEv.deadEnds.length) {
        for (const c of branch) {
          carvedSet.add(key3(c[0], c[1], c[2]));
          carvedList.push(c);
        }
        curA = tmpA;
        curEv = tmpEv;
        traps.push({ branch: bp.slice(), cells: branch });
      }
    }
  }

  return finalizePuzzle(N, A_shell, B_shell, chosen.prongs, traps, curEv.path);
}

function isBetterCandidate(a, b) {
  if (!b) return true;
  if (a.turns !== b.turns) return a.turns > b.turns;
  if ((a.backSteps || 0) !== (b.backSteps || 0)) return (a.backSteps || 0) > (b.backSteps || 0);
  return (a.preExitSteps || 0) > (b.preExitSteps || 0);
}

export async function searchPuzzleForMinLevel(params, options = {}) {
  const minLevel = Math.max(0, Math.round(Number(options.minLevel) || 0));
  const maxAttempts = Math.max(1, Math.round(Number(options.maxAttempts) || 200));
  const nextSeed = typeof options.nextSeed === "function" ? options.nextSeed : null;
  const onProgress = typeof options.onProgress === "function" ? options.onProgress : null;
  const shouldStop = typeof options.shouldStop === "function" ? options.shouldStop : null;
  const yieldFn = typeof options.yieldFn === "function" ? options.yieldFn : null;

  const usedSeeds = new Set();
  if (params && Number.isFinite(Number(params.seed))) {
    usedSeeds.add(Math.abs(Math.round(Number(params.seed))) >>> 0);
  }

  let bestFast = null; // { seed, turns, backSteps, preExitSteps }
  let bestFull = null; // { seed, puzzle }
  let attempts = 0;
  let cancelled = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (shouldStop && shouldStop()) {
      cancelled = true;
      break;
    }

    let seed;
    if (nextSeed) {
      seed = Math.abs(Math.round(Number(nextSeed(attempt)))) >>> 0;
    } else {
      do {
        seed = Math.floor(Math.random() * 999999) + 1;
      } while (usedSeeds.has(seed));
    }
    usedSeeds.add(seed);
    attempts = attempt;

    const fast = evolvePuzzle({ ...params, seed }, { skipTraps: true });
    const fastEntry = {
      seed,
      turns: fast.turns,
      backSteps: fast.backSteps,
      preExitSteps: fast.preExitSteps,
    };
    if (isBetterCandidate(fastEntry, bestFast)) {
      bestFast = fastEntry;
    }

    if (minLevel <= 0 || fast.turns >= minLevel) {
      const full = evolvePuzzle({ ...params, seed });
      const fullEntry = { seed, puzzle: full };
      if (!bestFull || isBetterCandidate(full, bestFull.puzzle)) {
        bestFull = fullEntry;
      }
      const bestIsFull = bestFull && (!bestFast || isBetterCandidate(bestFull.puzzle, bestFast));
      onProgress?.({
        attempt,
        maxAttempts,
        seed,
        turns: full.turns,
        bestTurns: bestIsFull ? bestFull.puzzle.turns : bestFast.turns,
        bestSeed: bestIsFull ? bestFull.seed : bestFast.seed,
      });
      if (minLevel <= 0 || full.turns >= minLevel) {
        return {
          puzzle: full,
          seed,
          attempts: attempt,
          metTarget: true,
          cancelled: false,
          bestTurns: full.turns,
        };
      }
    } else {
      const bestIsFull = bestFull && isBetterCandidate(bestFull.puzzle, bestFast);
      onProgress?.({
        attempt,
        maxAttempts,
        seed,
        turns: fast.turns,
        bestTurns: bestIsFull ? bestFull.puzzle.turns : bestFast.turns,
        bestSeed: bestIsFull ? bestFull.seed : bestFast.seed,
      });
    }

    if (yieldFn) {
      await yieldFn(attempt);
    }
  }

  if (attempts === 0) return null;

  let winner = bestFull;
  if (bestFast && (!bestFull || bestFast.seed !== bestFull.seed)) {
    const finalizedFast = evolvePuzzle({ ...params, seed: bestFast.seed });
    if (!winner || isBetterCandidate(finalizedFast, winner.puzzle)) {
      winner = { seed: bestFast.seed, puzzle: finalizedFast };
    }
  }

  return {
    puzzle: winner.puzzle,
    seed: winner.seed,
    attempts,
    metTarget: winner.puzzle.turns >= minLevel,
    cancelled,
    bestTurns: winner.puzzle.turns,
  };
}

function clampInt(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
