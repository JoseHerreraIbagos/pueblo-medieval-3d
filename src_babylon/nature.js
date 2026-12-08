// ============================================================
// nature.js (Babylon) — Fase 2.1: árboles, rocas y arbustos con
// THIN INSTANCES. Fix importante: los prototipos se creaban YA
// trasladados (position.y + bake) y luego se volvía a trasladar
// en la matriz de instancia → dobles transformaciones ("postes"
// y copas volando). Ahora los prototipos se quedan en el origen.
// ============================================================
import { CONFIG, mulberry32, groundAt, RIVER, CASTILLO, PUENTE } from './config.js?v=f731154229f2';

const TEX = './assets/textures/';
const obst = (window.__obst = window.__obst || []);

function pbr(scene, name, texName, uS, vS, color) {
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

// ¿Zona prohibida para vegetación (casas, caminos, río, castillo, puente)?
function blocked(x, z) {
  const d = Math.hypot(x, z);
  if (d < 42) return true; // aldea central (casas)
  if (Math.abs(x - RIVER.x(z)) < RIVER.mitadAncho + 4) return true; // río
  if (Math.hypot(x - CASTILLO.cx, z - CASTILLO.cz) < CASTILLO.R + 8) return true; // castillo
  if (x > PUENTE.x0 - 6 && x < PUENTE.x1 + 6 && Math.abs(z) < PUENTE.zAncho + 6) return true; // puente
  if (Math.hypot(x - 44, z - 30) < 14 || Math.hypot(x + 46, z - 34) < 13) return true; // potreros
  return false;
}

export function buildNature(scene, isMobile) {
  const rnd = mulberry32(1337);
  const shadowCasters = [];

  // ---------- Prototipos (SIEMPRE centrados en el origen) ----------
  // Tronco: cilindro de 3 m con la base en y=0 (la geometría se traslada,
  // NO el objeto: si no, la matriz de instancia lo desplaza dos veces).
  const trunk = BABYLON.MeshBuilder.CreateCylinder('trunk', {
    diameterTop: 0.35, diameterBottom: 0.55, height: 3, tessellation: 7,
  }, scene);
  trunk.bakeCurrentTransformIntoVertices();
  trunk.position.y = 1.5;
  trunk.bakeCurrentTransformIntoVertices();

  // Copa: esfera achatada centrada a 3.8 m (base del tronco en y=0)
  const crown = BABYLON.MeshBuilder.CreateSphere('crown', { diameter: 3.4, segments: 6 }, scene);
  crown.position.y = 3.8;
  crown.scaling.y = 0.85;
  crown.bakeCurrentTransformIntoVertices();

  // (bark no existe aún: color marrón de respaldo; forest_leaves sí descargada)
  const matTrunk = pbr(scene, 'trunkMat', null, 1, 1, new BABYLON.Color3(0.42, 0.3, 0.19));
  const matCrown = pbr(scene, 'crownMat', 'forest_leaves', 1, 1);
  trunk.material = matTrunk;
  crown.material = matCrown;

  // Rocas: casquete aplanado (textura de peñascos)
  const rock = BABYLON.MeshBuilder.CreateSphere('rock', { diameter: 1.6, segments: 5 }, scene);
  rock.scaling.y = 0.55;
  rock.bakeCurrentTransformIntoVertices();
  const matRock = pbr(scene, 'rockMat', 'rock_face', 1, 1);
  rock.material = matRock;

  // Arbusto: esfera pequeña verde
  const bush = BABYLON.MeshBuilder.CreateSphere('bush', { diameter: 1.1, segments: 5 }, scene);
  bush.scaling.y = 0.7;
  bush.bakeCurrentTransformIntoVertices();
  bush.position.y = 0.4;
  bush.bakeCurrentTransformIntoVertices();
  const matBush = pbr(scene, 'bushMat', null, 0, 0, new BABYLON.Color3(0.25, 0.45, 0.18));
  bush.material = matBush;

  // ---------- Colocación determinista ----------
  const N_TREES = isMobile ? 90 : 160;
  const N_ROCKS = isMobile ? 30 : 55;
  const N_BUSH = isMobile ? 40 : 80;

  // Reparte una MISMA lista de posiciones entre varias mallas
  // (tronco y copa usan los mismos puntos → el árbol queda completo)
  function makeSpots(count) {
    const spots = [];
    let tries = 0;
    while (spots.length < count && tries < count * 30) {
      tries++;
      const x = (rnd() - 0.5) * (CONFIG.mundo.tam - 30);
      const z = (rnd() - 0.5) * (CONFIG.mundo.tam - 30);
      if (blocked(x, z)) continue;
      const y = groundAt(x, z);
      if (y < CONFIG.mundo.nivelAgua + 0.3) continue; // no en el agua
      const s = 0.8 + rnd() * 0.7;
      const ry = rnd() * Math.PI * 2;
      spots.push({ x, y, z, s, ry });
    }
    return spots;
  }

  function fill(mesh, spots, colVar) {
    const mats = new Float32Array(spots.length * 16);
    const cols = new Float32Array(spots.length * 4);
    for (let i = 0; i < spots.length; i++) {
      const p = spots[i];
      const m = BABYLON.Matrix.RotationYawPitchRoll(p.ry, 0, 0)
        .multiply(BABYLON.Matrix.Scaling(p.s, p.s, p.s))
        .multiply(BABYLON.Matrix.Translation(p.x, p.y, p.z));
      m.copyToArray(mats, i * 16);
      const v = colVar ? 0.8 + rnd() * 0.4 : 1;
      cols[i * 4] = v; cols[i * 4 + 1] = v; cols[i * 4 + 2] = v; cols[i * 4 + 3] = 1;
    }
    mesh.thinInstanceSetBuffer('matrix', mats, 16);
    mesh.thinInstanceSetBuffer('color', cols, 4);
    mesh.thinInstanceRefreshBoundingInfo(false);
    mesh.alwaysSelectAsActiveMesh = true;
    return spots.length;
  }

  // Árboles: tronco y copa comparten posiciones
  const treeSpots = makeSpots(N_TREES);
  fill(trunk, treeSpots, true);
  fill(crown, treeSpots, true);
  // Colisión de árboles (círculo pequeño en el tronco)
  for (const p of treeSpots) obst.push({ x: p.x, z: p.z, r: 0.55 * p.s, h: 4 });

  // Rocas y arbustos
  const rockSpots = makeSpots(N_ROCKS);
  fill(rock, rockSpots, true);
  const bushSpots = makeSpots(N_BUSH);
  fill(bush, bushSpots, true);

  shadowCasters.push(trunk, crown);

  return { shadowCasters };
}
