/**
 * Paradox Monolith Studio — Parameters, Presets, URL Hash & JSON Persistence.
 */

export const APP_VERSION = "1.1.1";

export const DEFAULT_PARAMS = {
  name: "paradox_monolith",
  gridN: 10,
  cubeSize: 55.0,
  clearance: 0.40,
  bevel: 2.2,
  pedestalVoxels: 3.45,
  prongs: 2,
  traps: 5,
  difficulty: "hard",
  seed: 2026,
  minLevel: 0,
  finMode: "tripod",      // "tripod" | "tripod_ring" | "off"
  finReach: 0.88,
  finThick: 1.6,
  finNeck: 0.48,
  finPadWidth: 5.6,
  bedX: 256,
  bedY: 256,
};

export const PRESETS = [
  {
    id: "quick",
    label: "Quick 7×7",
    desc: "Fast test print · ~30 min",
    params: { gridN: 7, cubeSize: 46.0, clearance: 0.40, bevel: 1.8, pedestalVoxels: 2.65, prongs: 2, traps: 3, difficulty: "standard", seed: 107 },
  },
  {
    id: "classic",
    label: "Classic 9×9",
    desc: "Balanced daily challenge",
    params: { gridN: 9, cubeSize: 52.0, clearance: 0.40, bevel: 2.0, pedestalVoxels: 3.15, prongs: 2, traps: 4, difficulty: "hard", seed: 909 },
  },
  {
    id: "master",
    label: "Master 10×10",
    desc: "Curated Level-22 Champion",
    params: { gridN: 10, cubeSize: 55.0, clearance: 0.40, bevel: 2.2, pedestalVoxels: 3.45, prongs: 2, traps: 5, difficulty: "hard", seed: 2026 },
  },
  {
    id: "grandmaster",
    label: "Grandmaster 11×11",
    desc: "Deep Borromean vault",
    params: { gridN: 11, cubeSize: 60.0, clearance: 0.40, bevel: 2.4, pedestalVoxels: 3.75, prongs: 3, traps: 5, difficulty: "extreme", seed: 1111 },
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
  p.difficulty = ["standard", "hard", "extreme"].includes(p.difficulty) ? p.difficulty : "hard";
  p.seed = Math.abs(Math.round(Number(p.seed) || 0)) % 999999999;
  const ml = Math.round(Number(p.minLevel) || 0);
  p.minLevel = ml >= 4 ? clamp(ml, 4, 40) : 0;
  p.finMode = ["tripod", "tripod_ring", "off"].includes(p.finMode) ? p.finMode : "tripod";
  p.finReach = round2(clamp(Number(p.finReach) || 0.88, 0.55, 0.95));
  p.finThick = round2(clamp(Number(p.finThick) || 1.6, 1.0, 2.4));
  p.finNeck = round2(clamp(Number(p.finNeck) || 0.48, 0.35, 0.8));
  p.finPadWidth = round2(clamp(Number(p.finPadWidth) || 5.6, 3.5, 9.0));
  p.bedX = Math.round(clamp(Number(p.bedX) || 256, 100, 600));
  p.bedY = Math.round(clamp(Number(p.bedY) || 256, 100, 600));
  return p;
}

export function puzzleKey(p) {
  return `${p.gridN}|${p.prongs}|${p.traps}|${p.difficulty}|${p.seed}`;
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
  q.set("d", p.difficulty);
  q.set("seed", String(p.seed));
  if (p.minLevel >= 4) q.set("ml", String(p.minLevel));
  q.set("fin", p.finMode);
  q.set("fr", String(p.finReach));
  q.set("ft", String(p.finThick));
  q.set("fn", String(p.finNeck));
  q.set("fp", String(p.finPadWidth));
  if (p.name !== DEFAULT_PARAMS.name) q.set("name", p.name);
  return "#" + q.toString();
}

export function paramsFromHash(hashStr) {
  if (!hashStr || hashStr.length < 2) return null;
  const raw = hashStr.startsWith("#") ? hashStr.slice(1) : hashStr;
  const q = new URLSearchParams(raw);
  if (!q.has("n") && !q.has("seed") && !q.has("fin") && !q.has("ml")) return null;
  const out = { ...DEFAULT_PARAMS };
  if (q.has("n")) out.gridN = Number(q.get("n"));
  if (q.has("s")) out.cubeSize = Number(q.get("s"));
  if (q.has("c")) out.clearance = Number(q.get("c"));
  if (q.has("bv")) out.bevel = Number(q.get("bv"));
  if (q.has("pd")) out.pedestalVoxels = Number(q.get("pd"));
  if (q.has("pr")) out.prongs = Number(q.get("pr"));
  if (q.has("tr")) out.traps = Number(q.get("tr"));
  if (q.has("d")) out.difficulty = q.get("d");
  if (q.has("seed")) out.seed = Number(q.get("seed"));
  if (q.has("ml")) out.minLevel = Number(q.get("ml"));
  if (q.has("fin")) out.finMode = q.get("fin");
  if (q.has("fr")) out.finReach = Number(q.get("fr"));
  if (q.has("ft")) out.finThick = Number(q.get("ft"));
  if (q.has("fn")) out.finNeck = Number(q.get("fn"));
  if (q.has("fp")) out.finPadWidth = Number(q.get("fp"));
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
