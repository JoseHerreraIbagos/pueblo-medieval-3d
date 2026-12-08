// ============================================================
// terrain.js (Babylon) — terreno procedural con textura, río,
// agua simple y caminos. Fase 2.
// ============================================================
import { CONFIG, heightAt, groundAt } from './config.js?v=821c4b5cb6f3';

export function buildTerrain(scene, isMobile) {
  const seg = isMobile ? 100 : CONFIG.mundo.segmentos;
  const ground = BABYLON.MeshBuilder.CreateGround('terrain', {
    width: CONFIG.mundo.tam, height: CONFIG.mundo.tam,
    subdivisions: seg, updatable: true,
  }, scene);

  // Deformar vértices con heightAt (idéntico al original)
  const pos = ground.getVerticesData(BABYLON.VertexBuffer.PositionKind);
  for (let i = 0; i < pos.length; i += 3) {
    pos[i + 1] = heightAt(pos[i], pos[i + 2]);
  }
  ground.updateVerticesData(BABYLON.VertexBuffer.PositionKind, pos);
  const normals = [];
  BABYLON.VertexData.ComputeNormals(pos, ground.getIndices(), normals);
  ground.updateVerticesData(BABYLON.VertexBuffer.NormalKind, normals);

  // Material PBR con textura de hierba (reutiliza assets/textures)
  const mat = new BABYLON.PBRMaterial('terrainMat', scene);
  const tex = new BABYLON.Texture('./assets/textures/leafy_grass_diff.jpg', scene);
  tex.uScale = 40; tex.vScale = 40;
  mat.albedoTexture = tex;
  mat.roughness = 1;
  mat.metallic = 0;
  ground.material = mat;
  ground.receiveShadows = true;
  ground.freezeWorldMatrix();

  // ---------- Agua del río (plano simple azulado) ----------
  const water = BABYLON.MeshBuilder.CreateGround('water', {
    width: CONFIG.mundo.tam + 30, height: CONFIG.mundo.tam + 30, subdivisions: 2,
  }, scene);
  water.position.y = CONFIG.mundo.nivelAgua;
  const wmat = new BABYLON.StandardMaterial('waterMat', scene);
  wmat.diffuseColor = new BABYLON.Color3(0.18, 0.44, 0.56);
  wmat.specularColor = new BABYLON.Color3(0.4, 0.45, 0.5);
  wmat.alpha = 0.75;
  water.material = wmat;
  water.isPickable = false;
  water.freezeWorldMatrix();

  // ---------- Caminos (fitas sobre el terreno, 1 malla unida) ----------
  buildRoads(scene);

  return { ground, water };
}

const ROAD_DEFS = [
  [[-64, 2], [-50, 6], [-20, 6], [0, 8], [30, 4], [70, 2], [103, 0], [130, 0], [157, 0], [186, 2]],
  [[8, 6], [26, -8], [40, -20], [47, -32], [48, -41]],
  [[-6, 2], [-30, -2], [-52, -6], [-60, -8]],
  [[4, 12], [8, 38], [14, 62], [18, 80]],
  [[8, 40], [-14, 52], [-38, 62]],
  [[108, -30], [112, 0], [112, 30], [118, 60]],
  [[30, 4], [49, -4], [64, -14], [72, -28], [62, -40], [52, -44], [48, -42]],
];

function catmull(pts, N) {
  // muestreo Catmull-Rom simple (equivalente a THREE.CatmullRomCurve3)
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
  const W = 4.6, N = 90;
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
  const tex = new BABYLON.Texture('./assets/textures/stony_dirt_path_diff.jpg', scene);
  mat.albedoTexture = tex;
  mat.roughness = 1; mat.metallic = 0;
  mat.zOffset = -2; // evita z-fighting con el terreno
  road.material = mat;
  road.receiveShadows = true;
  road.freezeWorldMatrix();
  return road;
}
