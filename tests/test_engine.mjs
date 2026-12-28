/**
 * Automated Engine Test Suite for Paradox Monolith Studio.
 * Run: node tests/test_engine.mjs
 */

import assert from "node:assert/strict";
import Module from "../vendor/manifold.js";
import { DEFAULT_PARAMS, clampParams, paramsFromHash, paramsToHash, parseDesign, serializeDesign } from "../js/params.js";
import { estimateLevelRange, evolvePuzzle, isOrSupportedA, isOrSupportedB, rebuildFromRawPuzzle, searchPuzzleForMinLevel } from "../js/solver.js";
import { buildMonolithGeometry } from "../js/geometry.js";
import { build3MF, buildBinarySTL, edgeCheck, mergeMeshes, translateMesh } from "../js/exporters.js";

async function main() {
  const wasm = await Module();
  wasm.setup();
  console.log("1. Manifold-3D WASM initialized OK");

  // --- Champion N=10 Master Verification ---
  const champParams = clampParams({ ...DEFAULT_PARAMS });
  const champ = evolvePuzzle(champParams);
  assert.equal(champ.isChampion, true);
  assert.equal(champ.turns, 22);
  assert.equal(champ.preExitSteps, 21);
  assert.equal(champ.totalSteps, 28);
  assert.equal(champ.backSteps, 6);
  assert.equal(champ.startDeg, 1);
  assert.equal(champ.deadEnds, 5);
  assert.equal(champ.sloppy2x2, 0);
  assert.equal(champ.isBorromean, true);
  assert.deepEqual(champ.borromeanSubTurns, [0, 0]);
  assert.equal(isOrSupportedA(champ.N, champ.A), true);
  assert.equal(isOrSupportedB(champ.N, champ.B), true);
  console.log(`2. Champion Level-${champ.turns} Borromean Master OK (${champ.totalSteps} steps, ${champ.backSteps} rev, ${champ.deadEnds} traps)`);

  // --- Evolution across N=7..11, 2 & 3 prongs, determinism ---
  for (const [N, prongs, traps, diff, seed] of [
    [7, 2, 3, "standard", 107],
    [8, 2, 3, "standard", 808],
    [9, 2, 4, "hard", 909],
    [10, 3, 4, "hard", 1010],
    [11, 3, 5, "extreme", 1111],
  ]) {
    const p = clampParams({ ...DEFAULT_PARAMS, gridN: N, prongs, traps, difficulty: diff, seed });
    const t0 = performance.now();
    const pz = evolvePuzzle(p);
    const dt = performance.now() - t0;
    assert.ok(pz.turns >= 4, `N=${N} too shallow: ${pz.turns}`);
    assert.equal(isOrSupportedA(N, pz.A), true, `A OR-support failed N=${N}`);
    assert.equal(isOrSupportedB(N, pz.B), true, `B OR-support failed N=${N}`);
    console.log(`   evolve N=${N} prongs=${prongs} seed=${seed}: Level ${pz.turns}, ${pz.totalSteps} steps, ${pz.backSteps} rev, ${pz.deadEnds} traps, borr=${pz.isBorromean} (${dt.toFixed(0)} ms)`);
  }
  const d1 = evolvePuzzle(clampParams({ ...DEFAULT_PARAMS, gridN: 9, seed: 4242 }));
  const d2 = evolvePuzzle(clampParams({ ...DEFAULT_PARAMS, gridN: 9, seed: 4242 }));
  assert.deepEqual(d1.moves, d2.moves, "evolution must be deterministic");
  console.log("3. Multi-grid evolution & determinism OK");

  // --- Exact manifold-3d Geometry, Watertightness, Grip Collar & Tipping Audits ---
  const configs = [
    ["champion_off",    { ...DEFAULT_PARAMS, collarMode: "off" }],
    ["champion_collar", { ...DEFAULT_PARAMS, collarMode: "collar" }],
    ["collar_compact",  { ...DEFAULT_PARAMS, collarMode: "collar", collarRadius: 0.30, collarBlend: 0.55 }],
    ["collar_wide",     { ...DEFAULT_PARAMS, collarMode: "collar", collarRadius: 0.68, collarBlend: 1.00 }],
    ["clear_025",       { ...DEFAULT_PARAMS, clearance: 0.25, collarMode: "collar" }],
    ["clear_055",       { ...DEFAULT_PARAMS, clearance: 0.55, collarMode: "collar" }],
    ["no_bevel",        { ...DEFAULT_PARAMS, bevel: 0.0, collarMode: "collar" }],
    ["quick_7x7",       { ...DEFAULT_PARAMS, gridN: 7, cubeSize: 46, pedestalVoxels: 2.65, seed: 107, collarMode: "collar" }],
    ["classic_9x9",     { ...DEFAULT_PARAMS, gridN: 9, cubeSize: 52, pedestalVoxels: 3.15, seed: 909, collarMode: "collar" }],
  ];

  const tipResults = {};
  for (const [label, raw] of configs) {
    const p = clampParams(raw);
    const pz = evolvePuzzle(p);
    const g = buildMonolithGeometry(wasm, p, pz, {
      collisionCheck: true,
      checkTraps: label === "champion_collar",
    });
    const a = g.audit;

    assert.equal(a.pieceA.status, "NoError");
    assert.equal(a.pieceB.status, "NoError");
    assert.equal(a.pieceA.comps, 1, `${label} Piece A must be 1 connected solid`);
    assert.equal(a.pieceB.comps, 1, `${label} Piece B must be 1 connected solid`);
    assert.equal(edgeCheck(g.printA.indices).ok, true, `${label} Piece A edgeCheck failed`);
    assert.equal(edgeCheck(g.printB.indices).ok, true, `${label} Piece B edgeCheck failed`);
    assert.ok(a.maxOverhangDeg <= 35.5, `${label} overhang ${a.maxOverhangDeg.toFixed(2)} > 35.5`);
    assert.equal(a.facesOver45, 0, `${label} has faces > 45 deg`);
    assert.equal(a.floatingIslands, 0, `${label} has ${a.floatingIslands} floating islands`);
    assert.equal(a.maxOverlapMm3, 0, `${label} continuous collision ${a.maxOverlapMm3}`);
    assert.ok(a.heightDeltaMm < 0.05, `${label} heightDelta ${a.heightDeltaMm} should be ~0`);

    tipResults[label] = { a: a.pieceA.tipAngleDeg, b: a.pieceB.tipAngleDeg };
    console.log(
      `   [GEOM OK] ${label.padEnd(16)} oh=${a.maxOverhangDeg.toFixed(2)}° isl=${a.floatingIslands} ` +
      `tipA=${a.pieceA.tipAngleDeg.toFixed(1)}° tipB=${a.pieceB.tipAngleDeg.toFixed(1)}° ` +
      `+H=${a.heightDeltaMm.toFixed(2)} coll=${a.maxOverlapMm3.toFixed(4)} tris=${(g.printA.indices.length + g.printB.indices.length) / 3}`
    );

    if (label === "champion_collar") {
      // Exporters check
      const stlA = buildBinarySTL(g.printA.verts, g.printA.indices, "Piece A");
      assert.equal(stlA.byteLength, 84 + 50 * (g.printA.indices.length / 3));
      const plate = mergeMeshes([translateMesh(g.printA, g.plateOffsetA), translateMesh(g.printB, g.plateOffsetB)]);
      const stlPlate = buildBinarySTL(plate.verts, plate.indices, "Plate");
      assert.equal(stlPlate.byteLength, 84 + 50 * (plate.indices.length / 3));

      const tmf = build3MF([
        { name: "Piece A", verts: g.printA.verts, indices: g.printA.indices, colorHex: "#4E6380", offset: [100, 128, 0] },
        { name: "Piece B", verts: g.printB.verts, indices: g.printB.indices, colorHex: "#DF8B3B", offset: [160, 128, 0] },
      ], "Paradox Monolith Test");
      const bytes = new Uint8Array(tmf);
      assert.equal(bytes[0], 0x50); // 'P'
      assert.equal(bytes[1], 0x4B); // 'K'
      const text = new TextDecoder().decode(bytes);
      assert.ok(text.includes("3D/3dmodel.model"));
      assert.ok(text.includes("Metadata/model_settings.config"));
      assert.ok(text.includes('extruder" value="2"'));
      console.log(`4. Binary STL (${stlA.byteLength} B) & 3MF (${tmf.byteLength} B) exporters OK`);
    }
  }

  // Verify circular grip collars dramatically increase tipping stability vs bare pedestal
  assert.ok(tipResults.champion_off.a < 20, "bare Piece A should be tippy (<20 deg)");
  assert.ok(tipResults.champion_collar.a > 40, "collar Piece A should be rock-solid (>40 deg)");
  assert.ok(tipResults.champion_collar.b > 50, "collar Piece B should be rock-solid (>50 deg)");
  assert.ok(tipResults.collar_compact.a > 28, "compact collar Piece A should be sturdy (>28 deg)");
  assert.ok(tipResults.collar_wide.a > 45, "wide collar Piece A should be ultra-stable (>45 deg)");
  console.log("5. Tipping-angle grip collar proof OK");

  // --- URL Hash & JSON Persistence Round-Trip ---
  const customP = clampParams({
    ...DEFAULT_PARAMS,
    gridN: 9,
    cubeSize: 62,
    clearance: 0.35,
    collarMode: "collar",
    collarRadius: 0.62,
    collarBlend: 0.78,
    collarRim: 2.2,
    seed: 7777,
    name: "gift_box",
  });
  const hash = paramsToHash(customP);
  const backP = paramsFromHash(hash);
  assert.deepEqual(backP, customP);
  // Legacy fin=off URL compatibility
  assert.equal(paramsFromHash("#n=10&fin=off").collarMode, "off");

  const json = serializeDesign(champParams, champ);
  const parsed = parseDesign(json);
  const rebuilt = rebuildFromRawPuzzle(parsed.rawPuzzle);
  assert.equal(rebuilt.turns, champ.turns);
  assert.deepEqual(rebuilt.moves, champ.moves);
  console.log("6. URL hash & .monolith JSON round-trip OK");

  // --- Section 7: Level Range Estimates, minLevel Hash & Targeted Retry ---
  for (const prongs of [2, 3]) {
    let prevMax = 0;
    for (const gridN of [7, 8, 9, 10, 11]) {
      let prevDiffRel = 0;
      let prevDiffMax = 0;
      for (const difficulty of ["standard", "hard", "extreme"]) {
        const r = estimateLevelRange({ gridN, prongs, difficulty });
        assert.ok(r.typicalLo >= 4, `typicalLo >= 4 (${gridN},${prongs},${difficulty})`);
        assert.ok(r.typicalLo <= r.typicalHi, `typicalLo <= typicalHi (${gridN},${prongs},${difficulty})`);
        assert.ok(r.typicalHi <= r.reliableMax, `typicalHi <= reliableMax (${gridN},${prongs},${difficulty})`);
        assert.ok(r.reliableMax <= r.maxAchievable, `reliableMax <= maxAchievable (${gridN},${prongs},${difficulty})`);
        assert.ok(r.maxAchievable <= 36, `maxAchievable <= 36 (${gridN},${prongs},${difficulty})`);
        assert.ok(r.reliableMax >= prevDiffRel, `reliableMax monotonic in difficulty`);
        assert.ok(r.maxAchievable >= prevDiffMax, `maxAchievable monotonic in difficulty`);
        prevDiffRel = r.reliableMax;
        prevDiffMax = r.maxAchievable;
      }
      assert.ok(prevDiffMax >= prevMax, `maxAchievable monotonic in N`);
      prevMax = prevDiffMax;
    }
  }
  assert.equal(estimateLevelRange({ gridN: 10, prongs: 2, difficulty: "hard" }).championTurns, 22);
  assert.ok(estimateLevelRange({ gridN: 11, prongs: 3, difficulty: "hard" }).maxAchievable >= 34);
  assert.ok(estimateLevelRange({ gridN: 11, prongs: 3, difficulty: "extreme" }).maxAchievable >= 34);

  // minLevel URL hash round-trip
  const mlOn = clampParams({ ...DEFAULT_PARAMS, minLevel: 18 });
  assert.equal(paramsFromHash(paramsToHash(mlOn)).minLevel, 18);
  assert.ok(paramsToHash(mlOn).includes("ml=18"));
  const ml34 = clampParams({ ...DEFAULT_PARAMS, minLevel: 34 });
  assert.equal(paramsFromHash(paramsToHash(ml34)).minLevel, 34);
  assert.ok(paramsToHash(ml34).includes("ml=34"));
  const mlOff = clampParams({ ...DEFAULT_PARAMS, minLevel: 0 });
  assert.equal(paramsFromHash(paramsToHash(mlOff)).minLevel, 0);
  assert.ok(!paramsToHash(mlOff).includes("ml="));

  // Targeted retry hits reachable target & preserves exact seed determinism
  const targetParams = clampParams({ ...DEFAULT_PARAMS, gridN: 8, prongs: 2, traps: 3, difficulty: "standard", seed: 1 });
  const hit = await searchPuzzleForMinLevel(targetParams, { minLevel: 12, maxAttempts: 80 });
  assert.equal(hit.metTarget, true, "expected to find N=8 LVL >= 12 within 80 tries");
  assert.ok(hit.puzzle.turns >= 12);
  assert.ok(hit.attempts >= 1 && hit.attempts <= 80);
  const replayed = evolvePuzzle({ ...targetParams, seed: hit.seed });
  assert.deepEqual(replayed.moves, hit.puzzle.moves, "winning seed must be bit-for-bit deterministic");

  // Capped fallback returns best puzzle seen
  const capParams = clampParams({ ...DEFAULT_PARAMS, gridN: 7, prongs: 2, traps: 2, difficulty: "standard", seed: 7 });
  const capped = await searchPuzzleForMinLevel(capParams, { minLevel: 25, maxAttempts: 5 });
  assert.equal(capped.metTarget, false);
  assert.equal(capped.attempts, 5);
  assert.equal(capped.puzzle.turns, capped.bestTurns);
  assert.ok(capped.puzzle.turns >= 4);

  // Early cancellation stops at requested attempt & returns valid best puzzle
  let seen = 0;
  const stopped = await searchPuzzleForMinLevel(capParams, {
    minLevel: 25,
    maxAttempts: 40,
    shouldStop: () => seen >= 3,
    onProgress: ({ attempt }) => { seen = attempt; },
  });
  assert.equal(stopped.cancelled, true);
  assert.equal(stopped.attempts, 3);
  assert.ok(stopped.puzzle && stopped.puzzle.turns >= 4);
  console.log(`7. Level range estimates, minLevel hash & targeted retry OK (hit LVL ${hit.puzzle.turns} in ${hit.attempts} tries)`);

  console.log("\nALL PARADOX MONOLITH ENGINE TESTS PASSED");
}

main().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
