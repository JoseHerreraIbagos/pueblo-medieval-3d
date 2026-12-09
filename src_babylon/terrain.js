// ============================================================
// terrain.js (Babylon) — Fase 2.1: terreno, río visible con
// agua, puente de piedra con barandillas, y caminos.
// Fix: el agua era un plano gigante a nivelAgua que tapaba TODO
// (por eso "no cargaba textura" y el castillo parecía flotar).
// Ahora el agua SOLO ocupa el canal del río.
// ============================================================
import { CONFIG, heightAt, groundAt, RIVER, PUENTE, bridgeDeckY } from './config.js?v=f731154229f2';

const obst = (window.__obst = window.__obst || []);

const TEX = './assets/textures/';

export function buildTerrain(scene, isMobile) {
  const seg = isMobile ? 100 : CONFIG.mundo.segmentos;
  const ground = BABYLON.MeshBuilder.CreateGround('terrain', {
    width: CONFIG.mundo.tam, height: CONFIG.mundo.tam,
    subdivisions: seg, updatable: true,
  }, scene);

  // Deformar vértices con heightAt
  const pos = ground.getVerticesData(BABYLON.VertexBuffer.PositionKind);
  for (let i = 0; i < pos.length; i += 3) {
    pos[i + 1] = heightAt(pos[i], pos[i + 2]);
  }
  ground.updateVerticesData(BABYLON.VertexBuffer.PositionKind, pos);
  const normals = [];
  BABYLON.VertexData.ComputeNormals(pos, ground.getIndices(), normals);
  ground.updateVerticesData(BABYLON.VertexBuffer.NormalKind, normals);

  // Material PBR con textura de hierba
  const mat = new BABYLON.PBRMaterial('terrainMat', scene);
  const tex = new BABYLON.Texture(TEX + 'leafy_grass_diff.jpg', scene);
  tex.uScale = 40; tex.vScale = 40;
  mat.albedoTexture = tex;
  mat.roughness = 1;
  mat.metallic = 0;
  ground.material = mat;
  ground.receiveShadows = true;
  ground.freezeWorldMatrix();

  // ---------- Agua del río: SOLO el canal (fix del plano gigante) ----------
  buildRiverWater(scene);

  // ---------- Puente de piedra (cruza el río en z≈0) ----------
  buildBridge(scene);

  // ---------- Caminos ----------
  buildRoads(scene);

  return { ground, water: null };
}

// ---------- Río: franja de agua siguiendo la curva del canal ----------
function buildRiverWater(scene) {
  const N = 120; // muestras a lo largo del río (z de -170 a 170)
  const hw = RIVER.mitadAncho + 5; // medio ancho de la franja de agua
  const positions = [], indices = [], uvs = [];
  let vo = 0;
  let vLen = 0;
  let prev = null;
  for (let i = 0; i <= N; i++) {
    const z = -170 + (340 * i) / N;
    const cx = RIVER.x(z);
    const y = CONFIG.mundo.nivelAgua;
    if (prev) vLen += Math.hypot(cx - prev[0], z - prev[1]);
    prev = [cx, z];
    positions.push(cx - hw, y, z, cx + hw, y, z);
    uvs.push(0, vLen / 12, 1, vLen / 12);
    if (i < N) {
      const a = vo + i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    vo += 2;
  }
  const vd = new BABYLON.VertexData();
  vd.positions = positions; vd.indices = indices; vd.uvs = uvs;
  const normals = [];
  for (let i = 0; i < positions.length; i += 3) normals.push(0, 1, 0);
  vd.normals = normals;
  const water = new BABYLON.Mesh('riverWater', scene);
  vd.applyToMesh(water);

  // Agua animada: ondulación vertical sutil con una animación de vértices
  // es cara; en su lugar usamos un material con textura de agua procedural
  // (noise) scrollando las UVs → parece corriente.
  const wmat = new BABYLON.StandardMaterial('waterMat', scene);
  wmat.diffuseColor = new BABYLON.Color3(0.16, 0.4, 0.52);
  wmat.specularColor = new BABYLON.Color3(0.6, 0.65, 0.7);
  wmat.specularPower = 128;
  wmat.alpha = 0.82;
  // Textura de agua (si existe) con scroll animado por material
  try {
    const wt = new BABYLON.Texture(TEX + 'water_diff.jpg', scene);
    wt.uScale = 3; wt.vScale = 24;
    wmat.diffuseTexture = wt;
    scene.onBeforeRenderObservable.add(() => {
      wt.vOffset += engineDelta() * 0.06; // corriente hacia el sur
    });
  } catch (e) { /* sin textura: color liso */ }
  water.material = wmat;
  water.isPickable = false;
  return water;
}

let _lastT = performance.now();
function engineDelta() {
  const now = performance.now();
  const dt = Math.min((now - _lastT) / 1000, 0.1);
  _lastT = now;
  return dt;
}

// ---------- Puente: tablero curvo + laterales + pilares ----------
function buildBridge(scene) {
  const { x0, x1, zAncho } = PUENTE;
  const N = 40;
  const hw = zAncho; // medio ancho del tablero
  const positions = [], indices = [], uvs = [];
  let vo = 0;
  let vLen = 0;
  let prev = null;
  for (let i = 0; i <= N; i++) {
    const x = x0 + ((x1 - x0) * i) / N;
    const y = bridgeDeckY(x);
    if (prev) vLen += Math.hypot(x - prev[0], y - prev[1]);
    prev = [x, y];
    positions.push(x, y, -hw, x, y, hw);
    uvs.push(0, vLen / 4, 1, vLen / 4);
    if (i < N) {
      const a = vo + i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    vo += 2;
  }
  const vd = new BABYLON.VertexData();
  vd.positions = positions; vd.indices = indices; vd.uvs = uvs;
  const normals = [];
  BABYLON.VertexData.ComputeNormals(positions, indices, normals);
  vd.normals = normals;
  const deck = new BABYLON.Mesh('bridgeDeck', scene);
  vd.applyToMesh(deck);

  const matStone = new BABYLON.PBRMaterial('bridgeMat', scene);
  const tex = new BABYLON.Texture(TEX + 'mossy_cobblestone_diff.jpg', scene);
  tex.uScale = 2; tex.vScale = 1;
  matStone.albedoTexture = tex;
  matStone.roughness = 1; matStone.metallic = 0;
  deck.material = matStone;
  deck.receiveShadows = true;

  // Barandillas y pilares con cajas simples
  const parts = [];
  const box = (w, h, d, x, y, z) => {
    const b = BABYLON.MeshBuilder.CreateBox('bp', { width: w, height: h, depth: d }, scene);
    b.position.set(x, y, z);
    parts.push(b);
    return b;
  };
  // Pilares cada ~10 m (bajan hacia el lecho del río)
  for (let x = x0 + 6; x <= x1 - 6; x += 10) {
    const y = bridgeDeckY(x);
    box(1.6, y + 3.2, hw * 2 + 0.6, x, (y - 3.2) / 2 - 0.1, 0);
  }
  // Barandillas a lo largo de ambos bordes (siguiendo la curva, en tramos)
  const TRAMOS = 16;
  for (let i = 0; i < TRAMOS; i++) {
    const xa = x0 + ((x1 - x0) * i) / TRAMOS;
    const xb = x0 + ((x1 - x0) * (i + 1)) / TRAMOS;
    const xm = (xa + xb) / 2;
    const ym = (bridgeDeckY(xa) + bridgeDeckY(xb)) / 2;
    const len = xb - xa;
    box(len + 0.3, 0.9, 0.35, xm, ym + 0.45, -hw + 0.15);
    box(len + 0.3, 0.9, 0.35, xm, ym + 0.45, hw - 0.15);
  }
  const railings = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, false);
  railings.name = 'bridgeRails';
  const matRail = new BABYLON.PBRMaterial('railMat', scene);
  const tex2 = new BABYLON.Texture(TEX + 'old_stone_wall_diff.jpg', scene);
  tex2.uScale = 2; tex2.vScale = 1;
  matRail.albedoTexture = tex2;
  matRail.roughness = 1; matRail.metallic = 0;
  railings.material = matRail;
  railings.freezeWorldMatrix();
  // Colisiones del puente: pilares (bajo el tablero) + barandillas.
  // Los pilares están a z=0 con semi-eje z = hw+0.3 → bloquean el paso por
  // los huecos entre barandillas; las barandillas impiden caerse al río.
  for (let x = x0 + 6; x <= x1 - 6; x += 10) {
    obst.push({ x, z: 0, hw: 0.8, hd: hw + 0.3, h: 3 });
  }
  const midX = (x0 + x1) / 2, spanX = (x1 - x0) / 2;
  obst.push({ x: midX, z: -hw + 0.15, hw: spanX, hd: 0.3, h: 2.5 });
  obst.push({ x: midX, z: hw - 0.15, hw: spanX, hd: 0.3, h: 2.5 });

  return { deck, railings };
}

// ---------- Caminos ----------
const ROAD_DEFS = [
  // Ruta PRINCIPAL: atraviesa TODO el mapa — del oeste (bosque) al pueblo,
  // cruza el río por el puente y termina en la GRANJA con sembrados (este).
  [[-215, 6], [-180, 4], [-140, 6], [-100, 5], [-70, 6], [-45, 6], [-20, 7], [0, 8],
   [24, 5], [48, 0], [70, -2], [95, 0], [103, 0], [130, 0], [157, 0], [175, 2],
   [195, 4], [215, 6], [230, 8]],
  // Plaza -> castillo (une con la ruta principal en x≈48)
  [[48, 0], [52, -12], [56, -24], [60, -34], [64, -40]],
  // Plaza -> iglesia
  [[-6, 4], [-28, 0], [-48, -4], [-60, -6]],
  // Plaza -> molino
  [[6, 12], [10, 36], [14, 60], [18, 78]],
  // Camino norte (decorativo)
  [[8, 40], [-14, 52], [-38, 62]],
  // Camino este paralelo al río
  [[108, -30], [112, 0], [112, 30], [118, 60]],
  // Rodeo del castillo por el sur
  [[30, 4], [49, -4], [64, -14], [72, -28], [62, -40], [52, -44], [48, -42]],
  // Camino de la granja: desde el puente hasta el corral y los sembrados
  [[157, 0], [170, -8], [185, -14], [200, -12], [212, -4], [215, 8], [205, 18], [190, 20], [178, 12]],
  // Camino oeste hacia el molino por el norte
  [[-140, 6], [-120, 30], [-90, 55], [-40, 70], [0, 78], [18, 78]],
];

function catmull(pts, N) {
  const out = [];
  const n = pts.length - 1;
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * n;
    const seg = Math.min(Math.floor(t), n - 1);
    const lt = t - seg;
    const p0 = pts[Math.max(0, seg - 1)], p1 = pts[seg], p2 = pts[seg + 1], p3 = pts[Math.min(n, seg + 2)];
    const out2 = [0, 0];
    for (let k = 0; k < 2; k++) {
      const a = p0[k], b = p1[k], c = p2[k], d = p3[k];
      out2[k] = 0.5 * ((2 * b) + (-a + c) * lt + (2 * a - 5 * b + 4 * c - d) * lt * lt + (-a + 3 * b - 3 * c + d) * lt * lt * lt);
    }
    out.push(out2);
  }
  return out;
}

function buildRoads(scene) {
  const W = 4.6, N = 120;
  const positions = [], indices = [], uvs = [];
  let vo = 0;
  for (const def of ROAD_DEFS) {
    const samples = catmull(def, N).map(([x, z]) => ({ x, z, y: groundAt(x, z) + 0.07 }));
    let vLen = 0;
    for (let i = 0; i <= N; i++) {
      const p = samples[i];
      const pp = samples[Math.max(0, i - 1)], pn = samples[Math.min(N, i + 1)];
      let tx = pn.x - pp.x, tz = pn.z - pp.z;
      const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const sx = -tz * (W / 2), sz = tx * (W / 2);
      if (i > 0) vLen += Math.hypot(p.x - samples[i - 1].x, p.z - samples[i - 1].z);
      positions.push(p.x - sx, p.y, p.z - sz, p.x + sx, p.y, p.z + sz);
      uvs.push(0, vLen / 7, 1, vLen / 7);
      if (i < N) {
        const a = vo + i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    vo += (N + 1) * 2;
  }
  const vd = new BABYLON.VertexData();
  vd.positions = positions; vd.indices = indices; vd.uvs = uvs;
  const normals = [];
  BABYLON.VertexData.ComputeNormals(positions, indices, normals);
  vd.normals = normals;
  const road = new BABYLON.Mesh('roads', scene);
  vd.applyToMesh(road);
  const mat = new BABYLON.PBRMaterial('roadMat', scene);
  const tex = new BABYLON.Texture(TEX + 'cobblestone_road_diff.jpg', scene);
  mat.albedoTexture = tex;
  mat.roughness = 1; mat.metallic = 0;
  mat.zOffset = -2; // evita z-fighting con el terreno
  road.material = mat;
  road.receiveShadows = true;
  road.freezeWorldMatrix();
  return road;
}
