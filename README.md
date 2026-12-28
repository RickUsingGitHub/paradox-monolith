# Paradox Monolith Studio

**A zero-build, 100%-client-side web studio for designing 3D-printable 2-piece Borromean 3D labyrinth cubes — running straight off GitHub Pages.**

### [Launch Paradox Monolith Studio →](https://rickusinggithub.github.io/paradox-monolith/)

No installs, no servers, no external CDNs, no sign-in. Everything runs locally in your browser via vendored **Manifold-3D WebAssembly** + **Three.js WebGL**.

---

## What Makes Paradox Monolith Different

Most 2-piece puzzles are flat plates, dovetails, or cylindrical maze bottles. **Paradox Monolith** is a completely sealed `55 mm` cube split along its 3-fold symmetric **Petrie zigzag equator** — from the outside, there is zero hint of the labyrinth inside.

- **Borromean Dual-Prong Minkowski Lock:** Piece B carries only **2 sturdy `5.1 × 5.1 mm` internal prongs** (or optionally 3). Remove *either* prong on the default Master 10×10 puzzle and it slides straight free (`0` moves). Together, their emergent 3D Minkowski difference `A ⊖ B` forms a **Level 22** blind labyrinth with **`6` mandatory inward collapses** (`-X / -Y / -Z`), **`5` deceptive dead-end trap branches**, and **`0` sloppy `2×2` caverns**.
- **Dual-DAG 35.26° Zero-Support Theorem:** Piece A is strictly `[+1,+1,+1]` OR-supported and Piece B is strictly `[-1,-1,-1]` OR-supported. Printed upright on opposite truncated corner pedestals, **every internal and external overhang is ≤ 35.3°** with **0 floating islands** — zero supports required inside the closed vault.
- **Zero-Height Circular Grip Collars:** Standing a flared cube on a small `27 mm` triangle corner gives a bare static tipping angle of just `13.2°`. Paradox Monolith Studio integrates a smooth **C1-tangent revolved circular grip collar** directly around each corner pedestal (`+0.00 mm` extra height) — giving an ergonomic finger cove to hold and slide both halves while pushing the tipping angle to **`45.2°` (Piece A) and `58.5°` (Piece B)** with **`≤ 35.3°` overhangs**, **0 floating islands**, and **zero cleanup**.

## Features

- **4 Instant Presets + Custom Evolver:** `Quick 7×7`, `Classic 9×9`, `Master 10×10` (curated Level-22 Champion), and `Grandmaster 11×11`, plus deterministic seed evolution for `7–11` grids, `2–3` prongs, `0–6` dead-end traps, and adjustable cube size, clearance, bevel, and pedestal size.
- **Min LVL Targeted Retry & Live Max LVL Readout:** Set an optional **Evolve Min LVL** target so **Evolve New** asynchronously retries seeds (with live progress and a **Stop** button) until a puzzle hits your threshold, alongside an empirically calibrated **Max LVL** ceiling statement for your active grid and prong count.
- **Self-Documenting Hover Tooltips:** Hover over any button, slider, preset, telemetry badge, audit row, or C-Space legend item for an instant explanation — no manual required.
- **Live 3D WebGL Studio:** Switch between `Sealed`, `Exploded`, `Print Plate`, `Piece A`, and `Piece B`, with `X-Ray` and crisp dihedral `Edges` shading (smooth revolved collars, razor-sharp cube bevels).
- **3D Solve Animation & Interactive C-Space Map:** Scrub or play the exact tilted 3-axis disassembly path live in 3D, synced to a drag-to-orbit 3D Minkowski configuration-space diagram (`A ⊖ B`).
- **Automated Real-Time Audits:** Every change runs real Manifold-3D WASM slicer checks (`max overhang`, `floating islands`, `connected solids`), static **tipping-angle physics** (bare vs. grip collar), and continuous half-step **collision verification** (`0.0000 mm³`, including the collars).
- **Zero-Dependency Exports:**
  - **Multi-object 3MF Plate** (both halves pre-assigned to extruder 1 & 2 for Bambu Studio / OrcaSlicer / PrusaSlicer)
  - **Watertight Binary STLs** (`Piece A`, `Piece B`, or combined `Print Plate`)
  - **Printable Quarter-Fold "No-Peeking" Solution Card** (A4 PNG with 3D map + Disassemble & Lock/Reassemble move lists hidden inside)
  - **Shareable URL Hash** & **`.monolith` JSON** save/load

## Recommended Print Settings

- **Supports:** **OFF** (guaranteed ≤ 35.3° overhangs, 0 floating islands)
- **Grip Collar:** **ON** (default) — rock-solid bed stability and zero cleanup. If your printer has marginal bed adhesion (or if you toggle **Off (Pure Cube)**), add a small outer brim in your slicer.
- **Layer height:** `0.16–0.20 mm` · **Walls:** `3–4` · **Infill:** `15–20%` **Gyroid**
- **Z-hop:** `0.4–0.6 mm` · **Material:** PLA or PETG

## Running Locally & Testing

Because everything is vendored locally with zero build step, any static HTTP server works:

```bash
python -m http.server 8080
# open http://localhost:8080
```

Run the automated Node.js engine, watertightness, tipping-angle, collision, and exporter tests:

```bash
node tests/test_engine.mjs
```

## License

MIT License — see [LICENSE](LICENSE). Vendored libraries: [Manifold-3D](vendor/LICENSE-manifold.txt) (Apache-2.0) and [Three.js](vendor/LICENSE-three.txt) (MIT).
