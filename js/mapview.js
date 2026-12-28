/**
 * Paradox Monolith Studio — Interactive Drag-to-Orbit 3D Minkowski C-Space Map.
 * Renders the exact (ΔX, ΔY, ΔZ) labyrinth, mandatory inward collapses, red dead-end
 * traps, and live animated current-position marker on HTML5 Canvas.
 */

export class CSpaceMap {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.puzzle = null;
    this.step = 0;
    this.az = -0.82;
    this.el = 0.42;
    this._dragging = false;
    this._last = null;

    canvas.addEventListener("pointerdown", (e) => {
      this._dragging = true;
      this._last = [e.clientX, e.clientY];
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!this._dragging || !this._last) return;
      const dx = e.clientX - this._last[0];
      const dy = e.clientY - this._last[1];
      this._last = [e.clientX, e.clientY];
      this.az -= dx * 0.012;
      this.el = Math.max(-1.2, Math.min(1.25, this.el + dy * 0.01));
      this.draw();
    });
    const end = () => { this._dragging = false; this._last = null; };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("dblclick", () => {
      this.az = -0.82;
      this.el = 0.42;
      this.draw();
    });
  }

  setPuzzle(puzzle) {
    this.puzzle = puzzle;
    this.draw();
  }

  setStep(stepFloat) {
    this.step = stepFloat;
    this.draw();
  }

  draw() {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.fillStyle = "#0D1119";
    ctx.fillRect(0, 0, W, H);
    if (!this.puzzle) return;
    drawCSpaceOnContext(ctx, 0, 0, W, H, this.puzzle, this.az, this.el, this.step);
  }
}

export function drawCSpaceOnContext(ctx, ox, oy, W, H, puzzle, az = -0.82, el = 0.42, stepFloat = null) {
  const path = puzzle.path;
  const traps = puzzle.traps || [];
  let minX = 0, minY = 0, minZ = 0;
  let maxX = 1, maxY = 1, maxZ = 1;
  for (const [x, y, z] of path) {
    if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
  }
  for (const tr of traps) {
    for (const [x, y, z] of tr.cells) {
      if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
    }
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 4);
  const scale = (Math.min(W, H) * 0.68) / span;

  const cosA = Math.cos(az), sinA = Math.sin(az);
  const cosE = Math.cos(el), sinE = Math.sin(el);
  const proj = (x, y, z) => {
    const px = x - cx, py = y - cy, pz = z - cz;
    const rx = px * cosA - py * sinA;
    const ry = px * sinA + py * cosA;
    const rz = pz * cosE - ry * sinE;
    const depth = ry * cosE + pz * sinE;
    return [ox + W * 0.5 + rx * scale, oy + H * 0.52 - rz * scale, depth];
  };

  ctx.save();
  // Bounding box wireframe
  const bx0 = 0, bx1 = maxX, by0 = 0, by1 = maxY, bz0 = 0, bz1 = maxZ;
  const boxEdges = [
    [[bx0,by0,bz0],[bx1,by0,bz0]], [[bx0,by1,bz0],[bx1,by1,bz0]],
    [[bx0,by0,bz1],[bx1,by0,bz1]], [[bx0,by1,bz1],[bx1,by1,bz1]],
    [[bx0,by0,bz0],[bx0,by1,bz0]], [[bx1,by0,bz0],[bx1,by1,bz0]],
    [[bx0,by0,bz1],[bx0,by1,bz1]], [[bx1,by0,bz1],[bx1,by1,bz1]],
    [[bx0,by0,bz0],[bx0,by0,bz1]], [[bx1,by0,bz0],[bx1,by0,bz1]],
    [[bx0,by1,bz0],[bx0,by1,bz1]], [[bx1,by1,bz0],[bx1,by1,bz1]],
  ];
  ctx.strokeStyle = "rgba(82, 102, 132, 0.28)";
  ctx.lineWidth = 1.5;
  for (const [a, b] of boxEdges) {
    const p1 = proj(...a), p2 = proj(...b);
    ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
  }

  // Axis labels
  ctx.font = "700 18px ui-monospace, monospace";
  ctx.fillStyle = "rgba(151, 165, 188, 0.85)";
  const lx = proj(maxX + 0.55, 0, 0), ly = proj(0, maxY + 0.55, 0), lz = proj(0, 0, maxZ + 0.55);
  ctx.fillText("ΔX", lx[0] - 10, lx[1] + 6);
  ctx.fillText("ΔY", ly[0] - 10, ly[1] + 6);
  ctx.fillText("ΔZ", lz[0] - 10, lz[1] + 6);

  // Dead-end trap branches (dashed red)
  ctx.save();
  ctx.strokeStyle = "#E05252";
  ctx.lineWidth = 3.2;
  ctx.setLineDash([8, 6]);
  for (const tr of traps) {
    const seq = [tr.branch].concat(tr.cells);
    ctx.beginPath();
    seq.forEach((pt, idx) => {
      const p = proj(...pt);
      if (idx === 0) ctx.moveTo(p[0], p[1]);
      else ctx.lineTo(p[0], p[1]);
    });
    ctx.stroke();
    const end = proj(...seq[seq.length - 1]);
    ctx.setLineDash([]);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(end[0] - 6, end[1] - 6); ctx.lineTo(end[0] + 6, end[1] + 6);
    ctx.moveTo(end[0] + 6, end[1] - 6); ctx.lineTo(end[0] - 6, end[1] + 6);
    ctx.stroke();
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 3.2;
  }
  ctx.restore();

  // Main solution path
  const segs = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const p1 = proj(...a), p2 = proj(...b);
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    let col = "#3BB4E8", lw = 5.0;
    if (i >= puzzle.preExitSteps) {
      col = "#E6A24C"; lw = 6.2;
    } else if (dx < 0 || dy < 0 || dz < 0) {
      col = "#FF5484"; lw = 6.0;
    }
    segs.push({ p1, p2, depth: (p1[2] + p2[2]) * 0.5, col, lw });
  }
  segs.sort((a, b) => a.depth - b.depth);
  ctx.lineCap = "round";
  for (const s of segs) {
    ctx.strokeStyle = s.col;
    ctx.lineWidth = s.lw;
    ctx.beginPath();
    ctx.moveTo(s.p1[0], s.p1[1]);
    ctx.lineTo(s.p2[0], s.p2[1]);
    ctx.stroke();
  }

  // Path nodes
  ctx.fillStyle = "rgba(237, 241, 247, 0.85)";
  for (let i = 1; i < Math.min(path.length, puzzle.preExitSteps + 1); i++) {
    const p = proj(...path[i]);
    ctx.beginPath(); ctx.arc(p[0], p[1], 3.8, 0, Math.PI * 2); ctx.fill();
  }

  // Start (emerald)
  const ps = proj(...path[0]);
  ctx.fillStyle = "#3DD68C";
  ctx.strokeStyle = "#081C13";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(ps[0], ps[1], 9.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // Exit node (amber star)
  const pe = proj(...puzzle.exitNode);
  ctx.fillStyle = "#E6A24C";
  ctx.strokeStyle = "#2A1803";
  ctx.lineWidth = 2.5;
  drawStar(ctx, pe[0], pe[1], 5, 13, 6);

  // Live animated marker
  if (stepFloat !== null && stepFloat >= 0) {
    const maxS = path.length - 1;
    const c = Math.max(0, Math.min(maxS, stepFloat));
    const i0 = Math.floor(c);
    const i1 = Math.min(maxS, i0 + 1);
    const f = c - i0;
    const mx = path[i0][0] + (path[i1][0] - path[i0][0]) * f;
    const my = path[i0][1] + (path[i1][1] - path[i0][1]) * f;
    const mz = path[i0][2] + (path[i1][2] - path[i0][2]) * f;
    const pm = proj(mx, my, mz);
    ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
    ctx.beginPath(); ctx.arc(pm[0], pm[1], 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = "#E6A24C";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(pm[0], pm[1], 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

function drawStar(ctx, cx, cy, spikes, outerR, innerR) {
  let rot = -Math.PI / 2;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}
