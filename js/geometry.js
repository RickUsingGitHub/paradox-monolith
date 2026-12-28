/**
 * Paradox Monolith Studio — Exact manifold-3d WASM Solid Builder, Breakaway Tripod Fins,
 * Slicer Overhang/Floating-Island Audit, Tipping-Angle Physics & Continuous Collision Check.
 */

const SQRT2 = Math.SQRT2;
const SQRT3 = Math.sqrt(3.0);

// Orthonormal print frames (det = +1)
export const U_Z = [1 / SQRT3, 1 / SQRT3, 1 / SQRT3];
export const U_X = [1 / SQRT2, -1 / SQRT2, 0];
export const U_Y = cross3(U_Z, U_X);

// R_A maps [+1,+1,+1] -> +Z (Piece A upright on its bottom corner pedestal)
export const R_A = [U_X, U_Y, U_Z];
// R_B maps [-1,-1,-1] -> +Z (Piece B upright upside-down on its top corner pedestal)
export const R_B = [U_X, [-U_Y[0], -U_Y[1], -U_Y[2]], [-U_Z[0], -U_Z[1], -U_Z[2]]];

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function mat3ToColMajorMat4(R, t = [0, 0, 0]) {
  // manifold-3d transform() uses 16-element column-major matrix
  return [
    R[0][0], R[1][0], R[2][0], 0,
    R[0][1], R[1][1], R[2][1], 0,
    R[0][2], R[1][2], R[2][2], 0,
    t[0],    t[1],    t[2],    1,
  ];
}

function mulMat3Vec(R, v) {
  return [
    R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
    R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
    R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2],
  ];
}

export function extractMesh(mf) {
  const m = mf.getMesh();
  const numProp = m.numProp;
  const nVerts = (m.vertProperties.length / numProp) | 0;
  let verts;
  if (numProp === 3) {
    verts = new Float32Array(m.vertProperties);
  } else {
    verts = new Float32Array(nVerts * 3);
    for (let i = 0; i < nVerts; i++) {
      verts[i * 3] = m.vertProperties[i * numProp];
      verts[i * 3 + 1] = m.vertProperties[i * numProp + 1];
      verts[i * 3 + 2] = m.vertProperties[i * numProp + 2];
    }
  }
  const indices = new Uint32Array(m.triVerts);
  return { verts, indices };
}

function buildRawManifold(wasm, N, grid, L, V, C, sTrunc, bevel) {
  const { Manifold } = wasm;
  const base = Manifold.cube([L, L, L], false);
  const empties = [];
  const boxSize = V + 2 * C;
  let p = 0;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      for (let k = 0; k < N; k++, p++) {
        if (!grid[p]) {
          empties.push(
            Manifold.cube([boxSize, boxSize, boxSize], false).translate([i * V - C, j * V - C, k * V - C])
          );
        }
      }
    }
  }
  let part;
  if (empties.length > 0) {
    const emptyUnion = Manifold.union(empties);
    part = Manifold.difference(base, emptyUnion);
    base.delete();
    emptyUnion.delete();
    for (const e of empties) e.delete();
  } else {
    part = base;
  }

  // Opposite corner truncations (flat equilateral triangle pedestals)
  const n1 = [1 / SQRT3, 1 / SQRT3, 1 / SQRT3];
  const n2 = [-1 / SQRT3, -1 / SQRT3, -1 / SQRT3];
  const t1 = part.trimByPlane(n1, sTrunc / SQRT3);
  part.delete();
  let cur = t1.trimByPlane(n2, -(3 * L - sTrunc) / SQRT3);
  t1.delete();

  // 6 vertical (0-deg overhang) Petrie equator edge bevels
  if (bevel > 0.01) {
    const edgeNormals = [
      [1, -1, 0], [-1, 1, 0],
      [0, 1, -1], [0, -1, 1],
      [-1, 0, 1], [1, 0, -1],
    ];
    const offset = -(L - bevel) / SQRT2;
    for (const en of edgeNormals) {
      const nv = [en[0] / SQRT2, en[1] / SQRT2, en[2] / SQRT2];
      const next = cur.trimByPlane(nv, offset);
      cur.delete();
      cur = next;
    }
  }

  return cur;
}

function orientToPrintFrame(mf, R) {
  const rot = mf.transform(mat3ToColMajorMat4(R));
  const bb = rot.boundingBox();
  const tx = -(bb.min[0] + bb.max[0]) * 0.5;
  const ty = -(bb.min[1] + bb.max[1]) * 0.5;
  const tz = -bb.min[2];
  const out = rot.translate([tx, ty, tz]);
  rot.delete();
  return out;
}

function buildTripodFins(wasm, partP, R, sign, sTrunc, params) {
  const { Manifold, CrossSection } = wasm;
  if (params.finMode === "off") return null;

  const mesh = extractMesh(partP);
  const verts = mesh.verts;
  // Exact area-weighted centroid of the z < 0.05 base polygon (immune to extra collinear vertices!)
  const basePts = [];
  for (let i = 0; i < verts.length; i += 3) {
    if (verts[i + 2] < 0.05) basePts.push([verts[i], verts[i + 1]]);
  }
  if (basePts.length < 3) return null;
  const hull = convexHull2D(basePts);
  let cx = 0, cy = 0, area2 = 0;
  for (let i = 0; i < hull.length; i++) {
    const p0 = hull[i], p1 = hull[(i + 1) % hull.length];
    const cr = p0[0] * p1[1] - p1[0] * p0[1];
    area2 += cr;
    cx += (p0[0] + p1[0]) * cr;
    cy += (p0[1] + p1[1]) * cr;
  }
  if (Math.abs(area2) < 1e-6) return null;
  cx /= (3 * area2);
  cy /= (3 * area2);

  const r0 = sTrunc * Math.sqrt(2.0 / 3.0);
  const finReach = params.finReach;
  const finThick = params.finThick;
  const finNeck = params.finNeck;
  const padW = params.finPadWidth;
  const padH = 1.0;

  const finSolids = [];
  const tipPts = [];

  for (let k = 0; k < 3; k++) {
    const e = [0, 0, 0];
    e[k] = sign;
    const dPrint = mulMat3Vec(R, e);
    const az = Math.atan2(dPrint[1], dPrint[0]);
    const cosA = Math.cos(az);
    const sinA = Math.sin(az);

    // Measure actual spine radial reach from vertices along this azimuth
    let rMaxPart = r0 + 5.0;
    for (let i = 0; i < verts.length; i += 3) {
      const rx = verts[i] - cx;
      const ry = verts[i + 1] - cy;
      const pr = rx * cosA + ry * sinA;
      const pt = Math.abs(-rx * sinA + ry * cosA);
      if (pt < 2.2 && pr > r0 - 1.0 && pr > rMaxPart) rMaxPart = pr;
    }

    const rOuter = r0 + (rMaxPart - r0) * finReach;
    const zOuter = (rOuter - r0) / SQRT2;
    const rIn = Math.max(2.0, r0 - 1.2);
    const rPadOut = rOuter + 2.0;

    // 1. Bed anchor skate pad (z in [0, padH])
    const pad = Manifold.cube([rPadOut - rIn, padW, padH], false).translate([rIn, -padW * 0.5, 0]);

    // 2. Vertical stiffener web (thickness finThick, stops 0.8 mm below spine)
    const zWebHi = Math.max(padH + 0.5, zOuter - 0.8);
    const rWebStart = Math.max(rIn + 0.6, r0 + (padH + 0.8) * SQRT2);
    const webPoly = rWebStart < rOuter - 0.6
      ? [[rIn, 0], [rOuter, 0], [rOuter, zWebHi], [rWebStart, padH], [rIn, padH]]
      : [[rIn, 0], [rOuter, 0], [rOuter, zWebHi], [rIn, padH]];
    const webCs = new CrossSection([webPoly]);
    const web = Manifold.extrude(webCs, finThick).translate([0, 0, -finThick * 0.5]).rotate([90, 0, 0]);
    webCs.delete();

    // 3. Thin breakaway knife-edge neck fusing +0.45 mm into the 35.26° spine
    const neckPoly = [
      [rIn, 0],
      [rOuter, 0],
      [rOuter, zOuter + 0.45],
      [Math.max(rIn, r0 - 0.5), 0.45],
    ];
    const neckCs = new CrossSection([neckPoly]);
    const neck = Manifold.extrude(neckCs, finNeck).translate([0, 0, -finNeck * 0.5]).rotate([90, 0, 0]);
    neckCs.delete();

    const u = Manifold.union([pad, web, neck]);
    pad.delete(); web.delete(); neck.delete();

    const finRot = u.rotate([0, 0, (az * 180) / Math.PI]).translate([cx, cy, 0]);
    u.delete();
    finSolids.push(finRot);
    tipPts.push([cx + rOuter * cosA, cy + rOuter * sinA]);
  }

  // Optional bed-level triangular tie ring linking the 3 skate tips (z = 0..0.8 mm)
  if (params.finMode === "tripod_ring") {
    const barW = 2.8;
    const barH = 0.8;
    for (let k = 0; k < 3; k++) {
      const p0 = tipPts[k];
      const p1 = tipPts[(k + 1) % 3];
      const dx = p1[0] - p0[0];
      const dy = p1[1] - p0[1];
      const len = Math.hypot(dx, dy);
      const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
      const bar = Manifold.cube([len + 2.0, barW, barH], false)
        .translate([-1.0, -barW * 0.5, 0])
        .rotate([0, 0, ang])
        .translate([p0[0], p0[1], 0]);
      finSolids.push(bar);
    }
  }

  const allFins = Manifold.union(finSolids);
  for (const s of finSolids) s.delete();
  return allFins;
}

// Pure-JS signed tetrahedron center of mass + volume
function computeMassProperties(verts, indices) {
  let vol6 = 0;
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3, i1 = indices[i + 1] * 3, i2 = indices[i + 2] * 3;
    const x0 = verts[i0], y0 = verts[i0 + 1], z0 = verts[i0 + 2];
    const x1 = verts[i1], y1 = verts[i1 + 1], z1 = verts[i1 + 2];
    const x2 = verts[i2], y2 = verts[i2 + 1], z2 = verts[i2 + 2];
    const v =
      x0 * (y1 * z2 - z1 * y2) -
      y0 * (x1 * z2 - z1 * x2) +
      z0 * (x1 * y2 - y1 * x2);
    vol6 += v;
    cx += v * (x0 + x1 + x2);
    cy += v * (y0 + y1 + y2);
    cz += v * (z0 + z1 + z2);
  }
  const vol = Math.abs(vol6) / 6.0;
  if (Math.abs(vol6) < 1e-9) return { volMm3: 0, com: [0, 0, 0] };
  return {
    volMm3: vol,
    com: [cx / (4 * vol6), cy / (4 * vol6), cz / (4 * vol6)],
  };
}

// Pure-JS 2D Andrew's monotone chain convex hull (guaranteed CCW)
function convexHull2D(points) {
  if (points.length < 3) return points.slice();
  const pts = points.slice().sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [];
  for (const p of pts) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
    lo.push(p);
  }
  const hi = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop();
    hi.push(p);
  }
  lo.pop();
  hi.pop();
  return lo.concat(hi);
}

function auditTipping(mesh) {
  const { verts, indices } = mesh;
  const { volMm3, com } = computeMassProperties(verts, indices);
  const basePts = [];
  for (let i = 0; i < verts.length; i += 3) {
    if (verts[i + 2] < 0.05) basePts.push([verts[i], verts[i + 1]]);
  }
  const hull = convexHull2D(basePts);
  let minMargin = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const p0 = hull[i];
    const p1 = hull[(i + 1) % hull.length];
    const ex = p1[0] - p0[0];
    const ey = p1[1] - p0[1];
    const len = Math.hypot(ex, ey);
    if (len < 1e-6) continue;
    const nx = -ey / len;
    const ny = ex / len;
    const d = (com[0] - p0[0]) * nx + (com[1] - p0[1]) * ny;
    if (d < minMargin) minMargin = d;
  }
  const tipAngleDeg = com[2] > 1e-6 ? (Math.atan2(minMargin, com[2]) * 180) / Math.PI : 90;
  return {
    volCm3: volMm3 / 1000,
    com,
    comMarginMm: Number.isFinite(minMargin) ? minMargin : 0,
    tipAngleDeg,
  };
}

function auditSlicer(wasm, mf, mesh) {
  const bb = mf.boundingBox();
  const zMax = bb.max[2];
  let prevCs = mf.slice(0.05);
  let floatingIslands = 0;
  for (let z = 0.25; z < zMax - 0.15; z += 0.5) {
    const cs = mf.slice(z);
    const islands = cs.decompose();
    for (const isl of islands) {
      const ov = wasm.CrossSection.intersection(isl, prevCs);
      if (ov.area() <= 1e-6) floatingIslands++;
      ov.delete();
      isl.delete();
    }
    prevCs.delete();
    prevCs = cs;
  }
  prevCs.delete();

  // Overhang angles from face normals (excluding flat bottom face z <= 0.05)
  const { verts, indices } = mesh;
  let maxOhDeg = 0;
  let facesOver45 = 0;
  const sin45 = Math.SQRT1_2;
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3, i1 = indices[i + 1] * 3, i2 = indices[i + 2] * 3;
    const maxZ = Math.max(verts[i0 + 2], verts[i1 + 2], verts[i2 + 2]);
    if (maxZ <= 0.05) continue;
    const ax = verts[i1] - verts[i0], ay = verts[i1 + 1] - verts[i0 + 1], az = verts[i1 + 2] - verts[i0 + 2];
    const bx = verts[i2] - verts[i0], by = verts[i2 + 1] - verts[i0 + 1], bz = verts[i2 + 2] - verts[i0 + 2];
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-9) continue;
    const uz = nz / len;
    if (uz < -0.01) {
      const oh = (Math.asin(Math.min(1, -uz)) * 180) / Math.PI;
      if (oh > maxOhDeg) maxOhDeg = oh;
      if (uz < -sin45 - 0.005) facesOver45++;
    }
  }

  return {
    bbox: [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]],
    comps: mf.decompose().length,
    status: mf.status(),
    maxOverhangDeg: maxOhDeg,
    facesOver45,
    floatingIslands,
  };
}

export function buildMonolithGeometry(wasm, params, puzzle, options = {}) {
  const { Manifold } = wasm;
  const N = puzzle.N;
  const L = params.cubeSize;
  const V = L / N;
  const C = params.clearance * 0.5;
  const sTrunc = params.pedestalVoxels * V;
  const runCollisionCheck = options.collisionCheck !== false;

  // 1. Raw solids in cube coordinates [0, L]^3
  const rawA = buildRawManifold(wasm, N, puzzle.A, L, V, C, sTrunc, params.bevel);
  const rawB = buildRawManifold(wasm, N, puzzle.B, L, V, C, sTrunc, params.bevel);

  // 2. Continuous half-step collision check along solution path (+ traps if requested)
  let maxOverlapMm3 = 0;
  if (runCollisionCheck) {
    for (let i = 0; i < puzzle.path.length - 1; i++) {
      const p1 = puzzle.path[i];
      const p2 = puzzle.path[i + 1];
      for (const t of [0.0, 0.5, 1.0]) {
        const dx = (p1[0] * (1 - t) + p2[0] * t) * V;
        const dy = (p1[1] * (1 - t) + p2[1] * t) * V;
        const dz = (p1[2] * (1 - t) + p2[2] * t) * V;
        const bT = rawB.translate([dx, dy, dz]);
        const inter = Manifold.intersection(rawA, bT);
        const vol = inter.volume();
        if (vol > maxOverlapMm3) maxOverlapMm3 = vol;
        inter.delete();
        bT.delete();
      }
    }
    if (options.checkTraps) {
      for (const tr of puzzle.traps) {
        const seq = [tr.branch].concat(tr.cells);
        for (let i = 0; i < seq.length - 1; i++) {
          const p1 = seq[i], p2 = seq[i + 1];
          for (const t of [0.0, 0.5, 1.0]) {
            const dx = (p1[0] * (1 - t) + p2[0] * t) * V;
            const dy = (p1[1] * (1 - t) + p2[1] * t) * V;
            const dz = (p1[2] * (1 - t) + p2[2] * t) * V;
            const bT = rawB.translate([dx, dy, dz]);
            const inter = Manifold.intersection(rawA, bT);
            const vol = inter.volume();
            if (vol > maxOverlapMm3) maxOverlapMm3 = vol;
            inter.delete();
            bT.delete();
          }
        }
      }
    }
  }

  // 3. Standing assembled frame (resting on Piece A's truncated corner pedestal at z = 0)
  const rotMatA = mat3ToColMajorMat4(R_A);
  const asmATmp = rawA.transform(rotMatA);
  const asmBTmp = rawB.transform(rotMatA);
  const bbA_asm = asmATmp.boundingBox();
  const bbB_asm = asmBTmp.boundingBox();
  const asmMinX = Math.min(bbA_asm.min[0], bbB_asm.min[0]);
  const asmMaxX = Math.max(bbA_asm.max[0], bbB_asm.max[0]);
  const asmMinY = Math.min(bbA_asm.min[1], bbB_asm.min[1]);
  const asmMaxY = Math.max(bbA_asm.max[1], bbB_asm.max[1]);
  const asmMinZ = Math.min(bbA_asm.min[2], bbB_asm.min[2]);
  const asmShift = [-(asmMinX + asmMaxX) * 0.5, -(asmMinY + asmMaxY) * 0.5, -asmMinZ];
  const asmAMf = asmATmp.translate(asmShift);
  const asmBMf = asmBTmp.translate(asmShift);
  asmATmp.delete();
  asmBTmp.delete();

  // 4. Print orientation solids (bare + breakaway tripod stabilizer fins)
  const printABareMf = orientToPrintFrame(rawA, R_A);
  const printBBareMf = orientToPrintFrame(rawB, R_B);
  const finsAMf = buildTripodFins(wasm, printABareMf, R_A, +1.0, sTrunc, params);
  const finsBMf = buildTripodFins(wasm, printBBareMf, R_B, -1.0, sTrunc, params);

  const printAFusedMf = finsAMf ? Manifold.union([printABareMf, finsAMf]) : printABareMf;
  const printBFusedMf = finsBMf ? Manifold.union([printBBareMf, finsBMf]) : printBBareMf;

  // Cleanly extract all meshes
  const asmA = extractMesh(asmAMf);
  const asmB = extractMesh(asmBMf);
  const bareA = extractMesh(printABareMf);
  const bareB = extractMesh(printBBareMf);
  const finsA = finsAMf ? extractMesh(finsAMf) : null;
  const finsB = finsBMf ? extractMesh(finsBMf) : null;
  const printA = finsAMf ? extractMesh(printAFusedMf) : bareA;
  const printB = finsBMf ? extractMesh(printBFusedMf) : bareB;

  // 5. Audits (tipping angle bare vs fused, slicer overhang + floating islands)
  const bareTipA = auditTipping(bareA);
  const bareTipB = auditTipping(bareB);
  const tipA = finsAMf ? auditTipping(printA) : bareTipA;
  const tipB = finsBMf ? auditTipping(printB) : bareTipB;
  const slicerA = auditSlicer(wasm, printAFusedMf, printA);
  const slicerB = auditSlicer(wasm, printBFusedMf, printB);

  // Pedestal side length at z = 0.05
  const pedAreaA = printABareMf.slice(0.05).area();
  const pedSideMm = Math.sqrt((4 * pedAreaA) / SQRT3);

  // Plate spacing (side-by-side along X with 14 mm clearance)
  const bbPA = printAFusedMf.boundingBox();
  const bbPB = printBFusedMf.boundingBox();
  const wA = bbPA.max[0] - bbPA.min[0];
  const wB = bbPB.max[0] - bbPB.min[0];
  const plateGap = 14.0;
  const plateOffsetA = [-(wB + plateGap) * 0.5, 0, 0];
  const plateOffsetB = [(wA + plateGap) * 0.5, 0, 0];

  // Exploded offset in cube frame (along true +X exit axis + gentle lift to showcase twin prongs)
  const expOffsetCube = [L + 14.0, 10.0, 8.0];
  const expOffsetStanding = mulMat3Vec(R_A, expOffsetCube);

  // Approximate print mass (35% effective solid fill × 1.24 g/cm³ PLA)
  const gramsA = tipA.volCm3 * 0.35 * 1.24;
  const gramsB = tipB.volCm3 * 0.35 * 1.24;

  // Cleanup WASM handles
  rawA.delete();
  rawB.delete();
  asmAMf.delete();
  asmBMf.delete();
  if (finsAMf) { printAFusedMf.delete(); finsAMf.delete(); }
  if (finsBMf) { printBFusedMf.delete(); finsBMf.delete(); }
  printABareMf.delete();
  printBBareMf.delete();

  // Compute standing-frame step translation helper for 3D solve animation
  const getSolveOffsetStanding = (stepFloat) => {
    const maxS = puzzle.path.length - 1;
    const clamped = Math.max(0, Math.min(maxS, stepFloat));
    const i0 = Math.floor(clamped);
    const i1 = Math.min(maxS, i0 + 1);
    const f = clamped - i0;
    const p0 = puzzle.path[i0];
    const p1 = puzzle.path[i1];
    const cubeVec = [
      (p0[0] + (p1[0] - p0[0]) * f) * V,
      (p0[1] + (p1[1] - p0[1]) * f) * V,
      (p0[2] + (p1[2] - p0[2]) * f) * V,
    ];
    return mulMat3Vec(R_A, cubeVec);
  };

  return {
    V,
    L,
    pedSideMm,
    asmA,
    asmB,
    bareA,
    bareB,
    finsA,
    finsB,
    printA,
    printB,
    plateOffsetA,
    plateOffsetB,
    expOffsetStanding,
    getSolveOffsetStanding,
    audit: {
      pieceA: {
        ...slicerA,
        ...tipA,
        bareTipAngleDeg: bareTipA.tipAngleDeg,
        bareComMarginMm: bareTipA.comMarginMm,
        grams: gramsA,
      },
      pieceB: {
        ...slicerB,
        ...tipB,
        bareTipAngleDeg: bareTipB.tipAngleDeg,
        bareComMarginMm: bareTipB.comMarginMm,
        grams: gramsB,
      },
      maxOverhangDeg: Math.max(slicerA.maxOverhangDeg, slicerB.maxOverhangDeg),
      facesOver45: slicerA.facesOver45 + slicerB.facesOver45,
      floatingIslands: slicerA.floatingIslands + slicerB.floatingIslands,
      minTipAngleDeg: Math.min(tipA.tipAngleDeg, tipB.tipAngleDeg),
      maxOverlapMm3,
      pedSideMm,
      totalGrams: gramsA + gramsB,
      plateWidthMm: wA + wB + plateGap,
      plateDepthMm: Math.max(slicerA.bbox[1], slicerB.bbox[1]),
      fitsBed:
        wA + wB + plateGap <= params.bedX &&
        Math.max(slicerA.bbox[1], slicerB.bbox[1]) <= params.bedY,
    },
  };
}
