/**
 * Paradox Monolith Studio — Parameters, Presets, URL Hash & JSON Persistence.
 */

export const APP_VERSION = "1.3.1";

export const DEFAULT_PARAMS = {
  name: "paradox_monolith",
  gridN: 10,
  cubeSize: 55.0,
  clearance: 0.40,
  bevel: 2.2,
  pedestalVoxels: 3.45,
  prongs: 2,
  traps: 5,
  seed: 2026,
  minLevel: 0,
  collarMode: "collar",   // "collar" | "off"
  collarRadius: 0.50,     // 0.25..0.72 fraction between corner pedestal vertex and outer cube edge
  collarBlend: 0.92,      // 0.35..1.00 waist-to-cube C1-tangent blend reach
  collarRim: 2.6,         // 1.4..4.0 mm rim rounding (bottom 35° chamfillet + thick top bullnose)
  bedX: 256,
  bedY: 256,
};

export const PRESETS = [
  {
    id: "quick",
    label: "Quick 7×7",
    desc: "Fast test print · ~30 min",
    tip: "Smallest 7×7×7 grid (46 mm cube) with 2 prongs and 3 traps — ideal for checking your printer's sliding clearance in ~30 min.",
    params: { gridN: 7, cubeSize: 46.0, clearance: 0.40, bevel: 1.8, pedestalVoxels: 2.65, prongs: 2, traps: 3, seed: 107 },
  },
  {
    id: "classic",
    label: "Classic 9×9",
    desc: "Balanced daily challenge",
    tip: "Mid-sized 9×9×9 grid (52 mm cube) with 2 prongs and 4 traps — brisk print time with a satisfying multi-turn labyrinth.",
    params: { gridN: 9, cubeSize: 52.0, clearance: 0.40, bevel: 2.0, pedestalVoxels: 3.15, prongs: 2, traps: 4, seed: 909 },
  },
  {
    id: "master",
    label: "Master 10×10",
    desc: "Curated Level-22 Champion",
    tip: "Hand-verified 10×10×10 Borromean masterpiece: Level 22, 6 mandatory inward collapses, 5 dead-end traps, and 0 sloppy 2×2 chambers.",
    params: { gridN: 10, cubeSize: 55.0, clearance: 0.40, bevel: 2.2, pedestalVoxels: 3.45, prongs: 2, traps: 5, seed: 2026 },
  },
  {
    id: "grandmaster",
    label: "Grandmaster 11×11",
    desc: "Deep Borromean vault",
    tip: "Maximum 11×11×11 grid (60 mm cube) with 3 prongs and 5 traps — deepest search space capable of rare Level 30–36 puzzles.",
    params: { gridN: 11, cubeSize: 60.0, clearance: 0.40, bevel: 2.4, pedestalVoxels: 3.75, prongs: 3, traps: 5, seed: 1111 },
  },
];

export function clampParams(raw) {
  const p = { ...DEFAULT_PARAMS, ...(raw || {}) };
  p.name = String(p.name || "paradox_monolith").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48) || "paradox_monolith";
  p.gridN = Math.round(clamp(Number(p.gridN) || 10, 7, 11));
  p.cubeSize = round2(clamp(Number(p.cubeSize) || 55, 40, 90));
  p.clearance = round2(clamp(Number(p.clearance) || 0.4, 0.2, 0.7));
  p.bevel = round2(clamp(Number.isFinite(Number(p.bevel)) ? Number(p.bevel) : 2.2, 0, 3.5));
  const minPed = Math.max(2.3, p.gridN * 0.30);
  const maxPed = Math.min(4.2, p.gridN * 0.42);
  p.pedestalVoxels = round2(clamp(Number(p.pedestalVoxels) || 3.45, minPed, maxPed));
  p.prongs = Number(p.prongs) === 3 ? 3 : 2;
  p.traps = Math.round(clamp(Number.isFinite(Number(p.traps)) ? Number(p.traps) : 5, 0, 6));
  p.seed = Math.abs(Math.round(Number(p.seed) || 0)) % 999999999;
  const ml = Math.round(Number(p.minLevel) || 0);
  p.minLevel = ml >= 4 ? clamp(ml, 4, 40) : 0;
  p.collarMode = ["collar", "off"].includes(p.collarMode) ? p.collarMode : "collar";
  p.collarRadius = round2(clamp(Number.isFinite(Number(p.collarRadius)) ? Number(p.collarRadius) : 0.50, 0.25, 0.72));
  p.collarBlend = round2(clamp(Number.isFinite(Number(p.collarBlend)) ? Number(p.collarBlend) : 0.92, 0.35, 1.00));
  p.collarRim = round2(clamp(Number.isFinite(Number(p.collarRim)) ? Number(p.collarRim) : 2.6, 1.4, 4.0));
  p.bedX = Math.round(clamp(Number(p.bedX) || 256, 100, 600));
  p.bedY = Math.round(clamp(Number(p.bedY) || 256, 100, 600));
  return p;
}

export function puzzleKey(p) {
  return `${p.gridN}|${p.prongs}|${p.traps}|${p.seed}`;
}

export function paramsToHash(params) {
  const p = clampParams(params);
  const q = new URLSearchParams();
  q.set("n", String(p.gridN));
  q.set("s", String(p.cubeSize));
  q.set("c", String(p.clearance));
  q.set("bv", String(p.bevel));
  q.set("pd", String(p.pedestalVoxels));
  q.set("pr", String(p.prongs));
  q.set("tr", String(p.traps));
  q.set("seed", String(p.seed));
  if (p.minLevel >= 4) q.set("ml", String(p.minLevel));
  q.set("cm", p.collarMode);
  q.set("cr", String(p.collarRadius));
  q.set("cb", String(p.collarBlend));
  q.set("cl", String(p.collarRim));
  if (p.name !== DEFAULT_PARAMS.name) q.set("name", p.name);
  return "#" + q.toString();
}

export function paramsFromHash(hashStr) {
  if (!hashStr || hashStr.length < 2) return null;
  const raw = hashStr.startsWith("#") ? hashStr.slice(1) : hashStr;
  const q = new URLSearchParams(raw);
  if (!q.has("n") && !q.has("seed") && !q.has("cm") && !q.has("fin") && !q.has("ml")) return null;
  const out = { ...DEFAULT_PARAMS };
  if (q.has("n")) out.gridN = Number(q.get("n"));
  if (q.has("s")) out.cubeSize = Number(q.get("s"));
  if (q.has("c")) out.clearance = Number(q.get("c"));
  if (q.has("bv")) out.bevel = Number(q.get("bv"));
  if (q.has("pd")) out.pedestalVoxels = Number(q.get("pd"));
  if (q.has("pr")) out.prongs = Number(q.get("pr"));
  if (q.has("tr")) out.traps = Number(q.get("tr"));
  if (q.has("seed")) out.seed = Number(q.get("seed"));
  if (q.has("ml")) out.minLevel = Number(q.get("ml"));
  if (q.has("cm")) out.collarMode = q.get("cm");
  else if (q.get("fin") === "off") out.collarMode = "off";
  if (q.has("cr")) out.collarRadius = Number(q.get("cr"));
  if (q.has("cb")) out.collarBlend = Number(q.get("cb"));
  if (q.has("cl")) out.collarRim = Number(q.get("cl"));
  if (q.has("name")) out.name = q.get("name");
  return clampParams(out);
}

export function serializeDesign(params, puzzle) {
  return JSON.stringify({
    format: "paradox-monolith",
    version: APP_VERSION,
    params: clampParams(params),
    puzzle: puzzle
      ? {
          N: puzzle.N,
          prongs: puzzle.prongs,
          path: puzzle.path,
          traps: puzzle.traps,
        }
      : null,
  }, null, 2);
}

export function parseDesign(jsonText) {
  const obj = JSON.parse(jsonText);
  if (!obj || obj.format !== "paradox-monolith") {
    throw new Error("Not a valid .monolith design file.");
  }
  return {
    params: clampParams(obj.params),
    rawPuzzle: obj.puzzle || null,
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function round2(v) {
  return Math.round(v * 100) / 100;
}
