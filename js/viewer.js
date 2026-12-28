/**
 * Paradox Monolith Studio — Full-Bleed Three.js WebGL Studio Viewport.
 * Z-up CAD coordinates mapped smoothly onto Three.js camera controls.
 */

import * as THREE from "three";
import { OrbitControls } from "../vendor/OrbitControls.js";

const COLOR_A = 0x4E6380;     // Architectural Blue-Slate
const COLOR_B = 0xDF8B3B;     // Warm Brushed Copper
const COLOR_FIN = 0x42C98A;   // Breakaway Stabilizer Fins (Emerald Mint)
const EDGE_A = 0x1A2230;
const EDGE_B = 0x5A310A;
const EDGE_FIN = 0x144B32;

export class StudioViewer {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.5, 2500);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(125, -135, 92);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 0, 32);

    // Three-point PBR Studio Lighting (with soft under-fill so lower 35° bevels read crisp)
    const hemi = new THREE.HemisphereLight(0xC9DCF4, 0x354359, 1.05);
    hemi.position.set(0, 0, 200);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xFFF3E2, 2.05);
    key.position.set(120, -110, 180);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xA6CCF8, 1.25);
    fill.position.set(-140, 80, 90);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xE8EEF8, 1.05);
    rim.position.set(-30, 150, -60);
    this.scene.add(rim);

    // Bed grid (XY plane at z = 0)
    this.bedGroup = new THREE.Group();
    this.scene.add(this.bedGroup);
    this._buildBedGrid(256, 256);

    // Root geometry group
    this.modelGroup = new THREE.Group();
    this.scene.add(this.modelGroup);

    this.meshes = {};
    this.geomData = null;
    this.viewMode = "sealed";
    this.xray = false;
    this.showEdges = true;
    this.showFins = true;
    this.solveStep = 0;

    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);
    this.resize();

    this._rafId = 0;
    const loop = () => {
      this._rafId = requestAnimationFrame(loop);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  _buildBedGrid(bx, by) {
    while (this.bedGroup.children.length) {
      const c = this.bedGroup.children.pop();
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }
    const pts = [];
    const hx = bx * 0.5, hy = by * 0.5;
    for (let x = -hx; x <= hx + 0.01; x += 16) {
      pts.push(x, -hy, -0.05, x, hy, -0.05);
    }
    for (let y = -hy; y <= hy + 0.01; y += 16) {
      pts.push(-hx, y, -0.05, hx, y, -0.05);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0x2A3548, transparent: true, opacity: 0.65 });
    this.bedGroup.add(new THREE.LineSegments(geo, mat));

    // Soft studio shadow disc underneath
    const discGeo = new THREE.CircleGeometry(Math.max(bx, by) * 0.45, 48);
    const discMat = new THREE.MeshBasicMaterial({ color: 0x05070B, transparent: true, opacity: 0.25 });
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.z = -0.1;
    this.bedGroup.add(disc);
  }

  _makePartObject(meshData, colorHex, edgeHex, opacity = 1.0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(meshData.verts, 3));
    geo.setIndex(new THREE.BufferAttribute(meshData.indices, 1));
    geo.computeVertexNormals();

    // Flat shading shows crisp architectural facets & 35.26° terraces beautifully
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: opacity < 1 ? 0.35 : 0.42,
      metalness: 0.22,
      flatShading: true,
      transparent: opacity < 1,
      opacity,
      depthWrite: opacity >= 1,
      side: THREE.FrontSide,
    });
    const mesh = new THREE.Mesh(geo, mat);

    const edgesGeo = new THREE.EdgesGeometry(geo, 20);
    const edgesMat = new THREE.LineBasicMaterial({
      color: edgeHex,
      transparent: true,
      opacity: opacity < 1 ? 0.35 : 0.68,
    });
    const edges = new THREE.LineSegments(edgesGeo, edgesMat);
    edges.visible = this.showEdges;

    const grp = new THREE.Group();
    grp.add(mesh);
    grp.add(edges);
    grp.userData = { mesh, edges, mat, edgesMat };
    return grp;
  }

  _disposeGroup(grp) {
    grp.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }

  setGeometry(geomData) {
    this.geomData = geomData;
    while (this.modelGroup.children.length) {
      const c = this.modelGroup.children.pop();
      this._disposeGroup(c);
    }
    this.meshes = {
      asmA: this._makePartObject(geomData.asmA, COLOR_A, EDGE_A, 1.0),
      asmB: this._makePartObject(geomData.asmB, COLOR_B, EDGE_B, 1.0),
      bareA: this._makePartObject(geomData.bareA, COLOR_A, EDGE_A, 1.0),
      bareB: this._makePartObject(geomData.bareB, COLOR_B, EDGE_B, 1.0),
      finsA: geomData.finsA ? this._makePartObject(geomData.finsA, COLOR_FIN, EDGE_FIN, 0.90) : null,
      finsB: geomData.finsB ? this._makePartObject(geomData.finsB, COLOR_FIN, EDGE_FIN, 0.90) : null,
    };
    for (const grp of Object.values(this.meshes)) {
      if (grp) this.modelGroup.add(grp);
    }
    this.applyState();
  }

  setViewMode(mode, refit = true) {
    this.viewMode = mode;
    this.applyState();
    if (refit) this.fitView(true);
  }

  setXray(on) {
    this.xray = !!on;
    this.applyState();
  }

  setEdges(on) {
    this.showEdges = !!on;
    this.applyState();
  }

  setShowFins(on) {
    this.showFins = !!on;
    this.applyState();
  }

  setSolveStep(stepFloat) {
    this.solveStep = stepFloat;
    this.applyState();
  }

  applyState() {
    if (!this.geomData) return;
    const { asmA, asmB, bareA, bareB, finsA, finsB } = this.meshes;
    const gd = this.geomData;
    for (const grp of [asmA, asmB, bareA, bareB, finsA, finsB]) {
      if (!grp) continue;
      grp.visible = false;
      grp.position.set(0, 0, 0);
      grp.userData.edges.visible = this.showEdges;
    }

    const setOpacity = (grp, op) => {
      if (!grp) return;
      grp.userData.mat.transparent = op < 1;
      grp.userData.mat.opacity = op;
      grp.userData.mat.depthWrite = op >= 1;
      grp.userData.edgesMat.opacity = op < 1 ? 0.35 : 0.68;
      grp.userData.mat.needsUpdate = true;
    };

    const m = this.viewMode;
    if (m === "sealed") {
      asmA.visible = true;
      asmB.visible = true;
      const off = gd.getSolveOffsetStanding(this.solveStep);
      asmB.position.set(off[0], off[1], off[2]);
      setOpacity(asmA, this.xray ? 0.28 : 1.0);
      setOpacity(asmB, 1.0);
    } else if (m === "exploded") {
      asmA.visible = true;
      asmB.visible = true;
      const e = gd.expOffsetStanding;
      asmB.position.set(e[0], e[1], e[2]);
      setOpacity(asmA, this.xray ? 0.35 : 1.0);
      setOpacity(asmB, 1.0);
    } else if (m === "plate") {
      bareA.visible = true;
      bareB.visible = true;
      bareA.position.set(...gd.plateOffsetA);
      bareB.position.set(...gd.plateOffsetB);
      setOpacity(bareA, 1.0);
      setOpacity(bareB, 1.0);
      if (finsA) { finsA.visible = this.showFins; finsA.position.set(...gd.plateOffsetA); }
      if (finsB) { finsB.visible = this.showFins; finsB.position.set(...gd.plateOffsetB); }
    } else if (m === "piece_a") {
      bareA.visible = true;
      setOpacity(bareA, this.xray ? 0.35 : 1.0);
      if (finsA) finsA.visible = this.showFins;
    } else if (m === "piece_b") {
      bareB.visible = true;
      setOpacity(bareB, 1.0);
      if (finsB) finsB.visible = this.showFins;
    }
  }

  fitView(resetAngles = false) {
    const box = new THREE.Box3();
    for (const grp of Object.values(this.meshes)) {
      if (grp && grp.visible) box.expandByObject(grp);
    }
    if (box.isEmpty()) return;
    const ctr = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(ctr);
    box.getSize(size);
    const radius = Math.max(size.length() * 0.5, 20);
    const dist = radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * 1.18;

    this.controls.target.copy(ctr);
    if (resetAngles) {
      let dir;
      if (this.viewMode === "exploded") {
        dir = new THREE.Vector3(0.92, -0.62, 0.52).normalize();
      } else if (this.viewMode === "plate") {
        dir = new THREE.Vector3(0.18, -1.0, 0.68).normalize();
      } else if (this.viewMode === "piece_a") {
        dir = new THREE.Vector3(0.68, -0.78, 0.92).normalize();
      } else if (this.viewMode === "piece_b") {
        dir = new THREE.Vector3(-0.72, -0.78, 0.85).normalize();
      } else {
        dir = new THREE.Vector3(0.88, -0.92, 0.58).normalize();
      }
      this.camera.position.copy(ctr).addScaledVector(dir, dist);
    } else {
      const dir = this.camera.position.clone().sub(ctr).normalize();
      this.camera.position.copy(ctr).addScaledVector(dir, dist);
    }
    this.controls.update();
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  dispose() {
    cancelAnimationFrame(this._rafId);
    window.removeEventListener("resize", this._onResize);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
