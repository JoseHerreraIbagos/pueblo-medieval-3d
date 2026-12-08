// ============================================================
// buildings.js (Babylon) — Fase 2: casas del pueblo, castillo,
// iglesia, molino y POTREROS con accesos bajos (1 m) para la
// dinámica de agacharse. Geometría low-poly unida por material
// (MergeMeshes) + thin instances para las casas repetidas.
// ============================================================
import { CONFIG, groundAt } from './config.js?v=821c4b5cb6f3';

const TEX = './assets/textures/';

function pbr(scene, name, texName, uS = 1, vS = 1) {
  const m = new BABYLON.PBRMaterial(name, scene);
  const t = new BABYLON.Texture(TEX + texName + '.jpg', scene);
  t.uScale = uS; t.vScale = vS;
  m.albedoTexture = t;
  m.roughness = 1; m.metallic = 0;
  return m;
}

// Caja centrada en (x, yBase+h/2, z)
function box(scene, w, h, d, x, yBase, z) {
  const b = BABYLON.MeshBuilder.CreateBox('b', { width: w, height: h, depth: d }, scene);
  b.position.set(x, yBase + h / 2, z);
  return b;
}

function prism(scene, w, h, d, x, yBase, z) {
  // Prisma triangular (techo a dos aguas) con vértices propios
  const hw = w / 2, hd = d / 2;
  const positions = [
    -hw, 0, -hd,  hw, 0, -hd,  0, h, -hd,   // frontal
    -hw, 0,  hd,  hw, 0,  hd,  0, h,  hd,   // trasero
    -hw, 0, -hd, -hw, 0,  hd,  0, h, -hd,  0, h, -hd, -hw, 0, hd, 0, h, hd, // lado izq
     hw, 0, -hd,  hw, 0,  hd,  0, h, -hd,  0, h, -hd,  hw, 0, hd, 0, h, hd, // lado der
  ];
  const indices = [0,1,2, 3,5,4, 6,7,8, 9,10,11, 12,13,14, 15,16,17];
  const uvs = [0,0, 1,0, .5,1,  0,0, 1,0, .5,1,  0,0,1,0,.5,1, 0,0,1,0,.5,1];
  // Babylon exige normales en el VertexData antes de applyToMesh
  // (si faltan, lanza 'positions are required')
  const normals = [];
  BABYLON.VertexData.ComputeNormals(positions, indices, normals);
  const vd = new BABYLON.VertexData();
  vd.positions = positions; vd.indices = indices; vd.uvs = uvs; vd.normals = normals;
  const m = new BABYLON.Mesh('techo', scene);
  vd.applyToMesh(m);
  m.position.set(x, yBase, z);
  return m;
}

// Une varias mallas en una sola por material (reduce draw calls)
function merge(name, meshes, mat, scene) {
  const merged = BABYLON.Mesh.MergeMeshes(meshes, true, true, undefined, false, false);
  merged.name = name;
  merged.material = mat;
  return merged;
}

export function buildBuildings(scene, isMobile) {
  const shadowCasters = [];

  // ---------- Materiales compartidos ----------
  const matWood    = pbr(scene, 'wood',   'medieval_wood', 2, 2);
  const matPlank   = pbr(scene, 'plank',  'brown_planks_03', 1, 1);
  const matThatch  = pbr(scene, 'thatch', 'thatch_roof_angled', 2, 2);
  const matTile    = pbr(scene, 'tile',   'roof_tiles_14', 2, 2);
  const matReed    = pbr(scene, 'reed',   'reed_roof_04', 2, 2);
  const matStone   = pbr(scene, 'stone',  'old_stone_wall', 2, 2);
  const matCastBrick = pbr(scene, 'castle', 'castle_brick_01', 2, 2);
  const matPlaster = pbr(scene, 'plaster','clay_plaster', 2, 2);

  // ---------- Casa prototipo (thin instances) ----------
  // Casa 6x3x5 con puerta al sur (-Z); tejado a dos aguas.
  // Muro sur partido en 2 trozos + dintel (hueco de puerta de 1.6 x 2.2 m)
  const doorW = 1.6, doorH = 2.2;
  const sideW = (6 - doorW) / 2;
  const walls = [
    box(scene, sideW, 3, 0.3, -(doorW/2 + sideW/2), 0, -2.35),  // muro sur izq
    box(scene, sideW, 3, 0.3,  (doorW/2 + sideW/2), 0, -2.35),  // muro sur der
    box(scene, doorW, 3 - doorH, 0.3, 0, doorH, -2.35),         // dintel sobre la puerta
    box(scene, 6, 3, 0.3, 0, 0,  2.35),   // muro norte
    box(scene, 0.3, 3, 5, -2.85, 0, 0),   // muro oeste
    box(scene, 0.3, 3, 5,  2.85, 0, 0),   // muro este
    box(scene, 6.4, 0.4, 5.4, 0, 3, 0),   // entablamento
  ];

  const houseWalls = merge('houseWalls', walls, matPlank, scene);
  const houseRoof = prism(scene, 6.8, 2.2, 5.8, 0, 3.4, 0);
  houseRoof.material = matThatch;

  // Thin instances: 12 casas alrededor de la plaza (radio ~20-30)
  const houseSpots = [
    [18, 22, 0.3], [-16, 24, -0.4], [26, 4, 1.6], [-24, 6, -1.5],
    [20, -14, 2.9], [-18, -16, -2.8], [34, 16, 1.2], [-32, 18, -1.2],
    [30, -8, 1.9], [-28, -6, -2.0], [10, 34, 0.1], [-8, 36, -0.2],
  ];
  const n = houseSpots.length;
  const wm = new Float32Array(n * 16);
  const col = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const [x, z, ry] = houseSpots[i];
    const y = groundAt(x, z);
    const m = BABYLON.Matrix.RotationYawPitchRoll(ry, 0, 0).multiply(BABYLON.Matrix.Translation(x, y, z));
    m.copyToArray(wm, i * 16);
    col[i*4] = 1; col[i*4+1] = 1; col[i*4+2] = 1; col[i*4+3] = 1;
  }
  houseWalls.thinInstanceSetBuffer('matrix', wm, 16);
  houseWalls.thinInstanceSetBuffer('color', col, 4);
  houseRoof.thinInstanceSetBuffer('matrix', wm, 16);
  houseWalls.thinInstanceRefreshBoundingInfo(false);
  houseRoof.thinInstanceRefreshBoundingInfo(false);
  houseWalls.alwaysSelectAsActiveMesh = true;
  houseRoof.alwaysSelectAsActiveMesh = true;
  shadowCasters.push(houseWalls, houseRoof);

  // ---------- Castillo (66,-46) ----------
  const cy = 2.3; // plateau CASTILLO.y de config.js
  const keep = [
    box(scene, 14, 9, 14, 66, cy, -46),                 // torreón central
    box(scene, 4, 12, 4, 58, cy, -54), box(scene, 4, 12, 4, 74, cy, -54), // torres norte
    box(scene, 4, 12, 4, 58, cy, -38), box(scene, 4, 12, 4, 74, cy, -38), // torres sur
    box(scene, 20, 5, 1.2, 66, cy, -33),                // muralla sur
    box(scene, 20, 5, 1.2, 66, cy, -59),                // muralla norte
    box(scene, 1.2, 5, 24, 56, cy, -46), box(scene, 1.2, 5, 24, 76, cy, -46),
  ];
  const keepMerged = merge('castle', keep, matCastBrick, scene);
  shadowCasters.push(keepMerged);
  const keepRoof = prism(scene, 15, 5, 15, 66, cy + 9, -46);
  keepRoof.material = matTile;
  shadowCasters.push(keepRoof);

  // ---------- Iglesia (-62,-6) ----------
  const iy = groundAt(-62, -6);
  const church = [
    box(scene, 8, 6, 14, -62, iy, -6),                  // nave
    box(scene, 4, 10, 4, -62, iy, -14),                 // campanario
    box(scene, 1.2, 2.4, 0.4, -62, iy + 8, -16.2),      // abertura campana (decorado)
  ];
  const churchMerged = merge('church', church, matPlaster, scene);
  shadowCasters.push(churchMerged);
  const churchRoof = prism(scene, 8.8, 3.5, 14.8, -62, iy + 6, -6);
  churchRoof.material = matTile;
  shadowCasters.push(churchRoof);
  const towerRoof = prism(scene, 4.6, 3, 4.6, -62, iy + 10, -14);
  towerRoof.material = matTile;

  // ---------- Molino (18,78) ----------
  const my = groundAt(18, 78);
  const mill = [
    box(scene, 6, 7, 6, 18, my, 78),
    box(scene, 7, 0.5, 7, 18, my + 7, 78),
  ];
  const millMerged = merge('mill', mill, matPlaster, scene);
  shadowCasters.push(millMerged);
  const millRoof = prism(scene, 6.6, 2.6, 6.6, 18, my + 7.5, 78);
  millRoof.material = matReed;

  // ---------- POTREROS con accesos bajos (dinámica agacharse) ----------
  // Vallas de 2.2 m con un paso de solo 1 m de alto: hay que agacharse.
  const penMat = pbr(scene, 'pen', 'wooden_gate', 1, 1);
  const pens = [
    { x: 44, z: 30, w: 16, d: 12 },  // potro este
    { x: -46, z: 34, w: 14, d: 10 }, // potro oeste
  ];
  const penMeshes = [];
  for (const p of pens) {
    const y = groundAt(p.x, p.z);
    const hw = p.w / 2, hd = p.d / 2;
    // Postes y travesaños perimetrales (puerta al este: hueco central bajo)
    const sides = [
      { from: [-hw, -hd], to: [hw, -hd] },   // sur
      { from: [-hw, hd], to: [hw, hd] },     // norte
      { from: [-hw, -hd], to: [-hw, hd] },   // oeste
      { from: [hw, -hd], to: [hw, hd] },     // este (con puerta baja)
    ];
    for (const s of sides) {
      const dx = s.to[0] - s.from[0], dz = s.to[1] - s.from[1];
      const len = Math.hypot(dx, dz);
      const isGate = s.from[0] === hw; // lado este
      if (isGate) {
        // tramo sur de la puerta, tramo norte, y dintel BAJO (1 m)
        const gap = 2.4; // hueco central
        const segLen = (len - gap) / 2;
        for (const off of [segLen / 2, len - segLen / 2]) {
          const cx = s.from[0] + (dx / len) * off, cz = s.from[1] + (dz / len) * off;
          penMeshes.push(box(scene, 0.25, 2.2, segLen, p.x + cx, y, p.z + cz));
        }
        // dintel a 1 m: solo se pasa agachado (ojos 1.7 > 1)
        penMeshes.push(box(scene, 0.25, 1.2, gap, p.x + hw, y + 1.0, p.z));
        penMeshes.push(box(scene, 0.25, 1.0, gap, p.x + hw, y, p.z)); // muro bajo
      } else {
        const cx = (s.from[0] + s.to[0]) / 2, cz = (s.from[1] + s.to[1]) / 2;
        const ang = Math.atan2(dz, dx);
        const rail = box(scene, len, 0.18, 0.18, p.x + cx, y + 1.6, p.z + cz);
        rail.rotation.y = -ang;
        penMeshes.push(rail);
        const rail2 = box(scene, len, 0.18, 0.18, p.x + cx, y + 0.9, p.z + cz);
        rail2.rotation.y = -ang;
        penMeshes.push(rail2);
        // postes
        const np = Math.max(2, Math.round(len / 3));
        for (let i = 0; i <= np; i++) {
          const t = i / np;
          penMeshes.push(box(scene, 0.22, 2.2, 0.22, p.x + s.from[0] + dx * t, y, p.z + s.from[1] + dz * t));
        }
      }
    }
  }
  const pensMerged = merge('pens', penMeshes, penMat, scene);
  shadowCasters.push(pensMerged);

  // ---------- Plazuela central: fuente ----------
  const fy = groundAt(6, 6);
  const fountain = [
    BABYLON.MeshBuilder.CreateCylinder('f', { diameter: 6, height: 0.8, tessellation: 24 }, scene),
    BABYLON.MeshBuilder.CreateCylinder('fp', { diameter: 1.2, height: 2.4, tessellation: 12 }, scene),
  ];
  fountain[0].position.set(6, fy + 0.4, 6);
  fountain[1].position.set(6, fy + 1.6, 6);
  const fountainMerged = merge('fountain', fountain, matStone, scene);
  shadowCasters.push(fountainMerged);

  return { shadowCasters };
}