/**
 * Paradox Monolith Studio — Zero-Dependency Exporters:
 *   - Binary STL (exact 84 + 50 * nTris bytes)
 *   - Multi-Object 3MF (uncompressed STORE ZIP + CRC32, Bambu/OrcaSlicer extruder config)
 *   - Printable Quarter-Fold No-Peeking Solution Card PNG (1654 x 2339 A4)
 *   - Exact watertight 2-manifold edgeCheck() helper for tests
 */

export function translateMesh(mesh, offset) {
  const out = new Float32Array(mesh.verts.length);
  const ox = offset[0], oy = offset[1], oz = offset[2];
  for (let i = 0; i < mesh.verts.length; i += 3) {
    out[i] = mesh.verts[i] + ox;
    out[i + 1] = mesh.verts[i + 1] + oy;
    out[i + 2] = mesh.verts[i + 2] + oz;
  }
  return { verts: out, indices: mesh.indices };
}

export function mergeMeshes(items) {
  let vLen = 0, iLen = 0;
  for (const m of items) {
    vLen += m.verts.length;
    iLen += m.indices.length;
  }
  const verts = new Float32Array(vLen);
  const indices = new Uint32Array(iLen);
  let vOff = 0, iOff = 0, vBase = 0;
  for (const m of items) {
    verts.set(m.verts, vOff);
    for (let k = 0; k < m.indices.length; k++) {
      indices[iOff + k] = m.indices[k] + vBase;
    }
    vOff += m.verts.length;
    iOff += m.indices.length;
    vBase += (m.verts.length / 3) | 0;
  }
  return { verts, indices };
}

export function buildBinarySTL(verts, indices, headerText = "Paradox Monolith Studio") {
  const nTris = (indices.length / 3) | 0;
  const buf = new ArrayBuffer(84 + nTris * 50);
  const view = new DataView(buf);
  const enc = new TextEncoder().encode(headerText.slice(0, 80));
  new Uint8Array(buf, 0, Math.min(80, enc.length)).set(enc.subarray(0, 80));
  view.setUint32(80, nTris, true);

  let pos = 84;
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3, i1 = indices[i + 1] * 3, i2 = indices[i + 2] * 3;
    const x0 = verts[i0], y0 = verts[i0 + 1], z0 = verts[i0 + 2];
    const x1 = verts[i1], y1 = verts[i1 + 1], z1 = verts[i1 + 2];
    const x2 = verts[i2], y2 = verts[i2 + 1], z2 = verts[i2 + 2];
    const ax = x1 - x0, ay = y1 - y0, az = z1 - z0;
    const bx = x2 - x0, by = y2 - y0, bz = z2 - z0;
    let nx = ay * bz - az * by;
    let ny = az * bx - ax * bz;
    let nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    view.setFloat32(pos, nx, true);
    view.setFloat32(pos + 4, ny, true);
    view.setFloat32(pos + 8, nz, true);
    view.setFloat32(pos + 12, x0, true);
    view.setFloat32(pos + 16, y0, true);
    view.setFloat32(pos + 20, z0, true);
    view.setFloat32(pos + 24, x1, true);
    view.setFloat32(pos + 28, y1, true);
    view.setFloat32(pos + 32, z1, true);
    view.setFloat32(pos + 36, x2, true);
    view.setFloat32(pos + 40, y2, true);
    view.setFloat32(pos + 44, z2, true);
    view.setUint16(pos + 48, 0, true);
    pos += 50;
  }
  return buf;
}

export function edgeCheck(indices) {
  const directed = new Set();
  const nTris = (indices.length / 3) | 0;
  for (let i = 0; i < nTris; i++) {
    const a = indices[i * 3], b = indices[i * 3 + 1], c = indices[i * 3 + 2];
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const k = u * 1048576 + v;
      if (directed.has(k)) return { ok: false, reason: `duplicate edge ${u}->${v}` };
      directed.add(k);
    }
  }
  for (const k of directed) {
    const u = Math.floor(k / 1048576);
    const v = k - u * 1048576;
    if (!directed.has(v * 1048576 + u)) {
      return { ok: false, reason: `boundary edge ${u}->${v}` };
    }
  }
  return { ok: true, reason: "closed, oriented 2-manifold" };
}

// ---------------------------------------------------------------------------
// Pure-JS Uncompressed (STORE) ZIP + 3MF Multi-Object Plate Exporter
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function buildZipStore(files) {
  const enc = new TextEncoder();
  const entries = files.map((f) => {
    const nameBytes = enc.encode(f.name);
    const dataBytes = typeof f.data === "string" ? enc.encode(f.data) : f.data;
    return { nameBytes, dataBytes, crc: crc32(dataBytes) };
  });

  let localSize = 0, cdSize = 0;
  for (const e of entries) {
    localSize += 30 + e.nameBytes.length + e.dataBytes.length;
    cdSize += 46 + e.nameBytes.length;
  }
  const out = new Uint8Array(localSize + cdSize + 22);
  const view = new DataView(out.buffer);
  let off = 0;
  const offsets = [];

  for (const e of entries) {
    offsets.push(off);
    view.setUint32(off, 0x04034B50, true); off += 4;
    view.setUint16(off, 20, true); off += 2;
    view.setUint16(off, 0, true); off += 2;
    view.setUint16(off, 0, true); off += 2;      // STORE (no compression)
    view.setUint16(off, 0, true); off += 2;
    view.setUint16(off, 0, true); off += 2;
    view.setUint32(off, e.crc, true); off += 4;
    view.setUint32(off, e.dataBytes.length, true); off += 4;
    view.setUint32(off, e.dataBytes.length, true); off += 4;
    view.setUint16(off, e.nameBytes.length, true); off += 2;
    view.setUint16(off, 0, true); off += 2;
    out.set(e.nameBytes, off); off += e.nameBytes.length;
    out.set(e.dataBytes, off); off += e.dataBytes.length;
  }

  const cdStart = off;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    view.setUint32(off, 0x02014B50, true); off += 4;
    view.setUint16(off, 20, true); off += 2;
    view.setUint16(off, 20, true); off += 2;
    view.setUint16(off, 0, true); off += 2;
    view.setUint16(off, 0, true); off += 2;
    view.setUint16(off, 0, true); off += 2;
    view.setUint16(off, 0, true); off += 2;
    view.setUint32(off, e.crc, true); off += 4;
    view.setUint32(off, e.dataBytes.length, true); off += 4;
    view.setUint32(off, e.dataBytes.length, true); off += 4;
    view.setUint16(off, e.nameBytes.length, true); off += 2;
    view.setUint16(off, 0, true); off += 2;
    view.setUint16(off, 0, true); off += 2;
    view.setUint16(off, 0, true); off += 2;
    view.setUint16(off, 0, true); off += 2;
    view.setUint32(off, 0, true); off += 4;
    view.setUint32(off, offsets[i], true); off += 4;
    out.set(e.nameBytes, off); off += e.nameBytes.length;
  }

  view.setUint32(off, 0x06054B50, true); off += 4;
  view.setUint16(off, 0, true); off += 2;
  view.setUint16(off, 0, true); off += 2;
  view.setUint16(off, entries.length, true); off += 2;
  view.setUint16(off, entries.length, true); off += 2;
  view.setUint32(off, cdSize, true); off += 4;
  view.setUint32(off, cdStart, true); off += 4;
  view.setUint16(off, 0, true);
  return out.buffer;
}

export function build3MF(objects, title = "Paradox Monolith") {
  const matXml = objects
    .map((o) => `      <base name="${xmlEsc(o.name)}" displaycolor="${o.colorHex || "#4D5F78"}"/>`)
    .join("\n");

  const objXml = objects.map((o, idx) => {
    const id = idx + 2;
    const vLines = [];
    for (let i = 0; i < o.verts.length; i += 3) {
      vLines.push(`          <vertex x="${o.verts[i].toFixed(4)}" y="${o.verts[i + 1].toFixed(4)}" z="${o.verts[i + 2].toFixed(4)}"/>`);
    }
    const tLines = [];
    for (let i = 0; i < o.indices.length; i += 3) {
      tLines.push(`          <triangle v1="${o.indices[i]}" v2="${o.indices[i + 1]}" v3="${o.indices[i + 2]}"/>`);
    }
    return `    <object id="${id}" name="${xmlEsc(o.name)}" type="model" pid="1" pindex="${idx}">
      <mesh>
        <vertices>
${vLines.join("\n")}
        </vertices>
        <triangles>
${tLines.join("\n")}
        </triangles>
      </mesh>
    </object>`;
  }).join("\n");

  const itemXml = objects.map((o, idx) => {
    const id = idx + 2;
    const [tx, ty, tz] = o.offset || [0, 0, 0];
    return `    <item objectid="${id}" transform="1 0 0 0 1 0 0 0 1 ${tx.toFixed(4)} ${ty.toFixed(4)} ${tz.toFixed(4)}"/>`;
  }).join("\n");

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Title">${xmlEsc(title)}</metadata>
  <metadata name="Application">Paradox Monolith Studio</metadata>
  <resources>
    <basematerials id="1">
${matXml}
    </basematerials>
${objXml}
  </resources>
  <build>
${itemXml}
  </build>
</model>`;

  const cfgXml = `<?xml version="1.0" encoding="UTF-8"?>
<config>
${objects.map((o, idx) => `  <object id="${idx + 2}">
    <metadata key="name" value="${xmlEsc(o.name)}"/>
    <metadata key="extruder" value="${idx + 1}"/>
  </object>`).join("\n")}
</config>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
  <Default Extension="config" ContentType="text/xml"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;

  return buildZipStore([
    { name: "[Content_Types].xml", data: contentTypes },
    { name: "_rels/.rels", data: rels },
    { name: "3D/3dmodel.model", data: modelXml },
    { name: "Metadata/model_settings.config", data: cfgXml },
  ]);
}

function xmlEsc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ---------------------------------------------------------------------------
// Printable Quarter-Fold No-Peeking Gift & Solution Card (A4 Portrait Canvas)
// ---------------------------------------------------------------------------
export function renderSolutionCardCanvas(params, puzzle, audit, drawCSpaceFn) {
  const W = 1654, H = 2339;
  const hw = W / 2, hh = H / 2;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, W, H);

  // Subtle fold guides
  ctx.save();
  ctx.strokeStyle = "#BCC4D0";
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 10]);
  ctx.beginPath(); ctx.moveTo(0, hh); ctx.lineTo(W, hh); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(hw, hh); ctx.lineTo(hw, H); ctx.stroke();
  ctx.restore();

  ctx.fillStyle = "#7D8798";
  ctx.font = "600 18px system-ui, -apple-system, Segoe UI, sans-serif";
  ctx.fillText("1. Fold top half BACK along this line", 28, hh + 28);
  ctx.save();
  ctx.translate(hw - 14, H - 28);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText("2. Fold in half — covers outside", 0, 0);
  ctx.restore();

  // ---- FRONT COVER (bottom right) ----
  const fx = hw + 72, fw = hw - 144, fy = hh + 72;
  ctx.fillStyle = "#C97A2B";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("TWO-PIECE MECHANICAL PUZZLE", fx + fw / 2, fy + 76);

  ctx.fillStyle = "#111622";
  ctx.font = "800 62px system-ui, sans-serif";
  ctx.fillText("PARADOX", fx + fw / 2, fy + 165);
  ctx.fillText("MONOLITH", fx + fw / 2, fy + 232);

  // Iconic two-tone faceted hexagon monolith emblem
  const ex = fx + fw / 2, ey = fy + 455, er = 148;
  drawMonolithEmblem(ctx, ex, ey, er);

  ctx.fillStyle = "#3A4456";
  ctx.font = "500 28px system-ui, sans-serif";
  ctx.fillText(`Level ${puzzle.turns}  ·  ${puzzle.backSteps} Inward Collapses`, ex, fy + 675);
  ctx.fillText(`${puzzle.deadEnds} Dead-End Traps  ·  ${puzzle.prongs.length} Internal Prongs`, ex, fy + 718);

  // To / From lines
  ctx.textAlign = "left";
  ctx.strokeStyle = "#8C97AA";
  ctx.lineWidth = 2;
  ctx.fillStyle = "#6B768A";
  ctx.font = "600 26px system-ui, sans-serif";
  ctx.fillText("To:", fx + 24, H - 210);
  ctx.beginPath(); ctx.moveTo(fx + 115, H - 206); ctx.lineTo(fx + fw - 24, H - 206); ctx.stroke();
  ctx.fillText("From:", fx + 24, H - 140);
  ctx.beginPath(); ctx.moveTo(fx + 115, H - 136); ctx.lineTo(fx + fw - 24, H - 136); ctx.stroke();

  // ---- BACK COVER (bottom left) ----
  const bx = 72, bw = hw - 144, by = hh + 72;
  ctx.textAlign = "left";
  ctx.fillStyle = "#111622";
  ctx.font = "800 40px system-ui, sans-serif";
  ctx.fillText("How to Solve", bx + 16, by + 90);

  const lines = [
    "1.  Hold the dark Slate half steady and slide the",
    "     Copper half strictly along the 3 cube axes.",
    "",
    "2.  No bending, forcing, or tilting — it glides",
    "     smoothly with 0.40 mm clearance when aligned.",
    "",
    "3.  Expect to push the cube BACK inward several",
    "     times before finding the true exit route.",
    "",
    "4.  Zero peeking: the interior path is sealed",
    "     behind a dual-prong Borromean lock.",
  ];
  ctx.fillStyle = "#2E3646";
  ctx.font = "500 26px system-ui, sans-serif";
  lines.forEach((ln, i) => ctx.fillText(ln, bx + 16, by + 170 + i * 38));

  // No peeking warning box
  const ny = by + 665;
  ctx.save();
  ctx.strokeStyle = "#D63A67";
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 8]);
  ctx.strokeRect(bx + 16, ny, bw - 32, 165);
  ctx.restore();
  ctx.textAlign = "center";
  ctx.fillStyle = "#D63A67";
  ctx.font = "800 36px system-ui, sans-serif";
  ctx.fillText("STUCK?", bx + bw / 2, ny + 68);
  ctx.font = "600 25px system-ui, sans-serif";
  ctx.fillText("The 3D map & exact move list are hidden", bx + bw / 2, ny + 112);
  ctx.fillText("inside this card. NO PEEKING!", bx + bw / 2, ny + 144);

  ctx.fillStyle = "#7D8798";
  ctx.font = "500 20px system-ui, sans-serif";
  ctx.fillText(
    `${params.gridN}×${params.gridN}×${params.gridN} · ${params.cubeSize.toFixed(0)} mm · Seed ${params.seed} · Paradox Monolith Studio`,
    bx + bw / 2,
    H - 120
  );

  // ---- INSIDE SPREAD (top half, rotated 180° so it reads upright when folded!) ----
  ctx.save();
  ctx.translate(W, hh);
  ctx.rotate(Math.PI);

  ctx.textAlign = "center";
  ctx.fillStyle = "#D63A67";
  ctx.font = "800 38px system-ui, sans-serif";
  ctx.fillText("THE SOLUTION  —  NO PEEKING!", W / 2, 86);

  // Draw 3D C-space diagram box
  const mapX = 80, mapY = 120, mapW = W - 160, mapH = 660;
  ctx.fillStyle = "#121620";
  ctx.fillRect(mapX, mapY, mapW, mapH);
  ctx.strokeStyle = "#2E384A";
  ctx.lineWidth = 3;
  ctx.strokeRect(mapX, mapY, mapW, mapH);
  if (drawCSpaceFn) {
    drawCSpaceFn(ctx, mapX, mapY, mapW, mapH);
  }

  // Exact Disassemble & Reassemble move lists
  const fmtMoves = (arr) => arr.map(([d, c]) => `${d}${c}`).join("  ");
  ctx.textAlign = "left";
  ctx.fillStyle = "#111622";
  ctx.font = "800 26px system-ui, sans-serif";
  ctx.fillText(`UNLOCK / SEPARATE (${puzzle.moves.length} moves, Copper rel. to Slate):`, 88, 845);
  ctx.font = "700 24px ui-monospace, SFMono-Regular, Consolas, monospace";
  ctx.fillStyle = "#1D2B42";
  wrapText(ctx, fmtMoves(puzzle.moves), 88, 885, W - 176, 36);

  ctx.fillStyle = "#C97A2B";
  ctx.font = "800 26px system-ui, sans-serif";
  ctx.fillText("LOCK / REASSEMBLE (Reverse sequence):", 88, 995);
  ctx.font = "700 24px ui-monospace, SFMono-Regular, Consolas, monospace";
  ctx.fillStyle = "#4A3114";
  wrapText(ctx, fmtMoves(puzzle.reverseMoves), 88, 1035, W - 176, 36);

  ctx.fillStyle = "#6B768A";
  ctx.font = "500 20px system-ui, sans-serif";
  ctx.textAlign = "center";
  const bDesc = puzzle.isBorromean ? "Borromean Lock (removing any prong opens freely)" : `Multi-prong coupled lock (sub-turns: ${puzzle.borromeanSubTurns.join(", ")})`;
  ctx.fillText(
    `${bDesc}   ·   Max overhang ${audit.maxOverhangDeg.toFixed(1)}°   ·   Zero supports`,
    W / 2,
    hh - 36
  );

  ctx.restore();
  return canvas;
}

function drawMonolithEmblem(ctx, cx, cy, r) {
  const pt = (deg) => {
    const a = (deg * Math.PI) / 180;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  const top = pt(-90), tr = pt(-30), br = pt(30), bot = pt(90), bl = pt(150), tl = pt(210);
  // Top face (Copper)
  ctx.fillStyle = "#DF8B3B";
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tl[0], tl[1]); ctx.lineTo(top[0], top[1]); ctx.lineTo(tr[0], tr[1]); ctx.closePath(); ctx.fill();
  // Left face (Blue-Slate)
  ctx.fillStyle = "#4A5C75";
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tl[0], tl[1]); ctx.lineTo(bl[0], bl[1]); ctx.lineTo(bot[0], bot[1]); ctx.closePath(); ctx.fill();
  // Right face (Deep Slate)
  ctx.fillStyle = "#2A3446";
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tr[0], tr[1]); ctx.lineTo(br[0], br[1]); ctx.lineTo(bot[0], bot[1]); ctx.closePath(); ctx.fill();
  // Petrie seam zigzag highlight
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 6;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(tl[0], tl[1]);
  ctx.lineTo(cx, cy);
  ctx.lineTo(tr[0], tr[1]);
  ctx.moveTo(cx, cy);
  ctx.lineTo(bot[0], bot[1]);
  ctx.stroke();
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = text.split("  ");
  let line = "";
  let cy = y;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + "  " + words[i] : words[i];
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, cy);
      line = words[i];
      cy += lineH;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, cy);
}

export function triggerDownload(data, filename, mime = "application/octet-stream") {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
