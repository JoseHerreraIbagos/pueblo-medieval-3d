// ============================================================
// nature.js (Babylon) — Fase 2: árboles, rocas y arbustos con
// THIN INSTANCES (un draw call por tipo). Colocación determinista
// con mulberry32, evitando caminos, río, aldea y zonas de casas.
// ============================================================
import { CONFIG, mulberry32, groundAt, RIVER, CASTILLO, PUENTE } from './config.js?v=821c4b5cb6f3';

const TEX = './assets/textures/';

function pbr(scene, name, texName, uS, vS, color) {
  const m = new BABYLON.PBRMaterial(name, scene);
  if (texName) {
    const t = new BABYLON.Texture(TEX + texName + '.jpg', scene);
    t.uScale = uS; t.vScale = vS;
    m.albedoTexture = t;
  }
  if (color) m.albedoColor = color;
  m.roughness = 1; m.metallic = 0;
  return m;
}

// ¿Zona prohibida para vegetación (casas, caminos, río, castillo, puente)?
function blocked(x, z) {
  // aldea central (casas)
  const d = Math.hypot(x, z);
  if (d < 42) return true;
  // río yace
  if (Math.abs(x - RIVER.x(z)) < RIVER.mitadAncho + 4) return true;
  // castillo
  if (Math.hypot(x - CASTILLO.cx, z - CASTILLO.cz) < CASTILLO.R + 8) return true;
  // puente
  if (x > PUENTE.x0 - 6 && x < PUENTE.x1 + 6 && Math.abs(z) < PUENTE.zAncho + 6) return true;
  // potreros
  if (Math.hypot(x - 44, z - 30) < 14 || Math.hypot(x + 46, z - 34) < 13) return true;
  return false;
}

export function buildNature(scene, isMobile) {
  const rnd = mulberry32(1337);
  const shadowCasters = [];

  // ---------- Prototipos ----------
  // Árbol: tronco (cilindro) + copa (esfera achatada), 2 thin-instance meshes
  const trunk = BABYLON.MeshBuilder.CreateCylinder('trunk', { diameterTop: 0.35, diameterBottom: 0.55, height: 3, tessellation: 7 }, scene);
  trunk.position.y = 1.5;
  trunk.bakeCurrentTransformIntoVertices();
  const crown = BABYLON.MeshBuilder.CreateSphere('crown', { diameter: 3.4, segments: 6 }, scene);
  crown.position.y = 3.8;
  crown.scaling.y = 0.85;
  crown.bakeCurrentTransformIntoVertices();

  const matTrunk = pbr(scene, 'trunkMat', 'medieval_wood', 1, 1);
  const matCrown = pbr(scene, 'crownMat', null, 0, 0, new BABYLON.Color3(0.22, 0.42, 0.16));
  trunk.material = matTrunk;
  crown.material = matCrown;

  // Rocas: casquete aplanado
  const rock = BABYLON.MeshBuilder.CreateSphere('rock', { diameter: 1.6, segments: 5 }, scene);
  rock.scaling.y = 0.55;
  rock.bakeCurrentTransformIntoVertices();
  const matRock = pbr(scene, 'rockMat', 'old_stone_wall', 1, 1);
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

  function scatter(mesh, count, minS, maxS, avoidRocks = false) {
    const mats = new Float32Array(count * 16);
    const cols = new Float32Array(count * 4);
    let placed = 0, tries = 0;
    while (placed < count && tries < count * 30) {
      tries++;
      const x = (rnd() - 0.5) * (CONFIG.mundo.tam - 30);
      const z = (rnd() - 0.5) * (CONFIG.mundo.tam - 30);
      if (blocked(x, z)) continue;
      const y = groundAt(x, z);
      if (y < CONFIG.mundo.nivelAgua + 0.3) continue; // no en el agua
      const s = minS + rnd() * (maxS - minS);
      const ry = rnd() * Math.PI * 2;
      const m = BABYLON.Matrix.RotationYawPitchRoll(ry, 0, 0)
        .multiply(BABYLON.Matrix.Scaling(s, s, s))
        .multiply(BABYLON.Matrix.Translation(x, y, z));
      m.copyToArray(mats, placed * 16);
      // ligera variación de color
      const v = 0.8 + rnd() * 0.4;
      cols[placed * 4] = v; cols[placed * 4 + 1] = v; cols[placed * 4 + 2] = v; cols[placed * 4 + 3] = 1;
      placed++;
    }
    mesh.thinInstanceSetBuffer('matrix', mats.subarray(0, placed * 16), 16);
    mesh.thinInstanceSetBuffer('color', cols.subarray(0, placed * 4), 4);
    mesh.thinInstanceRefreshBoundingInfo(false);
    mesh.alwaysSelectAsActiveMesh = true;
    return placed;
  }

  scatter(trunk, N_TREES, 0.8, 1.5);
  scatter(crown, N_TREES, 0.8, 1.5);
  scatter(rock, N_ROCKS, 0.5, 1.6);
  scatter(bush, N_BUSH, 0.7, 1.4);

  shadowCasters.push(trunk, crown);

  return { shadowCasters };
}