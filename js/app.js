/**
 * Paradox Monolith Studio — Main App Controller.
 * Zero-build client-side ES module running straight off GitHub Pages.
 */

import Module from "../vendor/manifold.js";
import {
  DEFAULT_PARAMS, PRESETS, clampParams, paramsFromHash, paramsToHash,
  parseDesign, puzzleKey, serializeDesign,
} from "./params.js";
import { estimateLevelRange, evolvePuzzle, rebuildFromRawPuzzle, searchPuzzleForMinLevel } from "./solver.js";
import { buildMonolithGeometry } from "./geometry.js";
import {
  build3MF, buildBinarySTL, mergeMeshes, renderSolutionCardCanvas,
  translateMesh, triggerDownload,
} from "./exporters.js";
import { StudioViewer } from "./viewer.js";
import { CSpaceMap, drawCSpaceOnContext } from "./mapview.js";

const DIR_LABELS = new Map([
  ["1,0,0", "+X"], ["-1,0,0", "-X"],
  ["0,1,0", "+Y"], ["0,-1,0", "-Y"],
  ["0,0,1", "+Z"], ["0,0,-1", "-Z"],
]);

const state = {
  wasm: null,
  params: { ...DEFAULT_PARAMS },
  puzzle: null,
  puzzleKeyStr: "",
  geom: null,
  viewer: null,
  map: null,
  playing: false,
  speed: 1.0,
  step: 0,
  spoilerOpen: false,
  lastTick: 0,
  rebuildTimer: 0,
  searching: false,
  searchCancel: false,
  searchToken: 0,
  lastSearchInfo: "",
};

const $ = (id) => document.getElementById(id);

function toast(msg, ms = 2600) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), ms);
}

function setLoader(visible, text = "") {
  const el = $("loader");
  if (text) $("loader-status").textContent = text;
  el.classList.toggle("done", !visible);
}

function clampMinLevelToSettings() {
  const range = estimateLevelRange(state.params);
  if (state.params.minLevel > range.maxAchievable) {
    state.params.minLevel = range.maxAchievable >= 4 ? range.maxAchievable : 0;
  }
  return range;
}

function updateMinLevelUI() {
  const range = clampMinLevelToSettings();
  const slider = $("inp-minLevel");
  slider.max = String(range.maxAchievable);
  slider.value = String(state.params.minLevel >= 4 ? state.params.minLevel : 3);

  const valEl = $("val-minLevel");
  if (state.params.minLevel === 0) {
    valEl.textContent = "Off (any)";
    valEl.className = "min-lvl-val off";
  } else if (state.params.minLevel <= range.reliableMax) {
    valEl.textContent = `≥ ${state.params.minLevel}`;
    valEl.className = "min-lvl-val";
  } else {
    valEl.textContent = `≥ ${state.params.minLevel} · rare`;
    valEl.className = "min-lvl-val rare";
  }

  const subLine = range.gridN < 11
    ? `Fast retry ≤LVL ${range.reliableMax} · Raise Grid N to 11×11 for up to ~LVL ${range.globalMax}`
    : `Fast retry ≤LVL ${range.reliableMax} · Highest solver ceiling (~LVL ${range.globalMax})`;
  const finalSub = state.params.minLevel > range.reliableMax
    ? `Target ≥${state.params.minLevel} is rare (≤${range.reliableMax} hits fast; Stop anytime)`
    : subLine;

  $("max-lvl-note").innerHTML =
    `Max for ${range.gridN}×${range.gridN} · ${range.prongs}P: <strong>~LVL ${range.maxAchievable}</strong> (typical ${range.typicalLo}–${range.typicalHi})` +
    `<div class="max-lvl-sub">${finalSub}</div>`;

  const evolveBtn = $("btn-evolve");
  evolveBtn.classList.toggle("searching", state.searching);
  if (!state.searching) {
    $("btn-evolve-label").textContent = "↻ Evolve New";
  }
}

function cancelSearch({ quiet = false } = {}) {
  if (!state.searching) return;
  state.searchCancel = true;
  state.searchToken++;
  state.searching = false;
  $("btn-evolve").classList.remove("searching");
  $("btn-evolve-label").textContent = "↻ Evolve New";
  $("build-meta").classList.remove("searching");
  if (!quiet) toast("Search cancelled");
}

function syncControlsFromParams() {
  const p = state.params;
  $("inp-seed").value = p.seed;
  updateMinLevelUI();
  $("inp-gridN").value = p.gridN;
  $("val-gridN").textContent = `${p.gridN}×${p.gridN}×${p.gridN}`;
  $("inp-cubeSize").value = p.cubeSize;
  $("val-cubeSize").textContent = `${p.cubeSize.toFixed(1)} mm`;
  $("inp-clearance").value = p.clearance;
  $("val-clearance").textContent = `${p.clearance.toFixed(2)} mm`;
  $("inp-bevel").value = p.bevel;
  $("val-bevel").textContent = `${p.bevel.toFixed(1)} mm`;
  $("inp-traps").value = p.traps;
  $("val-traps").textContent = String(p.traps);

  $("inp-collarRadius").value = p.collarRadius;
  $("val-collarRadius").textContent = `${Math.round(p.collarRadius * 100)}%`;
  $("inp-collarBlend").value = p.collarBlend;
  $("val-collarBlend").textContent = `${Math.round(p.collarBlend * 100)}%`;
  $("inp-collarRim").value = p.collarRim;
  $("val-collarRim").textContent = `${p.collarRim.toFixed(1)} mm`;

  const pedEl = $("inp-pedestalVoxels");
  pedEl.min = String(Math.max(2.3, p.gridN * 0.30).toFixed(2));
  pedEl.max = String(Math.min(4.2, p.gridN * 0.42).toFixed(2));
  pedEl.value = p.pedestalVoxels;
  $("val-pedestalVoxels").textContent = `${p.pedestalVoxels.toFixed(2)} vox`;

  document.querySelectorAll("#prong-pills button").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.prongs) === p.prongs);
  });
  document.querySelectorAll("#collar-mode-pills button").forEach((b) => {
    b.classList.toggle("active", b.dataset.collar === p.collarMode);
  });
  $("collar-controls-card").classList.toggle("disabled", p.collarMode === "off");

  document.querySelectorAll(".preset-chip").forEach((c) => {
    const pr = PRESETS.find((x) => x.id === c.dataset.preset);
    const match = pr &&
      pr.params.gridN === p.gridN &&
      pr.params.seed === p.seed &&
      pr.params.prongs === p.prongs &&
      pr.params.traps === p.traps;
    c.classList.toggle("active", !!match);
  });
}

function updateUIReadouts(buildMs = 0) {
  const pz = state.puzzle;
  const g = state.geom;
  if (!pz || !g) return;
  const a = g.audit;

  $("build-meta").textContent =
    `${pz.isChampion ? "Hand-picked Master" : "Seed " + state.params.seed} · Level ${pz.turns}${state.lastSearchInfo} · ${buildMs.toFixed(0)} ms`;

  // Telemetry strip
  $("tel-level").textContent = `LVL ${pz.turns} · ${pz.backSteps} REV · ${pz.deadEnds} TRAPS`;
  const borrEl = $("tel-borr");
  borrEl.textContent = pz.isBorromean ? "TRUE LOCK ✓" : `LOCKED (${pz.borromeanSubTurns.join("/")})`;
  borrEl.className = "t-badge " + (pz.isBorromean ? "pass" : "neutral");

  const ohEl = $("tel-overhang");
  ohEl.textContent = `≤ ${a.maxOverhangDeg.toFixed(1)}° ${a.facesOver45 === 0 ? "✓" : "⚠"}`;
  ohEl.className = "t-badge " + (a.facesOver45 === 0 ? "pass" : "warn");

  const islEl = $("tel-islands");
  islEl.textContent = `${a.floatingIslands} ISLANDS ${a.floatingIslands === 0 ? "✓" : "⚠"}`;
  islEl.className = "t-badge " + (a.floatingIslands === 0 ? "pass" : "warn");

  const tipEl = $("tel-tip");
  const tipOk = a.minTipAngleDeg >= 25.0;
  tipEl.textContent = `TIP ${a.minTipAngleDeg.toFixed(1)}° ${tipOk ? "✓" : "⚠ BRIM"}`;
  tipEl.className = "t-badge " + (tipOk ? "pass" : "warn");

  // Slider bounds & step label
  const slider = $("step-slider");
  slider.max = String(pz.totalSteps);
  if (state.step > pz.totalSteps) state.step = pz.totalSteps;
  slider.value = String(state.step);
  updateStepReadout();

  // Pedestal & Grip Collar readouts
  $("pedestal-note").textContent =
    `Flat corner base: ~${a.pedSideMm.toFixed(0)} mm wide`;
  const ci = g.collarInfo;
  if (ci) {
    $("val-collarRadius").textContent = `${Math.round(state.params.collarRadius * 100)}%`;
    $("val-collarBlend").textContent = `${Math.round(state.params.collarBlend * 100)}%`;
    $("collar-note").textContent =
      `${(ci.rBase * 2).toFixed(0)} mm grip · R${ci.rTop.toFixed(1)} rounded · same height`;
  } else {
    $("val-collarRadius").textContent = `${Math.round(state.params.collarRadius * 100)}%`;
    $("val-collarBlend").textContent = `${Math.round(state.params.collarBlend * 100)}%`;
    $("collar-note").textContent = "Pure cube — add a small brim when printing if needed";
  }

  // Grip & Print audit table
  const collarOn = state.params.collarMode === "collar";
  const fmtTip = (x) => collarOn
    ? `${x.tipAngleDeg.toFixed(1)}° <span style="opacity:.6;font-size:10px">(was ${x.bareTipAngleDeg.toFixed(1)}°)</span>`
    : `${x.tipAngleDeg.toFixed(1)}°`;
  $("audit-tbody").innerHTML = `
    <tr data-tip-title="Max Overhang" data-tip="Under 45° prints cleanly with supports off."><td>Max Overhang</td><td class="${a.pieceA.facesOver45 === 0 ? "good" : "bad"}">${a.pieceA.maxOverhangDeg.toFixed(1)}°</td><td class="${a.pieceB.facesOver45 === 0 ? "good" : "bad"}">${a.pieceB.maxOverhangDeg.toFixed(1)}°</td></tr>
    <tr data-tip-title="Floating Islands" data-tip="Should be 0 so nothing prints in mid-air."><td>Floating Islands</td><td class="${a.pieceA.floatingIslands === 0 ? "good" : "bad"}">${a.pieceA.floatingIslands}</td><td class="${a.pieceB.floatingIslands === 0 ? "good" : "bad"}">${a.pieceB.floatingIslands}</td></tr>
    <tr data-tip-title="Solid Pieces" data-tip="Should be 1 single piece per half."><td>Solid Pieces</td><td class="${a.pieceA.comps === 1 ? "good" : "bad"}">${a.pieceA.comps}</td><td class="${a.pieceB.comps === 1 ? "good" : "bad"}">${a.pieceB.comps}</td></tr>
    <tr data-tip-title="Tip-Over Angle" data-tip="How far it can tilt before falling over. Higher is steadier."><td>Tip-Over Angle</td><td class="${a.pieceA.tipAngleDeg >= 25 ? "good" : "bad"}">${fmtTip(a.pieceA)}</td><td class="${a.pieceB.tipAngleDeg >= 25 ? "good" : "bad"}">${fmtTip(a.pieceB)}</td></tr>
    <tr data-tip-title="Base Margin" data-tip="Extra balance margin inside the flat base footprint."><td>Base Margin</td><td>+${a.pieceA.comMarginMm.toFixed(1)} mm</td><td>+${a.pieceB.comMarginMm.toFixed(1)} mm</td></tr>
    <tr data-tip-title="Volume" data-tip="Solid material volume of each printed half."><td>Volume</td><td>${a.pieceA.volCm3.toFixed(1)} cm³</td><td>${a.pieceB.volCm3.toFixed(1)} cm³</td></tr>
    <tr data-tip-title="Height" data-tip="Total height on the print bed."><td>Height</td><td>${a.pieceA.bbox[2].toFixed(1)} mm</td><td>${a.pieceB.bbox[2].toFixed(1)} mm</td></tr>
  `;
  $("audit-summary").innerHTML =
    `Overlap check: <strong style="color:${a.maxOverlapMm3 === 0 ? "var(--emerald)" : "var(--warn)"}">${a.maxOverlapMm3.toFixed(4)} mm³</strong> · ` +
    `Est. PLA: <strong>~${a.totalGrams.toFixed(0)} g</strong> · ` +
    `Plate: <strong>${a.plateWidthMm.toFixed(0)}×${a.plateDepthMm.toFixed(0)} mm</strong> (${a.fitsBed ? "fits 256 bed" : "check bed size"})`;

  // Borromean coupling proof card
  const prongRows = pz.prongs.map((pr, idx) => {
    const axName = ["+X", "+Y", "+Z"][pr[3]];
    const sub = pz.borromeanSubTurns[idx];
    return `<div class="proof-row"><span>No Prong ${idx} (${pr[0]},${pr[1]},${pr[2]})→${axName}</span><span class="${sub === 0 ? "proof-ok" : "proof-hi"}">${sub === 0 ? "0 moves · free!" : sub + " turns"}</span></div>`;
  }).join("");
  $("borromean-body").innerHTML = `
    ${prongRows}
    <div class="proof-row" style="margin-top:4px;border-top:1px solid var(--line);padding-top:6px;">
      <span>All ${pz.prongs.length} prongs together</span>
      <span class="proof-hi">LEVEL ${pz.turns} (${pz.totalSteps} steps)</span>
    </div>
    <div style="margin-top:6px;font-size:11px;">
      Start options: <b>${pz.startDeg}</b> · Tight chambers: <b>${pz.sloppy2x2 === 0 ? "0 sloppy 2×2 ✓" : pz.sloppy2x2}</b> · Pre-exit states: <b>${pz.preExitStates}</b>
    </div>
  `;

  // Spoilers
  $("moves-fwd").textContent = pz.moves.map(([d, c]) => `${d}${c}`).join("  ");
  $("moves-rev").textContent = pz.reverseMoves.map(([d, c]) => `${d}${c}`).join("  ");

  // Update shareable URL hash quietly
  try {
    history.replaceState(null, "", paramsToHash(state.params));
  } catch (_) {}
}

function updateStepReadout() {
  const pz = state.puzzle;
  if (!pz) return;
  const maxS = pz.totalSteps;
  const cur = Math.round(state.step);
  $("step-label").textContent = cur === 0
    ? `Locked · Step 0 / ${maxS}`
    : cur >= maxS
      ? `Unlocked · Step ${maxS} / ${maxS}`
      : `Solving · Step ${cur} / ${maxS}`;

  const tag = $("step-dir");
  if (cur === 0) {
    tag.textContent = "START";
    tag.className = "dir-tag";
  } else if (cur >= maxS) {
    tag.textContent = "SEPARATED";
    tag.className = "dir-tag exit";
  } else {
    const i0 = Math.min(cur - 1, pz.path.length - 2);
    const a = pz.path[i0], b = pz.path[i0 + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const lbl = DIR_LABELS.get(`${dx},${dy},${dz}`) || "MOVE";
    if (i0 >= pz.preExitSteps) {
      tag.textContent = `${lbl} EXIT SLIDE`;
      tag.className = "dir-tag exit";
    } else if (dx < 0 || dy < 0 || dz < 0) {
      tag.textContent = `${lbl} INWARD REV`;
      tag.className = "dir-tag rev";
    } else {
      tag.textContent = `${lbl} STEP`;
      tag.className = "dir-tag";
    }
  }
}

function rebuild({ forceEvolve = false, refit = false, customPuzzle = null } = {}) {
  if (!state.wasm) return;
  const t0 = performance.now();
  state.params = clampParams(state.params);
  const key = puzzleKey(state.params);

  if (customPuzzle) {
    state.puzzle = customPuzzle;
    state.puzzleKeyStr = key;
  } else if (forceEvolve || !state.puzzle || state.puzzleKeyStr !== key) {
    state.puzzle = evolvePuzzle(state.params);
    state.puzzleKeyStr = key;
    state.step = 0;
  }

  state.geom = buildMonolithGeometry(state.wasm, state.params, state.puzzle, {
    collisionCheck: true,
    checkTraps: false,
  });
  state.viewer.setGeometry(state.geom);
  state.viewer.setSolveStep(state.step);
  if (refit) state.viewer.fitView(true);
  state.map.setPuzzle(state.puzzle);
  state.map.setStep(state.step);
  syncControlsFromParams();
  updateUIReadouts(performance.now() - t0);
}

function scheduleRebuild(delay = 140) {
  clearTimeout(state.rebuildTimer);
  state.rebuildTimer = setTimeout(() => rebuild({ refit: false }), delay);
}

function setView(view) {
  document.querySelectorAll("#view-pills .pill").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === view);
  });
  state.viewer.setViewMode(view, true);
}

function stopPlayback() {
  state.playing = false;
  $("play-icon").textContent = "▶";
}

function togglePlayback() {
  if (state.playing) {
    stopPlayback();
    return;
  }
  if (state.viewer.viewMode !== "sealed") setView("sealed");
  if (!state.viewer.xray) {
    state.viewer.setXray(true);
    $("btn-xray").classList.add("active");
  }
  if (state.step >= state.puzzle.totalSteps - 0.05) state.step = 0;
  state.playing = true;
  state.lastTick = performance.now();
  $("play-icon").textContent = "❚❚";
  requestAnimationFrame(playbackTick);
}

function playbackTick(now) {
  if (!state.playing) return;
  const dt = Math.min(0.1, (now - state.lastTick) / 1000);
  state.lastTick = now;
  state.step += dt * 2.4 * state.speed;
  if (state.step >= state.puzzle.totalSteps) {
    state.step = state.puzzle.totalSteps;
    stopPlayback();
  }
  $("step-slider").value = String(state.step);
  state.viewer.setSolveStep(state.step);
  state.map.setStep(state.step);
  updateStepReadout();
  if (state.playing) requestAnimationFrame(playbackTick);
}

function wireUI() {
  // Preset buttons
  const pGrid = $("preset-grid");
  for (const pr of PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset-chip";
    btn.dataset.preset = pr.id;
    btn.dataset.tipTitle = pr.label;
    btn.dataset.tip = pr.tip;
    btn.innerHTML = `<div class="preset-title">${pr.label}</div><div class="preset-desc">${pr.desc}</div>`;
    btn.addEventListener("click", () => {
      cancelSearch({ quiet: true });
      stopPlayback();
      state.params = clampParams({ ...state.params, ...pr.params });
      state.lastSearchInfo = "";
      state.step = 0;
      rebuild({ refit: true });
      toast(`Loaded ${pr.label}`);
    });
    pGrid.appendChild(btn);
  }

  // View pills
  document.querySelectorAll("#view-pills .pill").forEach((b) => {
    b.addEventListener("click", () => {
      if (b.dataset.view !== "sealed") stopPlayback();
      setView(b.dataset.view);
    });
  });

  // HUD toggles
  $("btn-xray").addEventListener("click", (e) => {
    const on = e.currentTarget.classList.toggle("active");
    state.viewer.setXray(on);
  });
  $("btn-edges").addEventListener("click", (e) => {
    const on = e.currentTarget.classList.toggle("active");
    state.viewer.setEdges(on);
  });
  $("btn-fit").addEventListener("click", () => state.viewer.fitView(true));

  // Help & Nerd Info modal
  const openHelp = (tab = "quick") => {
    renderNerdLiveStats();
    document.querySelectorAll(".modal-tabs button").forEach((b) => {
      b.classList.toggle("active", b.dataset.htab === tab);
    });
    document.querySelectorAll(".modal-pane").forEach((p) => {
      p.classList.toggle("active", p.id === `hpane-${tab}`);
    });
    $("help-modal").hidden = false;
    $("btn-help").classList.add("active");
  };
  const closeHelp = () => {
    $("help-modal").hidden = true;
    $("btn-help").classList.remove("active");
  };
  $("btn-help").addEventListener("click", () => {
    if ($("help-modal").hidden) openHelp("quick");
    else closeHelp();
  });
  $("btn-help-close").addEventListener("click", closeHelp);
  $("help-modal").addEventListener("click", (e) => {
    if (e.target === $("help-modal")) closeHelp();
  });
  document.querySelectorAll(".modal-tabs button").forEach((b) => {
    b.addEventListener("click", () => {
      const t = b.dataset.htab;
      document.querySelectorAll(".modal-tabs button").forEach((x) => x.classList.toggle("active", x === b));
      document.querySelectorAll(".modal-pane").forEach((p) => p.classList.toggle("active", p.id === `hpane-${t}`));
      if (t === "nerd") renderNerdLiveStats();
    });
  });

  // Drawer tabs
  document.querySelectorAll(".tab").forEach((t) => {
    t.addEventListener("click", () => {
      const name = t.dataset.tab;
      document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${name}`));
      if (name === "map") state.map.draw();
    });
  });

  // Seed & Evolve
  $("inp-seed").addEventListener("change", (e) => {
    cancelSearch({ quiet: true });
    state.lastSearchInfo = "";
    state.params.seed = Math.abs(Math.round(Number(e.target.value) || 0));
    rebuild({ forceEvolve: true });
  });
  $("inp-minLevel").addEventListener("input", (e) => {
    const val = Number(e.target.value);
    state.params.minLevel = val <= 3 ? 0 : val;
    updateMinLevelUI();
    try {
      history.replaceState(null, "", paramsToHash(state.params));
    } catch (_) {}
  });
  $("btn-evolve").addEventListener("click", async () => {
    if (state.searching) {
      state.searchCancel = true;
      $("btn-evolve-label").textContent = "■ Stopping…";
      return;
    }
    stopPlayback();
    const target = state.params.minLevel;
    if (target < 4) {
      state.params.seed = Math.floor(Math.random() * 999999) + 1;
      state.lastSearchInfo = "";
      state.step = 0;
      rebuild({ forceEvolve: true, refit: false });
      toast(`Evolved Level ${state.puzzle.turns} puzzle (seed ${state.params.seed})`);
      return;
    }

    const token = ++state.searchToken;
    state.searching = true;
    state.searchCancel = false;
    updateMinLevelUI();
    const metaEl = $("build-meta");
    metaEl.classList.add("searching");
    $("btn-evolve-label").textContent = "■ Stop";
    metaEl.textContent = `Searching LVL ≥ ${target}… starting`;

    const range = estimateLevelRange(state.params);
    const yieldEvery = state.params.gridN <= 8 ? 2 : 1;
    const yieldFn = (attempt) => (attempt % yieldEvery === 0 ? new Promise((r) => setTimeout(r, 0)) : null);
    const maxAttempts = target > range.reliableMax ? 500 : 200;

    const res = await searchPuzzleForMinLevel(state.params, {
      minLevel: target,
      maxAttempts,
      shouldStop: () => state.searchCancel || token !== state.searchToken,
      yieldFn,
      onProgress: ({ attempt, bestTurns }) => {
        if (token !== state.searchToken) return;
        metaEl.textContent = `Searching LVL ≥ ${target}… try #${attempt}/${maxAttempts} · best: LVL ${bestTurns}`;
        $("btn-evolve-label").textContent = state.searchCancel ? "■ Stopping…" : `■ Stop (#${attempt})`;
      },
    });

    if (token !== state.searchToken) return;
    state.searching = false;
    state.searchCancel = false;
    metaEl.classList.remove("searching");
    updateMinLevelUI();

    if (res && res.puzzle) {
      state.params.seed = res.seed;
      state.step = 0;
      state.lastSearchInfo = res.metTarget ? ` (${res.attempts} ${res.attempts === 1 ? "try" : "tries"})` : "";
      rebuild({ customPuzzle: res.puzzle, refit: false });
      if (res.metTarget) {
        toast(`Found LVL ${res.puzzle.turns} in ${res.attempts} ${res.attempts === 1 ? "try" : "tries"} (seed ${res.seed})`);
      } else if (res.cancelled) {
        toast(`Stopped at try ${res.attempts} — loaded best: LVL ${res.puzzle.turns} (seed ${res.seed})`, 3600);
      } else {
        toast(`Max ${maxAttempts} tries reached — loaded best: LVL ${res.puzzle.turns} (seed ${res.seed})`, 3800);
      }
    }
  });

  // Sliders
  const bindSlider = (id, key, fmt, delay = 140) => {
    $(id).addEventListener("input", (e) => {
      const val = Number(e.target.value);
      if (key === "gridN" || key === "traps") {
        cancelSearch({ quiet: true });
        state.lastSearchInfo = "";
      }
      state.params[key] = val;
      if (key === "gridN") {
        // Keep pedestal proportionally scaled when switching grid N
        state.params.pedestalVoxels = Math.round(val * 0.345 * 20) / 20;
        $("val-gridN").textContent = `${val}×${val}×${val}`;
        updateMinLevelUI();
      } else {
        $(`val-${key}`).textContent = fmt(val);
      }
      scheduleRebuild(delay);
    });
  };
  bindSlider("inp-gridN", "gridN", (v) => `${v}×${v}×${v}`, 180);
  bindSlider("inp-cubeSize", "cubeSize", (v) => `${v.toFixed(1)} mm`, 120);
  bindSlider("inp-clearance", "clearance", (v) => `${v.toFixed(2)} mm`, 120);
  bindSlider("inp-bevel", "bevel", (v) => `${v.toFixed(1)} mm`, 120);
  bindSlider("inp-traps", "traps", (v) => `${v}`, 180);
  bindSlider("inp-collarRadius", "collarRadius", (v) => `${Math.round(v * 100)}%`, 150);
  bindSlider("inp-collarBlend", "collarBlend", (v) => `${Math.round(v * 100)}%`, 150);
  bindSlider("inp-collarRim", "collarRim", (v) => `${v.toFixed(1)} mm`, 150);
  bindSlider("inp-pedestalVoxels", "pedestalVoxels", (v) => `${v.toFixed(2)} vox`, 140);

  // Segmented choices
  document.querySelectorAll("#prong-pills button").forEach((b) => {
    b.addEventListener("click", () => {
      cancelSearch({ quiet: true });
      state.lastSearchInfo = "";
      state.params.prongs = Number(b.dataset.prongs);
      updateMinLevelUI();
      rebuild({ forceEvolve: true });
    });
  });
  document.querySelectorAll("#collar-mode-pills button").forEach((b) => {
    b.addEventListener("click", () => {
      state.params.collarMode = b.dataset.collar;
      rebuild({ refit: state.viewer.viewMode === "plate" });
    });
  });

  // Playback controls
  $("btn-play").addEventListener("click", togglePlayback);
  document.querySelectorAll("#speed-pills .spd").forEach((b) => {
    b.addEventListener("click", () => {
      state.speed = Number(b.dataset.speed);
      document.querySelectorAll("#speed-pills .spd").forEach((x) => x.classList.toggle("active", x === b));
    });
  });
  $("step-slider").addEventListener("input", (e) => {
    stopPlayback();
    state.step = Number(e.target.value);
    if (state.viewer.viewMode !== "sealed") setView("sealed");
    state.viewer.setSolveStep(state.step);
    state.map.setStep(state.step);
    updateStepReadout();
  });

  // Spoiler toggle
  $("btn-spoiler").addEventListener("click", () => {
    state.spoilerOpen = !state.spoilerOpen;
    $("spoiler-box").classList.toggle("hidden", !state.spoilerOpen);
    $("spoiler-veil").classList.toggle("hidden", state.spoilerOpen);
    $("btn-spoiler").textContent = state.spoilerOpen ? "Hide Spoiler" : "Reveal Spoiler";
  });

  // Exports
  const baseName = () => `${state.params.name}_n${state.params.gridN}_s${state.params.seed}`;
  $("btn-exp-a").addEventListener("click", () => {
    const buf = buildBinarySTL(state.geom.printA.verts, state.geom.printA.indices, "Paradox Monolith Piece A");
    triggerDownload(buf, `${baseName()}_piece_a.stl`);
    toast("Downloaded Piece A STL");
  });
  $("btn-exp-b").addEventListener("click", () => {
    const buf = buildBinarySTL(state.geom.printB.verts, state.geom.printB.indices, "Paradox Monolith Piece B");
    triggerDownload(buf, `${baseName()}_piece_b.stl`);
    toast("Downloaded Piece B STL");
  });
  $("btn-exp-plate").addEventListener("click", () => {
    const m = mergeMeshes([
      translateMesh(state.geom.printA, state.geom.plateOffsetA),
      translateMesh(state.geom.printB, state.geom.plateOffsetB),
    ]);
    const buf = buildBinarySTL(m.verts, m.indices, "Paradox Monolith Plate");
    triggerDownload(buf, `${baseName()}_plate.stl`);
    toast("Downloaded Print Plate STL");
  });
  $("btn-exp-3mf").addEventListener("click", () => {
    const bx = state.params.bedX * 0.5, by = state.params.bedY * 0.5;
    const objects = [
      {
        name: "Piece A (Slate)",
        verts: state.geom.printA.verts,
        indices: state.geom.printA.indices,
        colorHex: "#4E6380",
        offset: [bx + state.geom.plateOffsetA[0], by, 0],
      },
      {
        name: "Piece B (Copper)",
        verts: state.geom.printB.verts,
        indices: state.geom.printB.indices,
        colorHex: "#DF8B3B",
        offset: [bx + state.geom.plateOffsetB[0], by, 0],
      },
    ];
    const buf = build3MF(objects, `Paradox Monolith (${baseName()})`);
    triggerDownload(buf, `${baseName()}.3mf`, "model/3mf");
    toast("Downloaded 2-object 3MF Plate");
  });
  $("btn-exp-card").addEventListener("click", () => {
    const canvas = renderSolutionCardCanvas(state.params, state.puzzle, state.geom.audit, (ctx, x, y, w, h) => {
      drawCSpaceOnContext(ctx, x, y, w, h, state.puzzle, -0.82, 0.42, null);
    });
    canvas.toBlob((blob) => {
      if (blob) triggerDownload(blob, `${baseName()}_solution_card.png`, "image/png");
      toast("Downloaded Printable Folding Solution Card");
    }, "image/png");
  });
  $("btn-share").addEventListener("click", async () => {
    const url = window.location.origin + window.location.pathname + paramsToHash(state.params);
    try {
      await navigator.clipboard.writeText(url);
      toast("Share link copied to clipboard!");
    } catch (_) {
      window.prompt("Copy share link:", url);
    }
  });
  $("btn-save").addEventListener("click", () => {
    const txt = serializeDesign(state.params, state.puzzle);
    triggerDownload(txt, `${baseName()}.monolith`, "application/json");
    toast("Saved .monolith JSON");
  });
  $("btn-load").addEventListener("click", () => $("file-load").click());
  $("file-load").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      cancelSearch({ quiet: true });
      state.lastSearchInfo = "";
      const { params, rawPuzzle } = parseDesign(await file.text());
      state.params = params;
      const pz = rawPuzzle ? rebuildFromRawPuzzle(rawPuzzle) : null;
      state.step = 0;
      rebuild({ refit: true, customPuzzle: pz });
      toast(`Loaded ${file.name}`);
    } catch (err) {
      toast(`Load error: ${err.message}`, 4000);
    }
    e.target.value = "";
  });

  // Keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT") return;
    if (e.code === "Space") { e.preventDefault(); togglePlayback(); }
    else if (e.key === "f" || e.key === "F") state.viewer.fitView(true);
    else if (e.key === "?" || (e.key === "/" && e.shiftKey)) {
      e.preventDefault();
      $("btn-help").click();
    } else if (e.key === "Escape" && !$("help-modal").hidden) {
      $("help-modal").hidden = true;
      $("btn-help").classList.remove("active");
    }
  });

  initTooltips();
}

function renderNerdLiveStats() {
  const el = $("nerd-live-stats");
  if (!el || !state.puzzle || !state.geom) return;
  const pz = state.puzzle;
  const g = state.geom;
  const a = g.audit;
  const ci = g.collarInfo;
  const tris = (g.printA.indices.length + g.printB.indices.length) / 3;
  const rows = [
    ["Voxel Pitch (V)", `${g.V.toFixed(2)} mm`],
    ["Clearance / Side", `${(state.params.clearance * 0.5).toFixed(2)} mm`],
    ["Borromean", pz.isBorromean ? "YES (all drop → 0)" : `NO (${pz.borromeanSubTurns.join("/")})`],
    ["Start Degree / Slop", `${pz.startDeg} / ${pz.sloppy2x2} × (2×2)`],
    ["Pre-Exit States", String(pz.preExitStates)],
    ["Total Mesh Tris", tris.toLocaleString()],
    ["Max Overhang A / B", `${a.pieceA.maxOverhangDeg.toFixed(2)}° / ${a.pieceB.maxOverhangDeg.toFixed(2)}°`],
    ["Half-Step Overlap", `${a.maxOverlapMm3.toFixed(4)} mm³`],
    ["Bare Tip A / B", `${a.pieceA.bareTipAngleDeg.toFixed(1)}° / ${a.pieceB.bareTipAngleDeg.toFixed(1)}°`],
    ["Final Tip A / B", `${a.pieceA.tipAngleDeg.toFixed(1)}° / ${a.pieceB.tipAngleDeg.toFixed(1)}°`],
    ["Collar Radii", ci ? `r0=${ci.r0.toFixed(1)} · rB=${ci.rBase.toFixed(1)} · rW=${ci.rWaist.toFixed(1)}` : "Off"],
    ["Collar Arcs / zTop", ci ? `rBot=${ci.rBot.toFixed(1)} · rTop=${ci.rTop.toFixed(1)} · z=${ci.zTop.toFixed(1)}` : `+${a.heightDeltaMm.toFixed(2)} mm`],
  ];
  el.innerHTML = rows
    .map(([k, v]) => `<div class="nerd-stat"><span>${k}</span><strong>${v}</strong></div>`)
    .join("");
}

function initTooltips() {
  const tipEl = $("studio-tip");
  if (!tipEl) return;
  let timer = 0;
  let activeTarget = null;

  const hide = () => {
    clearTimeout(timer);
    activeTarget = null;
    tipEl.classList.remove("show");
    tipEl.setAttribute("aria-hidden", "true");
  };

  const positionAndShow = (el) => {
    const body = el.getAttribute("data-tip");
    if (!body) return;
    const title = el.getAttribute("data-tip-title") || "";
    tipEl.innerHTML =
      (title ? `<div class="studio-tip-title">${title}</div>` : "") +
      `<div class="studio-tip-body">${body}</div>`;

    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 10;
    const gap = 9;

    // Measure off-opacity before showing
    tipEl.style.left = "0px";
    tipEl.style.top = "0px";
    const tr = tipEl.getBoundingClientRect();
    const tw = tr.width || 250;
    const th = tr.height || 64;

    const inDrawer = !!el.closest("#drawer");
    let left, top;

    if (inDrawer && r.left > tw + gap + pad) {
      // Float neatly to the left of the inspector drawer so sliders remain unobstructed
      left = r.left - tw - gap;
      top = r.top + (r.height - th) * 0.5;
    } else {
      left = r.left + (r.width - tw) * 0.5;
      top = r.top - th - gap;
      if (top < pad) top = r.bottom + gap;
    }

    left = Math.max(pad, Math.min(vw - tw - pad, left));
    top = Math.max(pad, Math.min(vh - th - pad, top));

    tipEl.style.left = `${Math.round(left)}px`;
    tipEl.style.top = `${Math.round(top)}px`;
    tipEl.setAttribute("aria-hidden", "false");
    tipEl.classList.add("show");
  };

  const scheduleShow = (el, delay = 130) => {
    if (el === activeTarget) return;
    clearTimeout(timer);
    activeTarget = el;
    if (delay <= 0) {
      positionAndShow(el);
    } else {
      timer = setTimeout(() => {
        if (activeTarget === el) positionAndShow(el);
      }, delay);
    }
  };

  document.addEventListener("pointerover", (e) => {
    const el = e.target.closest?.("[data-tip]");
    if (!el) { hide(); return; }
    scheduleShow(el, 130);
  });

  document.addEventListener("pointerout", (e) => {
    if (!activeTarget) return;
    const rel = e.relatedTarget?.closest?.("[data-tip]");
    if (rel === activeTarget) return;
    hide();
  });

  document.addEventListener("focusin", (e) => {
    const el = e.target.closest?.("[data-tip]");
    if (el && e.target.matches?.("button, input, [tabindex]")) {
      scheduleShow(el, 0);
    }
  });

  document.addEventListener("focusout", hide);
  document.addEventListener("pointerdown", hide, true);
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
  window.addEventListener("resize", hide);
  document.querySelector(".drawer-body")?.addEventListener("scroll", hide, { passive: true });
}

async function boot() {
  try {
    const fromHash = paramsFromHash(window.location.hash);
    if (fromHash) state.params = fromHash;
    clampMinLevelToSettings();

    state.viewer = new StudioViewer($("viewport"));
    state.map = new CSpaceMap($("cspace-canvas"));
    wireUI();

    $("loader-status").textContent = "Starting 3D engine…";
    const wasm = await Module({
      locateFile: (file) => `./vendor/${file}`,
    });
    wasm.setup();
    state.wasm = wasm;

    $("loader-status").textContent = "Building puzzle…";
    await new Promise((r) => setTimeout(r, 20));
    rebuild({ refit: true });
    setLoader(false);

    // Light debug hook for automated inspection
    window.__monolithStudio = {
      getState: () => ({
        params: state.params,
        turns: state.puzzle?.turns,
        borromean: state.puzzle?.isBorromean,
        audit: state.geom?.audit,
        viewMode: state.viewer?.viewMode,
      }),
      getLevelRange: () => estimateLevelRange(state.params),
      isSearching: () => state.searching,
      setView,
      setStep: (s) => {
        state.step = s;
        $("step-slider").value = String(s);
        state.viewer.setSolveStep(s);
        state.map.setStep(s);
        updateStepReadout();
      },
    };
  } catch (err) {
    console.error("Boot failed:", err);
    $("loader-status").textContent = `Error: ${err.message}`;
  }
}

boot();
