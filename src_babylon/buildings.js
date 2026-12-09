// ============================================================
// buildings.js (Babylon) — Fase 2.1: casas con ventanas, puertas,
// chimeneas y techos ajustados; castillo anclado al terreno con
// puerta de rejas; iglesia y molino; potreros con accesos bajos.
// Colisiones: cada edificio registrador cajas en window.__obst.
// ============================================================
import { CONFIG, groundAt, CASTILLO } from './config.js?v=f731154229f2';

const TEX = './assets/textures/';

// Material PBR con textura; fallback a color liso si la textura no existe
function pbr(scene, name, texName, uS = 1, vS = 1, color = null) {
  const m = new BABYLON.PBRMaterial(name, scene);
  if (texName) {
    const t = new BABYLON.Texture(TEX + texName + '_diff.jpg', scene);
    t.uScale = uS; t.vScale = vS;
    m.albedoTexture = t;
  }
  if (color) m.albedoColor = color;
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
  // Prisma triangular (techo a dos aguas). Fix "techos invisibles/lados
  // que faltan": las winding de las laderas estaban invertidas, así que
  // el back-culling las ocultaba desde fuera. Ahora los índices son
  // consistentes con ComputeNormals Y además se desactiva el culling
  // en los materiales de tejado (doble seguridad).
  const hw = w / 2, hd = d / 2;
  const positions = [
    // 0-2: frontal (-Z)   3-5: trasero (+Z)
    -hw, 0, -hd,  hw, 0, -hd,  0, h, -hd,
    -hw, 0,  hd,  hw, 0,  hd,  0, h,  hd,
    // 6-11: ladera IZQUIERDA (x=-hw), 2 triángulos
    -hw, 0, -hd,  -hw, 0,  hd,  0, h, -hd,
     0, h, -hd,  -hw, 0,  hd,  0, h,  hd,
    // 12-17: ladera DERECHA (x=+hw), 2 triángulos
     hw, 0, -hd,  hw, 0,  hd,  0, h, -hd,
     0, h, -hd,  hw, 0,  hd,  0, h,  hd,
  ];
  const indices = [0,1,2,  3,5,4,  6,7,8, 9,10,11,  12,13,14, 15,16,17];
  const uvs = [0,0, 1,0, .5,1,  0,0, 1,0, .5,1,  0,0,1,0,.5,1, 0,0,1,0,.5,1];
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

// Registro de obstáculos para colisiones (lo consume main.js)
const obst = (window.__obst = window.__obst || []);
function addBox(x, z, hw, hd, h) {
  obst.push({ x, z, hw, hd, h });
}
function addCircle(x, z, r, h) {
  obst.push({ x, z, r, h });
}

// ---------- Sistema de puertas (abrir/cerrar con E; NPCs las usan) ----------
// registry global: { mesh, abierto, anim, x, z, y, w, h }
const doors = (window.__doors = window.__doors || []);
function registerDoor(scene, mesh, opts) {
  // pivot en el borde izquierdo de la puerta (bisagra)
  const pivot = new BABYLON.Mesh('doorPivot', scene);
  pivot.position.set(opts.x - opts.w / 2, opts.y, opts.z);
  // la malla se reposiciona respecto al pivot (la geometría está en mundo)
  mesh.parent = pivot;
  mesh.position.subtractInPlace(pivot.position);
  const d = { mesh: pivot, abierto: false, opts };
  doors.push(d);
  return d;
}

// Anima una puerta hacia abierto/cerrado (la llaman main.js con E y los NPCs)
export function toggleDoor(d) {
  d.abierto = !d.abierto;
  const target = d.abierto ? -Math.PI / 2 : 0;
  const anim = new BABYLON.Animation('da', 'rotation.y', 60,
    BABYLON.Animation.ANIMATIONTYPE_FLOAT, BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT);
  const keys = [
    { frame: 0, value: d.mesh.rotation.y },
    { frame: 30, value: target },
  ];
  anim.setKeys(keys);
  d.mesh.animations = [anim];
  d.opts.scene.beginDirectAnimation(d.mesh, [anim], 0, 30, false);
  //Colisión: la puerta cerrada bloquea; abierta no
  const o = d.opts.obst;
  if (o) o.disabled = d.abierto;
  return d.abierto;
}

export function buildBuildings(scene, isMobile) {
  const shadowCasters = [];

  // ---------- Materiales compartidos ----------
  const matWood    = pbr(scene, 'wood',   'medieval_wood', 2, 2);
  const matPlank   = pbr(scene, 'plank',  'brown_planks_03', 1, 1);
  const matThatch  = pbr(scene, 'thatch', 'thatch_roof_angled', 2, 2);
  const matTile    = pbr(scene, 'tile',   'roof_tiles_14', 2, 2);
  const matReed    = pbr(scene, 'reed',   'reed_roof_04', 2, 2);
  // Tejados: sin back-face culling (nunca se ven "invisibles" desde un lado)
  for (const m of [matThatch, matTile, matReed]) m.backFaceCulling = false;
  const matStone   = pbr(scene, 'stone',  'cobblestone_01', 2, 2); // fuente y adoquines
  const matCastBrick = pbr(scene, 'castle', 'castle_brick_01', 2, 2);
  const matPlaster = pbr(scene, 'plaster','clay_plaster', 2, 2);
  const matMetal   = pbr(scene, 'metal',  'metal_plate', 1, 1, new BABYLON.Color3(0.45, 0.47, 0.5));
  matMetal.metallic = 0.85; matMetal.roughness = 0.45;
  // Ventanas SEMITRANSPARENTES: se ve el interior (req. del usuario)
  const matWindow = new BABYLON.PBRMaterial('window', scene);
  matWindow.albedoColor = new BABYLON.Color3(0.55, 0.7, 0.8);
  matWindow.emissiveColor = new BABYLON.Color3(0.05, 0.08, 0.1);
  matWindow.roughness = 0.15; matWindow.metallic = 0.1;
  matWindow.alpha = 0.35;
  matWindow.backFaceCulling = false;
  const matDoor    = pbr(scene, 'door',   'wooden_gate', 1, 1);

  // ---------- Casa prototipo (thin instances) ----------
  // Casa 6x3x5 con puerta al sur (-Z), 2 ventanas al este/oeste y
  // 2 ventanas al norte; tejado a dos aguas de 1.7 m (antes 2.2 → "demasiado alto").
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
  // Chimenea (techo, lateral este)
  walls.push(box(scene, 0.7, 1.6, 0.7, 1.8, 3.6, 1.2));

  const houseWalls = merge('houseWalls', walls, matPlank, scene);

  // Puerta de madera (hueco sur) — malla fina separada (thin instance).
  // Las casas son thin instances: la puerta se instancia igual. La
  // mecánica de abrir/cerrar con E se aplicará a la puerta MAESTRA del
  // castillo (única puerta real por ahora); las casas se abrirán en
  // fase 3 con aldeanos (requiere mallas por casa, no thin instances).
  const doorMesh = box(scene, doorW - 0.15, doorH - 0.1, 0.12, 0, 0.05, -2.35);
  const houseDoor = merge('houseDoor', [doorMesh], matDoor, scene);

  // Ventanas: planas oscuras ligeramente sobresalientes (1 x 1 m a 1.6 m de altura)
  const winParts = [
    box(scene, 0.12, 1, 1, -2.95, 1.6, -1),   // oeste
    box(scene, 0.12, 1, 1, -2.95, 1.6,  1),   // oeste
    box(scene, 0.12, 1, 1,  2.95, 1.6, -1),   // este
    box(scene, 0.12, 1, 1,  2.95, 1.6,  1),   // este
    box(scene, 1, 1, 0.12, -1.5, 1.6,  2.45), // norte
    box(scene, 1, 1, 0.12,  1.5, 1.6,  2.45), // norte
  ];
  const houseWindows = merge('houseWindows', winParts, matWindow, scene);

  // Techo: 6.8 x 1.7 x 5.8 (más bajo y con aleros)
  const houseRoof = prism(scene, 6.8, 1.7, 5.8, 0, 3.4, 0);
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
    // Colisión: caja 6.4 x 5.4 rotada (aproximada con círculo radio 4 para simplicidad)
    addCircle(x, z, 4.2, 5);
  }
  for (const mesh of [houseWalls, houseDoor, houseWindows, houseRoof]) {
    mesh.thinInstanceSetBuffer('matrix', wm, 16);
    mesh.thinInstanceRefreshBoundingInfo(false);
    mesh.alwaysSelectAsActiveMesh = true;
  }
  houseWalls.thinInstanceSetBuffer('color', col, 4);
  // Colisión de la casa 0 con la puerta (para que al abrirla se pueda entrar)
  // — por ahora la casa colisiona como círculo completo (addCircle ya hecho).
  shadowCasters.push(houseWalls, houseRoof);

  // ---------- Castillo (66,-46) — anclado al terreno ----------
  // Fix "flota": antes se usaba cy=2.3 fijo; ahora cy = groundAt() real.
  const cy = groundAt(CASTILLO.cx, CASTILLO.cz);
  const keep = [
    box(scene, 14, 9, 14, 66, cy, -46),                 // torreón central
    box(scene, 4, 12, 4, 58, cy, -54), box(scene, 4, 12, 4, 74, cy, -54), // torres norte
    box(scene, 4, 12, 4, 58, cy, -38), box(scene, 4, 12, 4, 74, cy, -38), // torres sur
    box(scene, 20, 5, 1.2, 66, cy, -59),                // muralla norte
    box(scene, 1.2, 5, 24, 56, cy, -46), box(scene, 1.2, 5, 24, 76, cy, -46),
  ];
  // Muralla sur PARTIDA en 2 tramos + dintel (hueco central de gateW).
  const gateW = 3.2, gateH = 3.4;
  const murSurSide = (20 - gateW) / 2;
  keep.push(box(scene, murSurSide, 5, 1.2, 66 - gateW/2 - murSurSide/2, cy, -33));
  keep.push(box(scene, murSurSide, 5, 1.2, 66 + gateW/2 + murSurSide/2, cy, -33));
  keep.push(box(scene, gateW, 5 - gateH, 1.2, 66, cy + gateH, -33)); // dintel

  const keepMerged = merge('castle', keep, matCastBrick, scene);
  keepMerged.checkCollisions = true;
  shadowCasters.push(keepMerged);
  // Colisiones del castillo: torreón + 4 torres + murallas (cajas)
  addBox(66, -46, 7.2, 7.2, 12);
  addBox(58, -54, 2.2, 2.2, 13); addBox(74, -54, 2.2, 2.2, 13);
  addBox(58, -38, 2.2, 2.2, 13); addBox(74, -38, 2.2, 2.2, 13);
  addBox(66, -33, 10, 0.8, 6); addBox(66, -59, 10, 0.8, 6);
  addBox(56, -46, 0.8, 12, 6); addBox(76, -46, 0.8, 12, 6);

  // Puerta de rejas de metal (hueco sur, x 64.4..67.6, z=-33).
  // Se registra como puerta funcional (se abre/cerrando con E, la usan los NPCs).
  const bars = [];
  for (let i = 0; i < 6; i++) {
    const bx = 66 - gateW/2 + 0.35 + i * ((gateW - 0.7) / 5);
    bars.push(box(scene, 0.09, gateH - 0.15, 0.09, bx, cy + 0.05, -33));
  }
  bars.push(box(scene, gateW - 0.3, 0.09, 0.09, 66, cy + gateH - 0.5, -33));
  bars.push(box(scene, gateW - 0.3, 0.09, 0.09, 66, cy + 1.2, -33));
  const gate = merge('castleGate', bars, matMetal, scene);
  shadowCasters.push(gate);
  const gateObst = { x: 66, z: -33, hw: gateW / 2, hd: 0.3, h: 5 };
  obst.push(gateObst);
  registerDoor(scene, gate, { scene, x: 66, z: -33, y: cy, w: gateW, h: gateH, obst: gateObst });

  const keepRoof = prism(scene, 15, 4, 15, 66, cy + 9, -46);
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
  churchMerged.checkCollisions = true;
  shadowCasters.push(churchMerged);
  addBox(-62, -6, 4.2, 7.2, 7); addBox(-62, -14, 2.2, 2.2, 11);
  const churchRoof = prism(scene, 8.8, 2.8, 14.8, -62, iy + 6, -6);
  churchRoof.material = matTile;
  shadowCasters.push(churchRoof);
  const towerRoof = prism(scene, 4.6, 2.4, 4.6, -62, iy + 10, -14);
  towerRoof.material = matTile;
  // Ventanas de la iglesia (nave, laterales)
  const churchWins = merge('churchWindows', [
    box(scene, 0.12, 1.6, 0.8, -66.1, iy + 2.2, -9),
    box(scene, 0.12, 1.6, 0.8, -66.1, iy + 2.2, -5),
    box(scene, 0.12, 1.6, 0.8, -66.1, iy + 2.2, -1),
    box(scene, 0.12, 1.6, 0.8, -57.9, iy + 2.2, -9),
    box(scene, 0.12, 1.6, 0.8, -57.9, iy + 2.2, -5),
    box(scene, 0.12, 1.6, 0.8, -57.9, iy + 2.2, -1),
  ], matWindow, scene);

  // ---------- Molino (18,78) ----------
  const my = groundAt(18, 78);
  const mill = [
    box(scene, 6, 7, 6, 18, my, 78),
    box(scene, 7, 0.5, 7, 18, my + 7, 78),
  ];
  const millMerged = merge('mill', mill, matPlaster, scene);
  millMerged.checkCollisions = true;
  shadowCasters.push(millMerged);
  addBox(18, 78, 3.2, 3.2, 8);
  const millRoof = prism(scene, 6.6, 2.2, 6.6, 18, my + 7.5, 78);
  millRoof.material = matReed;

  // ---------- POTREROS con accesos bajos (dinámica agacharse) ----------
  const penMat = pbr(scene, 'pen', 'wooden_gate', 1, 1);
  const pens = [
    { x: 44, z: 30, w: 16, d: 12 },  // potro este
    { x: -46, z: 34, w: 14, d: 10 }, // potro oeste
  ];
  const penMeshes = [];
  for (const p of pens) {
    const y = groundAt(p.x, p.z);
    const hw = p.w / 2, hd = p.d / 2;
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
        const gap = 2.4;
        const segLen = (len - gap) / 2;
        for (const off of [segLen / 2, len - segLen / 2]) {
          const cx = s.from[0] + (dx / len) * off, cz = s.from[1] + (dz / len) * off;
          penMeshes.push(box(scene, 0.25, 2.2, segLen, p.x + cx, y, p.z + cz));
        }
        penMeshes.push(box(scene, 0.25, 1.2, gap, p.x + hw, y + 1.0, p.z)); // dintel a 1 m
        penMeshes.push(box(scene, 0.25, 1.0, gap, p.x + hw, y, p.z));       // muro bajo
      } else {
        const cx = (s.from[0] + s.to[0]) / 2, cz = (s.from[1] + s.to[1]) / 2;
        const ang = Math.atan2(dz, dx);
        const rail = box(scene, len, 0.18, 0.18, p.x + cx, y + 1.6, p.z + cz);
        rail.rotation.y = -ang;
        penMeshes.push(rail);
        const rail2 = box(scene, len, 0.18, 0.18, p.x + cx, y + 0.9, p.z + cz);
        rail2.rotation.y = -ang;
        penMeshes.push(rail2);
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
  // Colisiones de los potreros: 4 muros por potro. El hueco de la puerta
  // (lado este, 2.4 m de ancho) queda SIN obstáculo: se entra agachándose
  // (la cámara baja a 0.95 m y pasa bajo el dintel de 1 m).
  for (const p of pens) {
    const hw2 = p.w / 2, hd2 = p.d / 2;
    obst.push({ x: p.x, z: p.z - hd2, hw: hw2, hd: 0.25, h: 2.4 }); // sur
    obst.push({ x: p.x, z: p.z + hd2, hw: hw2, hd: 0.25, h: 2.4 }); // norte
    obst.push({ x: p.x - hw2, z: p.z, hw: 0.25, hd: hd2, h: 2.4 }); // oeste
    // este: 2 tramos dejando el hueco central de 2.4 m
    const segLen = (p.d - 2.4) / 2;
    obst.push({ x: p.x + hw2, z: p.z - hd2 + segLen / 2, hw: 0.25, hd: segLen / 2, h: 2.4 });
    obst.push({ x: p.x + hw2, z: p.z + hd2 - segLen / 2, hw: 0.25, hd: segLen / 2, h: 2.4 });
  }

  // ---------- Plazuela central: fuente ----------
  const fy = groundAt(6, 6);
  const fountain = [
    BABYLON.MeshBuilder.CreateCylinder('f', { diameter: 6, height: 0.8, tessellation: 24 }, scene),
    BABYLON.MeshBuilder.CreateCylinder('fp', { diameter: 1.2, height: 2.4, tessellation: 12 }, scene),
  ];
  fountain[0].position.set(6, fy + 0.4, 6);
  fountain[1].position.set(6, fy + 1.6, 6);
  const fountainMerged = merge('fountain', fountain, matStone, scene);
  fountainMerged.checkCollisions = true;
  addCircle(6, 6, 3.2, 2.5);
  shadowCasters.push(fountainMerged);

  return { shadowCasters, obstacles: obst };
}
