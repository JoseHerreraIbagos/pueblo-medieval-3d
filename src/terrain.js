// ============================================================
// terrain.js — terreno procedural, río, caminos y agua
// ============================================================
import * as THREE from 'three';
import { CONFIG, TEX, COLOR } from './config.js';
import { clamp, lerp, smoothstep, fbm, mulberry32 } from './utils.js';

// ---------- funciones de mundo (compartidas con otros módulos) ----------
export const RIVER = {
  // río norte-sur al este del pueblo
  x: (z) => 130 + 18 * Math.sin(z * 0.03),
  mitadAncho: 26,        // foso excavado
  fondo: -2.3,
};

export function heightAt(x, z) {
  let h = fbm(x * 0.012 + 7.3, z * 0.012 + 3.1, 4) * 4.2 - 0.6;

  // colinas en el borde del mapa
  const d = Math.hypot(x, z);
  if (d > 118) h += Math.pow((d - 118) / 55, 2) * 16;

  // aplanado del núcleo del pueblo (plaza ≈ y 0.9)
  const flat = smoothstep(CONFIG.mundo.radioAldea + 28, CONFIG.mundo.radioAldea - 18, d);
  h = lerp(h, 0.9, flat * 0.92);

  // excavación del río
  const dr = Math.abs(x - RIVER.x(z));
  const chan = smoothstep(RIVER.mitadAncho, 7, dr);
  h = lerp(h, RIVER.fondo, chan);

  return h;
}

// terraplén del castillo (plano elevado, NO aplanado por radioAldea que solo llega a d=95)
export const CASTILLO = { cx: 66, cz: -46, R: 26, y: 2.3 };

// altura del suelo incluyendo el tablero del puente este (x≈130, z≈0)
export const PUENTE = { x0: 103, x1: 157, zAncho: 4.5, yBase: 1.35, arco: 0.65 };
export function bridgeDeckY(x) {
  const t = (x - 130) / 27; // -1..1 sobre el puente
  return PUENTE.yBase + PUENTE.arco * Math.cos(clamp(t, -1, 1) * Math.PI * 0.5);
}
export function groundAt(x, z) {
  let h = heightAt(x, z);
  if (x > PUENTE.x0 && x < PUENTE.x1 && Math.abs(z) < PUENTE.zAncho + 0.5) {
    h = Math.max(h, bridgeDeckY(x));
  }
  // terraplén del castillo: sube suavemente hasta su altura plana
  const dc = Math.hypot(x - CASTILLO.cx, z - CASTILLO.cz);
  if (dc < CASTILLO.R) {
    const f = smoothstep(CASTILLO.R, CASTILLO.R * 0.55, dc);
    h = lerp(h, CASTILLO.y, f);
  }
  return h;
}

// ---------- caminos ----------
const ROAD_DEFS = [
  // principal este-oeste (cruza el río por el puente) — nace en la plaza
  [[-64, 2], [-50, 6], [-20, 6], [0, 8], [30, 4], [70, 2], [103, 0], [130, 0], [157, 0], [186, 2]],
  // norte → castillo (conectada a la plaza; termina JUNTO a la puerta del castillo, no dentro)
  [[8, 6], [26, -8], [40, -20], [47, -32], [48, -41]],
  // oeste → iglesia (conectada a la plaza y termina junto a la iglesia)
  [[-6, 2], [-30, -2], [-52, -6], [-60, -8]],
  // sur → molino y campos (conectada a la plaza)
  [[4, 12], [8, 38], [14, 62], [18, 80]],
  // campos sur-poniente (conectada al camino sur)
  [[8, 40], [-14, 52], [-38, 62]],
  // camino ribereño este (junto al río)
  [[108, -30], [112, 0], [112, 30], [118, 60]],
  // este: cruce del puente → castillo (conecta la plaza con la puerta del castillo)
  [[30, 4], [49, -4], [64, -14], [72, -28], [62, -40], [52, -44], [48, -42]],
];

let roadSamples = []; // [{x,z}] para saber "¿estoy en camino?"

function buildRoads(scene, texLoader) {
  const entries = [];
  const W = 4.6; // ancho del camino
  for (const def of ROAD_DEFS) {
    const pts = def.map(([x, z]) => {
      const y = Math.max(heightAt(x, z), (Math.abs(z) < PUENTE.zAncho + 0.5 && x > PUENTE.x0 && x < PUENTE.x1) ? bridgeDeckY(x) : -99) + 0.07;
      return new THREE.Vector3(x, y, z);
    });
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2);
    const N = 90;
    const samples = curve.getPoints(N);
    let vLen = 0;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const p = samples[i];
      const pPrev = samples[Math.max(0, i - 1)];
      const pNext = samples[Math.min(N, i + 1)];
      const tan = new THREE.Vector3().subVectors(pNext, pPrev).normalize();
      const side = new THREE.Vector3(-tan.z, 0, tan.x).multiplyScalar(W / 2);
      if (i > 0) vLen += p.distanceTo(samples[i - 1]);
      const y = p.y;
      pos.push(p.x - side.x, y, p.z - side.z);
      pos.push(p.x + side.x, y, p.z + side.z);
      uv.push(0, vLen / 7, 1, vLen / 7);
      if (i < N) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      if (i % 3 === 0) roadSamples.push({ x: p.x, z: p.z });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    entries.push(g);
  }
  // unir todos los caminos en 1 geometría
  let total = 0;
  for (const g of entries) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  const idx = [];
  let vo = 0, io = 0;
  for (const g of entries) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, vo * 3);
    uv.set(g.attributes.uv.array, vo * 2);
    const gi = g.index.array;
    for (let i = 0; i < gi.length; i++) idx.push(gi[i] + vo);
    vo += n;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setIndex(idx);
  merged.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: texLoader(TEX.camino, 1, 1),
    roughness: 1,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(merged, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return { mesh, roadSamples };
}

function isOnRoad(x, z) {
  for (const s of roadSamples) {
    const dx = s.x - x, dz = s.z - z;
    if (dx * dx + dz * dz < 16) return true; // radio 4 m
  }
  return false;
}

// ---------- agua ----------
function buildWater(scene) {
  const geo = new THREE.PlaneGeometry(CONFIG.mundo.tam + 30, CONFIG.mundo.tam + 30, 48, 48);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(COLOR.agua) },
        uSunDir: { value: new THREE.Vector3(0.5, 0.8, 0.3) },
      },
    ]),
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      uniform float uTime;
      varying vec3 vWorld;
      void main() {
        vec3 p = position;
        p.y += sin(p.x * 0.35 + uTime * 1.4) * 0.05 + cos(p.z * 0.3 + uTime * 1.1) * 0.05;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */`
      #include <fog_pars_fragment>
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uSunDir;
      varying vec3 vWorld;
      void main() {
        vec2 q = vWorld.xz;
        float w1 = sin(q.x * 1.7 + uTime * 2.2) * sin(q.y * 1.3 - uTime * 1.7);
        float w2 = sin((q.x + q.y) * 0.9 + uTime * 1.2);
        float sparkle = pow(max(0.0, w1 * 0.6 + w2 * 0.4), 6.0);
        vec3 col = uColor * (0.75 + 0.25 * w1);
        col += vec3(1.0, 0.95, 0.8) * sparkle * 0.35;
        gl_FragColor = vec4(col, 0.88);
        #include <fog_fragment>
      }
    `,
    fog: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = CONFIG.mundo.nivelAgua;
  scene.add(mesh);
  return { mesh, mat };
}

// ---------- construcción principal ----------
export function createTerrain(scene, textures) {
  const { mundo } = CONFIG;

  // malla del terreno con colores por vértice (hierba/roca/lodo)
  const geo = new THREE.PlaneGeometry(mundo.tam, mundo.tam, mundo.segmentos, mundo.segmentos);
  geo.rotateX(-Math.PI / 2);
  const posAttr = geo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cGrass = new THREE.Color(0x5d7a3a), cRock = new THREE.Color(0x6b675f),
        cMud = new THREE.Color(0x57452e), cHigh = new THREE.Color(0x77746c);
  const tmp = new THREE.Color();
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i), z = posAttr.getZ(i);
    const h = heightAt(x, z);
    posAttr.setY(i, h);
    // pendiente aproximada
    const e = 1.2;
    const sx = Math.abs(heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
    const sz = Math.abs(heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
    const slope = Math.max(sx, sz);
    tmp.copy(cGrass).multiplyScalar(0.85 + fbm(x * 0.08, z * 0.08, 2) * 0.3);
    if (slope > 0.55) tmp.lerp(cRock, smoothstep(0.55, 1.1, slope));
    if (h > 8) tmp.lerp(cHigh, smoothstep(8, 14, h));
    const dr = Math.abs(x - RIVER.x(z));
    if (dr < 30 && h < 0.6) tmp.lerp(cMud, smoothstep(30, 12, dr));
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const grassTex = textures(TEX.hierba);
  grassTex.repeat.set(70, 70);
  const mat = new THREE.MeshStandardMaterial({
    map: grassTex, vertexColors: true, roughness: 1, metalness: 0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);

  // plaza empedrada central
  const plazaGeo = new THREE.CircleGeometry(23, 40);
  plazaGeo.rotateX(-Math.PI / 2);
  const plazaTex = textures(TEX.empedrado);
  plazaTex.repeat.set(9, 9);
  const plaza = new THREE.Mesh(plazaGeo, new THREE.MeshStandardMaterial({
    map: plazaTex, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  plaza.position.y = 0.96;
  plaza.receiveShadow = true;
  scene.add(plaza);

  const roads = buildRoads(scene, textures);
  const water = buildWater(scene);
  // exportar muestras de caminos para que los NPCs caminen sobre ellos
  const roadSamplesExport = roadSamples;

  return {
    mesh, roads, plaza, water,
    roadSamples: roadSamplesExport,
    update(t) { water.mat.uniforms.uTime.value = t; },
    isOnRoad,
    groundAt,
    heightAt,
  };
}