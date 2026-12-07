// ============================================================
// buildings.js — casas procedurales, castillo, iglesia, molino,
// plaza, puente. Todas las geometrías estáticas se fusionan por
// material (pocos draw calls). Devuelve colisiones AABB, puntos
// de humo y posiciones de faroles para otros módulos.
// ============================================================
import * as THREE from 'three';
import { TEX } from './config.js';
import { mergeGeoms, M, mulberry32 } from './utils.js';
import { heightAt, bridgeDeckY } from './terrain.js';

export function createBuildings(scene, textures) {
  const rnd = mulberry32(1337);

  // ---- recolector: matKey → geometrías (se funden al final) ----
  const groups = new Map();
  const colliders = [];      // {minX,maxX,minZ,maxZ,h}
  const smokeSpots = [];     // {x,y,z}
  const lanternSpots = [];   // {x,y,z}
  const flags = [];          // mallas animadas
  let millBlades = null;     // grupo animado

  const MATS = {
    piedra:  { map: TEX.piedra,  rough: 1 },
    yeso:    { map: TEX.yeso,    rough: 1 },
    madera:  { map: TEX.madera,  rough: 0.9 },
    tablones:{ map: TEX.tablones, rough: 0.9 },
    paja:    { map: TEX.paja,    rough: 1 },
    teja:    { map: TEX.teja,    rough: 0.85 },
    ladrillo:{ map: TEX.ladrillo, rough: 1 },
    puerta:  { map: TEX.puerta,  rough: 0.85 },
    barril:  { map: TEX.barril,  rough: 0.9 },
    junco:   { map: TEX.junco,   rough: 1 },
    musgo:   { map: TEX.musgo,   rough: 1 },
    ventana: { color: 0x241c10, emissive: 0xffa640, emissiveIntensity: 0, rough: 0.4 },
    toldo:   { color: 0x8a2f23, rough: 1 },
    toldo2:  { color: 0x2f5a8a, rough: 1 },
    metal:   { color: 0x33302a, rough: 0.6, metal: 0.6 },
  };
  const matCache = new Map();
  function getMat(key) {
    if (matCache.has(key)) return matCache.get(key);
    const def = MATS[key];
    const m = new THREE.MeshStandardMaterial({
      color: def.color ?? 0xffffff,
      roughness: def.rough ?? 1,
      metalness: def.metal ?? 0,
    });
    if (def.emissive !== undefined) {
      m.emissive = new THREE.Color(def.emissive);
      m.emissiveIntensity = def.emissiveIntensity;
    }
    if (def.map) { m.map = textures(def.map); }
    matCache.set(key, m);
    return m;
  }

  function push(matKey, geom, matrix) {
    if (!groups.has(matKey)) groups.set(matKey, []);
    groups.get(matKey).push({ geom, matrix });
  }
  function uvScale(geom, su, sv) {
    const uv = geom.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    return geom;
  }
  function box(matKey, w, h, d, x, y, z, ry = 0, uvS = 2.5) {
    const g = new THREE.BoxGeometry(w, h, d);
    uvScale(g, Math.max(w, d) / uvS, h / uvS);
    push(matKey, g, M(x, y, z, 0, ry, 0));
  }
  function cyl(matKey, rTop, rBot, h, x, y, z, seg = 10, ry = 0, uvS = 2.5) {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, seg);
    uvScale(g, (Math.PI * (rTop + rBot)) / uvS, h / uvS);
    push(matKey, g, M(x, y, z, 0, ry, 0));
  }
  function cone(matKey, r, h, x, y, z, seg = 10, uvS = 2.5) {
    const g = new THREE.ConeGeometry(r, h, seg);
    uvScale(g, (2 * Math.PI * r) / uvS, h / uvS);
    push(matKey, g, M(x, y, z));
  }
  // tejado a dos aguas (caballete a lo largo de x)
  function gableRoof(matKey, w, d, h, x, y, z, ry = 0, oh = 0.5) {
    const W = w / 2 + oh, D = d / 2 + oh;
    const p = [];
    const quad = (a, b, c, e) => { p.push(...a, ...b, ...c, ...a, ...c, ...e); };
    const V = (px, py, pz) => [px, py, pz];
    quad(V(-W, 0, D), V(W, 0, D), V(W, h, 0), V(-W, h, 0));
    quad(V(W, 0, -D), V(-W, 0, -D), V(-W, h, 0), V(W, h, 0));
    quad(V(W, 0, D), V(W, 0, -D), V(W, h, 0), V(W, h, 0));
    quad(V(-W, 0, -D), V(-W, 0, D), V(-W, h, 0), V(-W, h, 0));
    const slope = Math.hypot(D, h);
    // UV simple: u a lo largo, v por triángulo
    const uv2 = [];
    for (let t = 0; t < 8; t++) uv2.push(0, 0, 1, 0, t < 6 ? 0.5 : 0, 0.5);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv2.flatMap((v, i) => i % 2 === 0 ? [v * (2 * W) / 3] : [v * slope / 1.5]), 2));
    g.computeVertexNormals();
    push(matKey, g, M(x, y, z, 0, ry, 0));
    // TIMÓNES: triángulos verticales en los extremos que cierran el hueco bajo el alero
    // (si no, el tejado queda "separado" del muro y se ve el interior)
    const t2 = [];
    t2.push(-w / 2, 0, d / 2, -w / 2, h, 0, -w / 2, 0, -d / 2);
    t2.push(w / 2, 0, -d / 2, w / 2, h, 0, w / 2, 0, d / 2);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(t2, 3));
    tg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0.5, 1, 1, 0, 0, 0, 0.5, 1, 1, 0], 2));
    tg.computeVertexNormals();
    push(matKey, tg, M(x, y, z, 0, ry, 0));
  }
  function addCollider(cx, cz, w, d, h = 6) {
    colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, h });
  }

  // ================================================================
  // 1) CASA PROCEDURAL
  // ================================================================
  function house(x, z, ry, seed) {
    const r = mulberry32(seed);
    const w = 5 + r() * 3.5, d = 4.5 + r() * 3;
    const floors = r() < 0.45 ? 2 : 1;
    const wallH = 2.7 * floors;
    const style = r();
    const wallKey = style < 0.5 ? 'yeso' : 'madera';
    const roofKey = style < 0.3 ? 'paja' : (style < 0.6 ? 'teja' : 'junco');
    const y0 = heightAt(x, z);

    // zócalo de piedra
    box('piedra', w + 0.35, 0.7, d + 0.35, x, y0 + 0.25, z, ry);
    // cuerpo
    box(wallKey, w, wallH, d, x, y0 + 0.6 + wallH / 2, z, ry);

    // entramado de madera (vigas) sobre yeso
    if (wallKey === 'yeso' && r() < 0.75) {
      const bw = 0.16;
      const cosr = Math.cos(ry), sinr = Math.sin(ry);
      const off = (lx, lz) => [x + lx * cosr + lz * sinr, z - lx * sinr + lz * cosr];
      // postes verticales por fachas
      for (const fz of [-d / 2 - 0.02, d / 2 + 0.02]) {
        const n = Math.floor(w / 1.7);
        for (let i = 0; i <= n; i++) {
          const lx = -w / 2 + (w / n) * i;
          const [px, pz] = off(lx, fz);
          box('madera', bw, wallH, bw, px, y0 + 0.6 + wallH / 2, pz, ry, 1);
        }
      }
      // listón horizontal medio
      for (const fz of [-d / 2 - 0.02, d / 2 + 0.02]) {
        const [px, pz] = off(0, fz);
        box('madera', w, bw, bw, px, y0 + 0.6 + wallH * 0.55, pz, ry, 1);
      }
    }

    // techo
    const roofH = w * (roofKey === 'paja' ? 0.52 : 0.4);
    gableRoof(roofKey, w, d, roofH, x, y0 + 0.6 + wallH, z, ry, 0.55);

    // puerta (fachada +z local)
    const cosr = Math.cos(ry), sinr = Math.sin(ry);
    const doorOff = (r() - 0.5) * (w - 2.2);
    const [dx, dz] = [x + doorOff * cosr + (d / 2 + 0.07) * Math.sin(ry), z - doorOff * sinr + (d / 2 + 0.07) * cosr];
    box('puerta', 1.15, 2.05, 0.14, dx, y0 + 0.6 + 1.02, dz, ry, 1.2);

    // ventanas emisivas
    const winY = y0 + 0.6 + (floors === 2 ? 1.9 : 1.8);
    for (const s of [-1, 1]) {
      const lx = s * (w / 4 + 0.3);
      const [px, pz] = [x + lx * cosr + (d / 2 + 0.06) * Math.sin(ry), z - lx * sinr + (d / 2 + 0.06) * cosr];
      box('ventana', 0.85, 1.05, 0.1, px, winY, pz, ry, 1);
    }
    const [sx2, sz2] = [x + (w / 2 + 0.06) * cosr, z - (w / 2 + 0.06) * sinr];
    box('ventana', 0.1, 1.0, 0.85, sx2, winY, sz2, ry, 1);

    // chimenea (base DENTRO del tejado, corona bien por encima de la cumbrera)
    const chx = x + (w / 4) * cosr, chz = z - (w / 4) * sinr;
    const baseY = y0 + 0.6 + wallH + roofH * 0.35;
    const chH = roofH * 0.95 + 1.1;
    box('piedra', 0.8, chH, 0.8, chx, baseY + chH / 2, chz, ry, 1.2);
    // remate de la chimenea
    box('piedra', 1.0, 0.18, 1.0, chx, baseY + chH + 0.09, chz, ry, 1.2);
    smokeSpots.push({ x: chx, y: baseY + chH + 0.3, z: chz });

    addCollider(x, z, w + 0.6, d + 0.6, wallH + 2);
  }

  // distribución de casas por barrios (determinista)
  const HOUSES = [
    // barrio oeste (entre plaza e iglesia)
    [-28, 12, 1.4], [-36, -2, 1.5], [-30, -14, 1.2], [-46, 8, 1.5], [-48, -12, 1.3], [-24, 24, 1.1], [-40, 22, 1.4],
    // barrio norte (entre plaza y castillo)
    [16, -16, 0.2], [30, -10, 0.3], [22, -28, 0.1], [38, -24, 0.35], [8, -34, 0.0], [-6, -22, 0.5],
    // barrio sur (hacia campos y molino)
    [-8, 26, 2.8], [6, 30, 3.0], [-20, 34, 2.9], [24, 26, -2.9], [-2, 44, 3.1], [-32, 44, 2.7],
    // este (junto al camino del río)
    [52, 16, -1.2], [66, 10, -1.3], [58, 28, -1.1], [80, 18, -1.4],
    // norte disperso (NUNCA dentro del recinto del castillo: cx±S/2=66±17, cz±S/2=-46±17)
    [-16, -34, 0.4], [-30, -30, 0.9], [0, -48, 0.1], [24, -44, 0.3],
    // sureste
    [40, 40, -2.5], [64, 44, -2.6],
  ];
  HOUSES.forEach(([x, z, ry], i) => house(x, z, ry, 100 + i * 17));

  // ================================================================
  // 2) TABERNA (grande, junto a la plaza)
  // ================================================================
  {
    const x = 15, z = 18, ry = -2.2, w = 9, d = 6.5;
    const y0 = heightAt(x, z);
    box('piedra', w + 0.4, 0.8, d + 0.4, x, y0 + 0.3, z, ry);
    box('yeso', w, 5.6, d, x, y0 + 0.8 + 2.8, z, ry);
    // vigas del entramado
    const cosr = Math.cos(ry), sinr = Math.sin(ry);
    for (let i = -2; i <= 2; i++) {
      const lx = (w / 4) * i;
      box('madera', 0.18, 5.6, 0.18, x + lx * cosr + (d / 2 + 0.03) * Math.sin(ry), y0 + 3.6, z - lx * sinr + (d / 2 + 0.03) * cosr, ry, 1);
    }
    gableRoof('teja', w, d, 3.4, x, y0 + 6.4, z, ry, 0.7);
    box('puerta', 1.5, 2.3, 0.16, x + 2 * cosr + (d / 2 + 0.09) * Math.sin(ry), y0 + 1.9, z - 2 * sinr + (d / 2 + 0.09) * cosr, ry, 1.2);
    for (const s of [-1, 1]) {
      box('ventana', 0.9, 1.1, 0.12, x + s * 2.6 * cosr + (d / 2 + 0.08) * Math.sin(ry), y0 + 2.2, z - s * 2.6 * sinr + (d / 2 + 0.08) * cosr, ry, 1);
      box('ventana', 0.9, 1.1, 0.12, x + s * 2.2 * cosr + (d / 2 + 0.08) * Math.sin(ry), y0 + 4.9, z - s * 2.2 * sinr + (d / 2 + 0.08) * cosr, ry, 1);
    }
    // cartel colgante
    box('madera', 0.12, 0.12, 1.6, x + 3.4 * cosr + (d / 2 + 0.7) * Math.sin(ry), y0 + 3.6, z - 3.4 * sinr + (d / 2 + 0.7) * cosr, ry, 1);
    box('tablones', 0.9, 0.7, 0.08, x + 3.4 * cosr + (d / 2 + 1.3) * Math.sin(ry), y0 + 3.2, z - 3.4 * sinr + (d / 2 + 1.3) * cosr, ry, 1);
    smokeSpots.push({ x: x - 2 * cosr, y: y0 + 9.4, z: z + 2 * sinr });
    box('piedra', 0.9, 2.2, 0.9, x - 2 * cosr, y0 + 8.6, z + 2 * sinr, ry, 1.2);
    addCollider(x, z, w + 0.8, d + 0.8, 9);
  }

  // ================================================================
  // 3) CASTILLO (noreste, sobre terraplén)
  // ================================================================
  {
    const cx = 66, cz = -46, S = 34, WH = 7, T = 1.8;
    const y0 = heightAt(cx, cz);
    const wl = (w, d, x, z) => box('ladrillo', w, WH, d, x, y0 + WH / 2, z);
    // murallas con puerta al oeste
    wl(S, T, cx, cz - S / 2);                    // norte
    wl(S, T, cx, cz + S / 2);                    // sur
    wl(T, S, cx + S / 2, cz);                    // este
    // oeste con hueco de puerta (z de -3 a 3 libre)
    wl(T, S / 2 - 3, cx - S / 2, cz - S / 4 - 1.5);
    wl(T, S / 2 - 3, cx - S / 2, cz + S / 4 + 1.5);
    box('ladrillo', T, 2.2, 6.4, cx - S / 2, y0 + WH - 1.1, cz); // dintel
    // puerta ABIERTA: batientes abiertos hacia dentro (el hueco queda transitable)
    box('puerta', 0.25, 4.4, 2.6, cx - S / 2 + 1.4, y0 + 2.2, cz - 2.6, 0.9, 1.4);
    box('puerta', 0.25, 4.4, 2.6, cx - S / 2 + 1.4, y0 + 2.2, cz + 2.6, -0.9, 1.4);

    // torres en esquinas
    for (const [tx, tz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = cx + tx * S / 2, z = cz + tz * S / 2;
      cyl('ladrillo', 3.4, 3.8, 11, x, y0 + 5.5, z, 12);
      cone('teja', 4.1, 4.2, x, y0 + 13.1, z, 12);
      // almenas
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        box('ladrillo', 0.7, 0.9, 0.7, x + Math.cos(ang) * 3.3, y0 + 11.4, z + Math.sin(ang) * 3.3, ang, 1);
      }
      addCollider(x, z, 7.5, 7.5, 12);
    }
    // torre del homenaje
    box('ladrillo', 10, 15, 10, cx + 4, y0 + 7.5, cz + 3);
    cone('teja', 7.6, 5.5, cx + 4, y0 + 17.7, cz + 3, 4); // pirámide (4 lados)
    for (const s of [-1, 1]) box('ventana', 0.9, 1.6, 0.15, cx + 4 + s * 2, y0 + 11, cz + 3 + 5.05, 0, 1);
    addCollider(cx + 4, cz + 3, 11, 11, 16);
    // murallas como colisiones
    addCollider(cx, cz - S / 2, S, T + 0.6, WH);
    addCollider(cx, cz + S / 2, S, T + 0.6, WH);
    addCollider(cx + S / 2, cz, T + 0.6, S, WH);
    addCollider(cx - S / 2, cz - S / 4 - 1.5, T + 0.6, S / 2 - 3, WH);
    addCollider(cx - S / 2, cz + S / 4 + 1.5, T + 0.6, S / 2 - 3, WH);

    // bandera ondeante (malla aparte, animada)
    cyl('madera', 0.08, 0.08, 5, cx + 4, y0 + 22, cz + 3, 6);
    const flagGeo = new THREE.PlaneGeometry(2.6, 1.5, 12, 6);
    const flagMat = new THREE.MeshStandardMaterial({ color: 0x9e2b25, side: THREE.DoubleSide, roughness: 1 });
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(cx + 4 + 1.3, y0 + 23.6, cz + 3);
    scene.add(flag);
    flags.push({ mesh: flag, base: flagGeo.attributes.position.array.slice(), w: 2.6 });
  }

  // ================================================================
  // 4) IGLESIA (oeste)
  // ================================================================
  {
    const x = -64, z = -8, ry = Math.PI / 2;
    const y0 = heightAt(x, z);
    // nave
    box('ladrillo', 8, 7, 18, x, y0 + 3.5, z, ry);
    gableRoof('teja', 8, 18, 3.6, x, y0 + 7, z, ry, 0.5);
    // ábside semicircular (extremo norte)
    cyl('ladrillo', 4, 4, 7, x, y0 + 3.5, z - 10.5, 12);
    cone('teja', 4.4, 3, x, y0 + 8.5, z - 10.5, 12);
    // campanario
    box('ladrillo', 4.5, 14, 4.5, x, y0 + 7, z + 7);
    box('ventana', 1.0, 1.6, 0.15, x, y0 + 12.2, z + 9.3, 0, 1);
    cone('piedra', 3.4, 5.5, x, y0 + 16.7, z + 7, 4);
    // cruz
    box('metal', 0.12, 1.4, 0.12, x, y0 + 20, z + 7, 0, 0.5);
    box('metal', 0.7, 0.12, 0.12, x, y0 + 20.2, z + 7, 0, 0.5);
    // puerta ogival simple
    box('puerta', 2.0, 3.2, 0.2, x, y0 + 1.6, z + 9.1, 0, 1.5);
    // ventanas nave
    for (let i = -2; i <= 2; i++) {
      box('ventana', 0.15, 1.8, 0.9, x + 4.05, y0 + 3.6, z + i * 3.2, 0, 1);
      box('ventana', 0.15, 1.8, 0.9, x - 4.05, y0 + 3.6, z + i * 3.2, 0, 1);
    }
    addCollider(x, z, 9, 19, 10);
    addCollider(x, z + 7, 5, 5, 15);
    // cementerio: lápidas y cruces
    for (let i = 0; i < 7; i++) {
      const lx = x - 6 - (i % 3) * 2.4, lz = z + 2 + Math.floor(i / 3) * 2.8;
      const ly = heightAt(lx, lz);
      box('piedra', 0.7, 0.15, 1.1, lx, ly + 0.5, lz, 0.3 * i, 0.8);
      box('musgo', 0.6, 0.1, 0.9, lx, ly + 0.62, lz, 0.3 * i, 0.8);
    }
  }

  // ================================================================
  // 5) MOLINO DE VIENTO (sur, colina)
  // ================================================================
  {
    const x = 20, z = 82;
    const y0 = heightAt(x, z);
    cyl('piedra', 2.8, 4.0, 10, x, y0 + 5, z, 12);
    cone('junco', 3.6, 3.5, x, y0 + 11.6, z, 12);
    box('puerta', 1.2, 2.1, 0.2, x, y0 + 1.4, z + 3.85, 0, 1.2);
    box('ventana', 0.8, 0.9, 0.15, x, y0 + 6, z + 3.2, 0, 1);
    addCollider(x, z, 8, 8, 12);

    // aspas rotatorias (eje horizontal hacia el este; giro sobre Z local)
    millBlades = new THREE.Group();
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.2, 8), getMat('madera'));
    hub.rotation.z = Math.PI / 2;
    millBlades.add(hub);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 7.5, 0.18), getMat('madera'));
      spar.position.y = 3.9;
      const sail = new THREE.Mesh(new THREE.BoxGeometry(1.3, 6.2, 0.06), getMat('tablones'));
      sail.position.set(0.75, 4.2, 0);
      arm.add(spar, sail);
      arm.rotation.z = (i / 4) * Math.PI * 2; // distribuidas en el plano XY (frente del molino)
      millBlades.add(arm);
    }
    millBlades.position.set(x - 3.1, y0 + 9.5, z);
    scene.add(millBlades);
  }

  // ================================================================
  // 6) PLAZA: fuente, puestos, pozo
  // ================================================================
  {
    // fuente central
    const fy = 0.96;
    cyl('piedra', 2.7, 2.9, 0.9, 0, fy + 0.45, 0, 14);
    cyl('musgo', 2.5, 2.5, 0.2, 0, fy + 0.85, 0, 14);
    cyl('piedra', 0.45, 0.6, 2.2, 0, fy + 1.1, 0, 8);
    cyl('piedra', 0.9, 0.5, 0.5, 0, fy + 2.3, 0, 8);
    addCollider(0, 0, 5.8, 5.8, 2.5);

    // pozo
    const wx = -9, wz = 16, wy = heightAt(wx, wz);
    cyl('piedra', 1.15, 1.25, 1.0, wx, wy + 0.5, wz, 10);
    cyl('musgo', 1.0, 1.0, 0.15, wx, wy + 0.95, wz, 10);
    box('madera', 0.14, 1.7, 0.14, wx - 1, wy + 1.6, wz);
    box('madera', 0.14, 1.7, 0.14, wx + 1, wy + 1.6, wz);
    gableRoof('paja', 2.6, 1.6, 0.8, wx, wy + 2.4, wz, 0, 0.3);
    addCollider(wx, wz, 2.6, 2.6, 2.5);

    // puestos de mercado alrededor de la plaza
    const stalls = [[12, -8, 0.6, 'toldo'], [-12, -6, -0.6, 'toldo2'], [10, 8, 2.2, 'toldo2'], [-6, -14, 0.2, 'toldo'], [18, 2, 1.4, 'toldo']];
    for (const [sx, sz, ry, tk] of stalls) {
      const y0 = heightAt(sx, sz);
      for (const [px, pz] of [[-1.3, -0.9], [1.3, -0.9], [-1.3, 0.9], [1.3, 0.9]]) {
        const c = Math.cos(ry), s = Math.sin(ry);
        box('madera', 0.12, 2.3, 0.12, sx + px * c + pz * s, y0 + 1.15, sz - px * s + pz * c);
        // colisión del poste individual
        addCollider(sx + px * c + pz * s, sz - px * s + pz * c, 0.6, 0.6, 2.3);
      }
      const canopy = new THREE.BoxGeometry(3.1, 0.1, 2.4);
      push(tk, canopy, M(sx, y0 + 2.45, sz, 0.12, ry, 0));
      box('tablones', 2.6, 0.12, 1.1, sx, y0 + 0.95, sz, ry);
      for (const px of [-1.1, 0, 1.1]) box('tablones', 0.5, 0.5, 0.5, sx + px * Math.cos(ry), y0 + 0.25, sz - px * Math.sin(ry) + 1.1, ry, 0.6);
      addCollider(sx, sz, 3, 2.2, 2.4);
    }

    // barriles y carros dispersos
    const barrels = [[8, 14], [21, 14], [-14, 10], [-3, 20], [24, -4], [-18, -8], [13, -12], [-8, 4], [30, 6], [-26, 2]];
    for (const [bx, bz] of barrels) {
      const y0 = heightAt(bx, bz);
      cyl('barril', 0.42, 0.38, 0.95, bx, y0 + 0.48, bz, 10, rnd() * 3, 1);
      addCollider(bx, bz, 0.9, 0.9, 1.0); // colisión del barril
    }
    // carro junto a la taberna
    {
      const cx2 = 22, cz2 = 24, y0 = heightAt(cx2, cz2), ry = 0.8;
      box('tablones', 2.8, 0.5, 1.5, cx2, y0 + 0.8, cz2, ry);
      box('madera', 2.8, 0.5, 0.08, cx2 + 0.75 * Math.sin(ry) * 0, y0 + 1.2, cz2, ry);
      cyl('madera', 0.55, 0.55, 0.12, cx2 - 1.1 * Math.cos(ry), y0 + 0.55, cz2 + 1.1 * Math.sin(ry), 10);
      addCollider(cx2, cz2, 3, 2, 1.4);
    }
  }

  // ================================================================
  // 7) PUENTE DE PIEDRE sobre el río (x 103..157, z ±4.5)
  // ================================================================
  {
    const N = 14;
    for (let i = 0; i < N; i++) {
      const x = 104 + (i / (N - 1)) * 52;
      const y = bridgeDeckY(x);
      for (const zs of [-1, 1]) {
        const z = zs * (PUENTE_W());
        box('piedra', 52 / N + 0.4, 0.85, 0.5, x, y + 0.45, z, 0, 1.5);
      }
      // pilares hasta el lecho del río
      if (i % 3 === 1) {
        const depth = y - RIVERBED();
        box('musgo', 1.6, depth + 1.5, 8.5, x, y - depth / 2 - 0.75, 0, 0, 2);
      }
    }
    function PUENTE_W() { return 4.4; }
    function RIVERBED() { return -2.3; }
  }

  // ================================================================
  // 8) FAROLES (posiciones para luces dinámicas)
  // ================================================================
  const lampPos = [[8, 22], [-8, 22], [8, -10], [-8, -10], [26, 4], [-26, 0], [0, -26], [0, 30], [46, -2], [96, 1]];
  for (const [lx, lz] of lampPos) {
    const y0 = heightAt(lx, lz);
    cyl('metal', 0.09, 0.13, 3.2, lx, y0 + 1.6, lz, 6);
    box('metal', 0.5, 0.6, 0.5, lx, y0 + 3.4, lz, 0, 0.5);
    box('ventana', 0.36, 0.42, 0.36, lx, y0 + 3.4, lz, 0, 0.5);
    cone('metal', 0.42, 0.35, lx, y0 + 3.85, lz, 4);
    addCollider(lx, lz, 0.55, 0.55, 3.2); // poste del farol con colisión
    lanternSpots.push({ x: lx, y: y0 + 3.4, z: lz });
  }

  // ================================================================
  // FUSIONAR todo y añadir a la escena
  // ================================================================
  let drawCalls = 0;
  for (const [key, entries] of groups) {
    const merged = mergeGeoms(entries);
    const mesh = new THREE.Mesh(merged, getMat(key));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    drawCalls++;
  }

  return {
    colliders,
    smokeSpots,
    lanternSpots,
    windowMat: matCache.get('ventana'),
    update(t, dt) {
      // aspas del molino (giro sobre el eje horizontal Z local)
      if (millBlades) millBlades.rotation.z -= dt * 0.7;
      // banderas ondeando
      for (const f of flags) {
        const posAttr = f.mesh.geometry.attributes.position;
        for (let i = 0; i < posAttr.count; i++) {
          const bx = f.base[i * 3], by = f.base[i * 3 + 1];
          const wave = Math.sin(bx * 2.5 + t * 6) * 0.12 * ((bx + f.w / 2) / f.w);
          posAttr.setZ(i, wave);
          posAttr.setY(i, by + Math.sin(bx * 2 + t * 4) * 0.03);
        }
        posAttr.needsUpdate = true;
        f.mesh.geometry.computeVertexNormals();
      }
    },
  };
}