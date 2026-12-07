// ============================================================
// nature.js — árboles, rocas, hierba, campos de cultivo,
// cercas y NPCs paseantes. Todo instanciado o fusionado.
// ============================================================
import * as THREE from 'three';
import { TEX } from './config.js';
import { mulberry32, mergeGeoms, M, fbm, clamp } from './utils.js';
import { heightAt, RIVER } from './terrain.js';

export function createNature(scene, textures, buildings, terrain) {
  const rnd = mulberry32(2024);
  const { colliders } = buildings;

  // ---- zona prohibida para vegetación ----
  function blocked(x, z) {
    const d = Math.hypot(x, z);
    if (d < 27) return true;                          // plaza
    if (Math.abs(x - RIVER.x(z)) < 30) return true;   // río
    for (const c of colliders) {
      if (x > c.minX - 2.5 && x < c.maxX + 2.5 && z > c.minZ - 2.5 && z < c.maxZ + 2.5) return true;
    }
    return false;
  }

  // ============ ÁRBOLES (3 especies, InstancedMesh) ============
  const barkTex = textures(TEX.madera);
  const trunkMat = new THREE.MeshStandardMaterial({ map: barkTex, color: 0x6a5138, roughness: 1 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x2e4a26, roughness: 1, flatShading: true });
  const oakMat = new THREE.MeshStandardMaterial({ color: 0x4a6b2e, roughness: 1, flatShading: true });
  const willowMat = new THREE.MeshStandardMaterial({ color: 0x6d8a3c, roughness: 1, flatShading: true });

  // geometrías de copa fusionadas (una por especie)
  const pineCrown = mergeGeoms([
    { geom: new THREE.ConeGeometry(2.2, 3.4, 7), matrix: M(0, 3.2, 0) },
    { geom: new THREE.ConeGeometry(1.7, 2.8, 7), matrix: M(0, 5.0, 0) },
    { geom: new THREE.ConeGeometry(1.1, 2.2, 7), matrix: M(0, 6.6, 0) },
  ]);
  const oakCrown = mergeGeoms([
    { geom: new THREE.IcosahedronGeometry(2.4, 1), matrix: M(0, 4.2, 0) },
    { geom: new THREE.IcosahedronGeometry(1.6, 1), matrix: M(1.5, 3.4, 0.8) },
    { geom: new THREE.IcosahedronGeometry(1.4, 1), matrix: M(-1.3, 3.6, -0.9) },
  ]);
  const willowCrown = mergeGeoms([
    { geom: new THREE.IcosahedronGeometry(2.2, 1), matrix: M(0, 3.6, 0, 0, 0, 0, 1, 0.7, 1) },
    { geom: new THREE.IcosahedronGeometry(1.5, 1), matrix: M(1.2, 2.9, 0.6, 0, 0, 0, 1, 0.6, 1) },
  ]);
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 3, 6);
  trunkGeo.translate(0, 1.5, 0);

  // posiciones con Poisson-disk simple
  const treeSpots = [];
  let guard = 0;
  while (treeSpots.length < 170 && guard++ < 6000) {
    const x = (rnd() - 0.5) * 320, z = (rnd() - 0.5) * 320;
    if (blocked(x, z)) continue;
    const h = heightAt(x, z);
    if (h < -0.2 || h > 12) continue;
    // más densidad lejos del pueblo
    const d = Math.hypot(x, z);
    if (d < 60 && rnd() < 0.75) continue;
    let tooClose = false;
    for (const s of treeSpots) {
      if ((s.x - x) ** 2 + (s.z - z) ** 2 < 49) { tooClose = true; break; }
    }
    if (!tooClose) treeSpots.push({ x, z, h, s: 0.75 + rnd() * 0.7, r: rnd() * 6.28 });
  }

  const pines = treeSpots.filter((_, i) => i % 3 === 0);
  const oaks = treeSpots.filter((_, i) => i % 3 === 1);
  const willows = treeSpots.filter((_, i) => i % 3 === 2 && Math.abs(_[0] - RIVER.x(_[1])) < 60);

  function instanceTrees(list, crownGeo, crownMat, trunkScale = 1) {
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, list.length);
    const m = new THREE.Matrix4();
    list.forEach((t, i) => {
      m.compose(
        new THREE.Vector3(t.x, t.h, t.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, t.r, 0)),
        new THREE.Vector3(t.s * trunkScale, t.s, t.s * trunkScale),
      );
      trunks.setMatrixAt(i, m);
      crowns.setMatrixAt(i, m);
      // COLISIÓN del tronco (todos los árboles, no solo los frutales)
      const rr = 0.4 * t.s;
      colliders.push({ minX: t.x - rr, maxX: t.x + rr, minZ: t.z - rr, maxZ: t.z + rr, h: 4 * t.s });
    });
    trunks.castShadow = crowns.castShadow = true;
    crowns.receiveShadow = true;
    scene.add(trunks, crowns);
  }
  instanceTrees(pines, pineCrown, pineMat);
  instanceTrees(oaks, oakCrown, oakMat);
  instanceTrees(willows, willowCrown, willowMat, 1.1);

  // ============ ROCAS (asentadas en el suelo, solo laderas y ribera del río) ============
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x77746c, roughness: 1, flatShading: true });
  for (let variant = 0; variant < 3; variant++) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const pos = g.attributes.position;
    const rr = mulberry32(500 + variant);
    for (let i = 0; i < pos.count; i++) {
      // deformación suave (antes f hasta 1.25 parecía una bola rota sin sentido)
      const f = 0.85 + rr() * 0.3;
      pos.setXYZ(i, pos.getX(i) * f, pos.getY(i) * f * 0.75, pos.getZ(i) * f);
    }
    g.computeVertexNormals();
    const count = 18;
    const im = new THREE.InstancedMesh(g, rockMat, count);
    const m = new THREE.Matrix4();
    let placed = 0, tries = 0;
    while (placed < count && tries++ < 600) {
      const x = (rnd() - 0.5) * 310, z = (rnd() - 0.5) * 310;
      if (blocked(x, z)) continue;
      const h = heightAt(x, z);
      if (h < -1.5) continue;
      // sentido: rocas en laderas (pendiente) o junto al río, NUNCA en el pueblo llano
      const e = 2;
      const slope = Math.max(
        Math.abs(heightAt(x + e, z) - heightAt(x - e, z)),
        Math.abs(heightAt(x, z + e) - heightAt(x, z - e)),
      ) / (2 * e);
      const nearRiver = Math.abs(x - RIVER.x(z)) < 34;
      if (slope < 0.08 && !nearRiver) continue;
      const s = 0.6 + rnd() * 1.4;
      // ASENTADA: el centro queda 25% por debajo del suelo → apoyada, no flotando
      m.compose(
        new THREE.Vector3(x, h - s * 0.25, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.3, rnd() * 6.28, (rnd() - 0.5) * 0.3)),
        new THREE.Vector3(s, s * 0.75, s),
      );
      im.setMatrixAt(placed++, m);
    }
    im.castShadow = true;
    scene.add(im);
  }

  // ============ ÁRBOLES FRUTALES (manzanos cerca de casas/campos) ============
  {
    const appleMat = new THREE.MeshStandardMaterial({ color: 0xb3352c, roughness: 0.6 });
    const appleGeo = new THREE.IcosahedronGeometry(0.14, 1);
    const appleSpots = [];
    const trees = [];
    let g2 = 0;
    while (trees.length < 12 && g2++ < 3000) {
      const x = (rnd() - 0.5) * 220, z = (rnd() - 0.5) * 220;
      const d = Math.hypot(x, z);
      if (d < 30 || Math.abs(x - RIVER.x(z)) < 30) continue;
      const h = heightAt(x, z);
      if (h < 0 || h > 9) continue;
      let ok = true;
      for (const c of colliders) {
        if (x > c.minX - 3 && x < c.maxX + 3 && z > c.minZ - 3 && z < c.maxZ + 3) { ok = false; break; }
      }
      if (!ok) continue;
      for (const t2 of trees) if ((t2.x - x) ** 2 + (t2.z - z) ** 2 < 220) { ok = false; break; }
      if (!ok) continue;
      // evitar solapar con los árboles ya instanciados (colisiones ya añadidas)
      for (const c of colliders) {
        if (c.h >= 3 && Math.abs((c.minX + c.maxX) / 2 - x) < 4 && Math.abs((c.minZ + c.maxZ) / 2 - z) < 4) { ok = false; break; }
      }
      if (!ok) continue;
      trees.push({ x, z, h, s: 0.85 + rnd() * 0.4, r: rnd() * 6.28 });
    }
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x3f6b2a, roughness: 1, flatShading: true });
    const canopyGeo = mergeGeoms([
      { geom: new THREE.IcosahedronGeometry(1.9, 1), matrix: M(0, 3.4, 0) },
      { geom: new THREE.IcosahedronGeometry(1.3, 1), matrix: M(1.2, 2.8, 0.6) },
      { geom: new THREE.IcosahedronGeometry(1.2, 1), matrix: M(-1.1, 3.0, -0.7) },
    ]);
    const trunkGeoF = new THREE.CylinderGeometry(0.25, 0.42, 2.6, 6);
    trunkGeoF.translate(0, 1.3, 0);
    const trunks = new THREE.InstancedMesh(trunkGeoF, trunkMat, trees.length);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, trees.length);
    const apples = new THREE.InstancedMesh(appleGeo, appleMat, trees.length * 7);
    const m = new THREE.Matrix4();
    let ai = 0;
    trees.forEach((t, i) => {
      m.compose(new THREE.Vector3(t.x, t.h, t.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, t.r, 0)), new THREE.Vector3(t.s, t.s, t.s));
      trunks.setMatrixAt(i, m);
      canopies.setMatrixAt(i, m);
      for (let k = 0; k < 7; k++) {
        const ang = rnd() * 6.28, rad = 1.2 + rnd() * 0.9, yy = 2.6 + rnd() * 1.6;
        const ax2 = t.x + Math.cos(ang) * rad * t.s, az2 = t.z + Math.sin(ang) * rad * t.s;
        m.makeTranslation(ax2, t.h + yy * t.s, az2);
        apples.setMatrixAt(ai++, m);
      }
      colliders.push({ minX: t.x - 0.5, maxX: t.x + 0.5, minZ: t.z - 0.5, maxZ: t.z + 0.5, h: 3 });
    });
    trunks.castShadow = canopies.castShadow = true;
    apples.castShadow = true;
    scene.add(trunks, canopies, apples);
  }

  // ============ BOSQUE CERRADO EN EL BORDE (frontera infranqueable) ============
  {
    const edgeSpots = [];
    let g3 = 0;
    while (edgeSpots.length < 150 && g3++ < 9000) {
      const ang = rnd() * 6.28;
      const rad = 148 + rnd() * 16;
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      if (Math.abs(x - RIVER.x(z)) < 26) continue; // dejar paso al río
      const h = heightAt(x, z);
      if (h < -1 || h > 18) continue;
      let ok = true;
      for (const s of edgeSpots) if ((s.x - x) ** 2 + (s.z - z) ** 2 < 30) { ok = false; break; }
      if (ok) edgeSpots.push({ x, z, h, s: 1.0 + rnd() * 0.9, r: rnd() * 6.28 });
    }
    const edgePine = mergeGeoms([
      { geom: new THREE.ConeGeometry(2.6, 4.2, 7), matrix: M(0, 3.6, 0) },
      { geom: new THREE.ConeGeometry(2.0, 3.4, 7), matrix: M(0, 6.0, 0) },
      { geom: new THREE.ConeGeometry(1.3, 2.6, 7), matrix: M(0, 8.0, 0) },
    ]);
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, edgeSpots.length);
    const crowns = new THREE.InstancedMesh(edgePine, pineMat, edgeSpots.length);
    const m = new THREE.Matrix4();
    edgeSpots.forEach((t, i) => {
      m.compose(new THREE.Vector3(t.x, t.h, t.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, t.r, 0)), new THREE.Vector3(t.s * 1.1, t.s * 1.3, t.s * 1.1));
      trunks.setMatrixAt(i, m);
      crowns.setMatrixAt(i, m);
      // COLISIÓN del tronco del bosque (frontera infranqueable también físicamente)
      const rr = 0.5 * t.s;
      colliders.push({ minX: t.x - rr, maxX: t.x + rr, minZ: t.z - rr, maxZ: t.z + rr, h: 5 * t.s });
    });
    trunks.castShadow = crowns.castShadow = true;
    scene.add(trunks, crowns);
  }

  // ============ HIERBA ALTA (instanced, sin alfa) ============
  {
    const blade = new THREE.ConeGeometry(0.06, 0.55, 3);
    blade.translate(0, 0.27, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x6f8f3f, roughness: 1 });
    const count = 900;
    const im = new THREE.InstancedMesh(blade, mat, count);
    const m = new THREE.Matrix4();
    let placed = 0, tries = 0;
    while (placed < count && tries++ < 4000) {
      const x = (rnd() - 0.5) * 300, z = (rnd() - 0.5) * 300;
      if (Math.hypot(x, z) < 24) continue;
      if (Math.abs(x - RIVER.x(z)) < 28) continue;
      const h = heightAt(x, z);
      if (h < 0 || h > 10) continue;
      if (fbm(x * 0.05, z * 0.05, 2) < 0.45) continue; // parches
      m.compose(
        new THREE.Vector3(x, h, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd() * 6.28, (rnd() - 0.5) * 0.4)),
        new THREE.Vector3(1, 0.7 + rnd() * 0.8, 1),
      );
      im.setMatrixAt(placed++, m);
    }
    im.count = placed;
    scene.add(im);
  }

  // ============ CAMPOS DE CULTIVO (suroeste) ============
  {
    const dirtTex = textures(TEX.camino);
    dirtTex.repeat.set(6, 6);
    const soilMat = new THREE.MeshStandardMaterial({ map: dirtTex, color: 0x8a6f4d, roughness: 1 });
    const cropMat = new THREE.MeshStandardMaterial({ color: 0xc9b23c, roughness: 1 });
    const cropGeo = new THREE.ConeGeometry(0.09, 0.5, 3);
    cropGeo.translate(0, 0.25, 0);
    const cropMeshes = [];
    for (let p = 0; p < 3; p++) {
      const px = -34 + p * 22, pz = 64, W = 18, D = 13;
      // parcela con surcos (desplazamiento senoidal en y)
      const g = new THREE.PlaneGeometry(W, D, 24, 16);
      g.rotateX(-Math.PI / 2);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        pos.setY(i, Math.sin(z * 3.2) * 0.09 + 0.05);
        pos.setX(i, x); pos.setZ(i, z + pz * 0); // keep
      }
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, soilMat);
      const cy = heightAt(px + W / 2, pz);
      mesh.position.set(px + W / 2, cy + 0.12, pz);
      mesh.receiveShadow = true;
      scene.add(mesh);
      // cultivos en hileras
      for (let rz = -D / 2 + 1; rz < D / 2 - 1; rz += 1.6) {
        for (let rx = -W / 2 + 1; rx < W / 2 - 1; rx += 1.2) {
          const wx = px + W / 2 + rx, wz = pz + rz;
          cropMeshes.push(M(wx, heightAt(wx, wz) + 0.18, wz, 0, rnd() * 3, 0, 1, 0.8 + rnd() * 0.5, 1));
        }
      }
    }
    // uncir cultivos en un InstancedMesh
    const im = new THREE.InstancedMesh(cropGeo, cropMat, cropMeshes.length);
    cropMeshes.forEach((m, i) => im.setMatrixAt(i, m));
    scene.add(im);

    // vallas de los campos (postes + travesaños fundidos)
    const fenceEntries = [];
    const fenceMat = new THREE.MeshStandardMaterial({ map: textures(TEX.tablones), roughness: 1 });
    for (let p = 0; p < 3; p++) {
      const px = -34 + p * 22, pz = 64, W = 18, D = 13;
      const posts = [];
      for (let rx = -W / 2; rx <= W / 2; rx += 3) posts.push([px + W / 2 + rx, pz - D / 2]);
      for (let rx = -W / 2; rx <= W / 2; rx += 3) posts.push([px + W / 2 + rx, pz + D / 2]);
      for (const [fx, fz] of posts) {
        const g = new THREE.BoxGeometry(0.14, 1.1, 0.14);
        fenceEntries.push({ geom: g, matrix: M(fx, heightAt(fx, fz) + 0.5, fz) });
      }
      // travesaños
      for (const zz of [-D / 2, D / 2]) {
        const g = new THREE.BoxGeometry(W, 0.1, 0.08);
        const mx = px + W / 2, mz = pz + zz;
        const y = heightAt(mx, mz);
        fenceEntries.push({ geom: g, matrix: M(mx, y + 0.85, mz) });
      }
    }
    const fence = new THREE.Mesh(mergeGeoms(fenceEntries), fenceMat);
    fence.castShadow = true;
    scene.add(fence);
  }

  // ============ NPCs v3: aldeanos + granjeros, orientación frontal, caminos ============
  const npcs = [];
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9b08c, roughness: 0.9 });
  const torsoGeo = new THREE.CapsuleGeometry(0.24, 0.55, 3, 8);
  const headGeo = new THREE.SphereGeometry(0.19, 10, 8);
  const limbGeo = new THREE.CapsuleGeometry(0.065, 0.42, 2, 6);
  const legGeo = new THREE.CapsuleGeometry(0.075, 0.48, 2, 6);
  const hatGeo = new THREE.ConeGeometry(0.24, 0.3, 8);
  const brimGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.03, 10);
  const palette = [0x7a4a2b, 0x3f5a78, 0x6b3a3a, 0x4a6b4a, 0x77683f, 0x5a4a6b, 0x8a5a2a, 0x445566, 0x6b5a3a, 0x3a5a5a];

  function makeHumanoid(i, farmer) {
    const s = 0.9 + rnd() * 0.2;
    const cloth = new THREE.MeshStandardMaterial({
      color: farmer ? [0x8a6f3a, 0x6b5a2e, 0x77683f][i % 3] : palette[i % palette.length], roughness: 1,
    });
    const grp = new THREE.Group();
    const torso = new THREE.Mesh(torsoGeo, cloth);
    torso.position.y = 1.02; torso.castShadow = true;
    // CUELLO: cilindro de piel entre torso y cabeza (antes la cabeza flotaba)
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.14, 7), skinMat);
    neck.position.y = 1.42;
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 1.58; head.castShadow = true;
    const armL = new THREE.Group(), armR = new THREE.Group();
    const am = new THREE.Mesh(limbGeo, cloth);
    am.position.y = -0.24;
    armL.add(am); armR.add(am.clone());
    // brazos más separados del torso (antes se solapaban y se veía una masa rarísima)
    armL.position.set(-0.33, 1.28, 0); armR.position.set(0.33, 1.28, 0);
    const legL = new THREE.Group(), legR = new THREE.Group();
    const lm = new THREE.Mesh(legGeo, cloth);
    lm.position.y = -0.28;
    legL.add(lm); legR.add(lm.clone());
    legL.position.set(-0.12, 0.72, 0); legR.position.set(0.12, 0.72, 0);
    grp.add(torso, neck, head, armL, armR, legL, legR);
    if (farmer || rnd() < 0.4) { // granjeros siempre sombrero de paja
      const hat = new THREE.Group();
      const hm = new THREE.MeshStandardMaterial({ color: farmer ? 0xc9b25a : 0x4a3520, roughness: 1 });
      const cone = new THREE.Mesh(hatGeo, hm); cone.position.y = 0.12;
      hat.add(cone, new THREE.Mesh(brimGeo, hm));
      hat.position.y = 1.68;
      grp.add(hat);
    } else if (rnd() < 0.3) {
      const cape = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.7),
        new THREE.MeshStandardMaterial({ color: palette[(i + 3) % palette.length], roughness: 1, side: THREE.DoubleSide }));
      cape.position.set(0, 1.05, -0.22);
      grp.add(cape);
    }
    if (farmer) { // azada en la mano derecha
      const tool = new THREE.Group();
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 5),
        new THREE.MeshStandardMaterial({ color: 0x6a5138, roughness: 1 }));
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.04),
        new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 0.6, metalness: 0.5 }));
      blade.position.y = -0.6;
      tool.add(stick, blade);
      tool.position.set(0.32, 0.9, 0.1);
      grp.add(tool);
    }
    grp.scale.setScalar(s);
    scene.add(grp);
    return { grp, armL, armR, legL, legR };
  }

  // helpers de recorrido
  function circlePath(cx, cz, r, speed, phase) {
    return { kind: 'circle', cx, cz, r, speed, phase, px: 0, pz: 0 };
  }
  function roadPath(samples, startFrac, speed) {
    return { kind: 'road', samples, startFrac, speed, dist: startFrac * samples.length * 2, px: 0, pz: 0 };
  }

  const rs = (terrain && terrain.roadSamples) || [];
  // 6 aldeanos paseando por la plaza
  for (let i = 0; i < 6; i++) {
    const h = makeHumanoid(i, false);
    npcs.push({ ...h, path: circlePath((rnd() - 0.5) * 24, 4 + (rnd() - 0.5) * 24, 5 + rnd() * 12, (0.2 + rnd() * 0.25) * (rnd() < 0.5 ? 1 : -1), rnd() * 6.28) });
  }
  // 6 caminando por los caminos reales (velocidad humanamente realista: 0.8–1.3 m/s)
  for (let i = 0; i < 6 && rs.length > 10; i++) {
    const h = makeHumanoid(i + 2, false);
    npcs.push({ ...h, path: roadPath(rs, rnd(), (0.8 + rnd() * 0.5) * (rnd() < 0.5 ? 1 : -1)) });
  }
  // 4 granjeros en los campos de cultivo (suroeste)
  for (let i = 0; i < 4; i++) {
    const h = makeHumanoid(i, true);
    npcs.push({ ...h, path: circlePath(-24 + (rnd() - 0.5) * 16, 54 + (rnd() - 0.5) * 14, 3 + rnd() * 5, 0.15 + rnd() * 0.15, rnd() * 6.28) });
  }

  // ============ ANIMALES: ciervos y conejos (deambulan lejos del pueblo) ============
  const animals = [];
  {
    const deerBodyMat = new THREE.MeshStandardMaterial({ color: 0x8a5f3c, roughness: 1 });
    const deerLegMat = new THREE.MeshStandardMaterial({ color: 0x6a4528, roughness: 1 });
    const rabbitMat = new THREE.MeshStandardMaterial({ color: 0xb0a08c, roughness: 1 });
    const bodyGeo = new THREE.CapsuleGeometry(0.28, 0.65, 3, 6);
    const legGeoA = new THREE.CylinderGeometry(0.05, 0.04, 0.55, 5);
    const headGeoA = new THREE.SphereGeometry(0.14, 7, 6);
    const earGeo = new THREE.ConeGeometry(0.05, 0.22, 5);
    for (let i = 0; i < 16; i++) {
      const isDeer = i < 7;
      const grp = new THREE.Group();
      if (isDeer) {
        const body = new THREE.Mesh(bodyGeo, deerBodyMat);
        body.rotation.z = Math.PI / 2; body.position.y = 0.85; body.castShadow = true;
        const head = new THREE.Mesh(headGeoA, deerBodyMat);
        head.position.set(0, 1.25, 0.5); head.scale.set(1, 1.3, 1);
        grp.add(body, head);
        for (const s of [-1, 1]) {
          const ear = new THREE.Mesh(earGeo, deerLegMat);
          ear.position.set(s * 0.08, 1.45, 0.45);
          grp.add(ear);
        }
        for (const [lx, lz] of [[-0.18, 0.3], [0.18, 0.3], [-0.18, -0.3], [0.18, -0.3]]) {
          const leg = new THREE.Mesh(legGeoA, deerLegMat);
          leg.position.set(lx, 0.3, lz);
          grp.add(leg);
        }
      } else {
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 7, 6), rabbitMat);
        body.scale.set(1, 0.85, 1.3); body.position.y = 0.2;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), rabbitMat);
        head.position.set(0, 0.32, 0.16);
        grp.add(body, head);
        for (const s of [-1, 1]) {
          const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.14, 2, 4), rabbitMat);
          ear.position.set(s * 0.05, 0.46, 0.12);
          grp.add(ear);
        }
      }
      // posición inicial lejos del pueblo
      let ax = 0, az = 0, tries = 0;
      do {
        ax = (rnd() - 0.5) * 280; az = (rnd() - 0.5) * 280;
      } while ((Math.hypot(ax, az) < 55 || Math.abs(ax - RIVER.x(az)) < 30) && tries++ < 50);
      grp.position.set(ax, heightAt(ax, az), az);
      grp.rotation.y = rnd() * 6.28;
      scene.add(grp);
      animals.push({ grp, isDeer, x: ax, z: az, dir: rnd() * 6.28, targetDir: rnd() * 6.28, speed: isDeer ? 1.2 : 1.8, timer: 0, px: ax, pz: az, phase: rnd() * 6.28 });
    }
  }

  return {
    npcs, animals,
    update(t, dt = 1 / 60) {
      // --- humanos ---
      for (const n of npcs) {
        const p = n.path;
        let x, z, dx, dz;
        if (p.kind === 'circle') {
          const a = p.phase + t * p.speed;
          x = p.cx + Math.cos(a) * p.r;
          z = p.cz + Math.sin(a) * p.r;
          dx = -Math.sin(a) * Math.sign(p.speed);
          dz = Math.cos(a) * Math.sign(p.speed);
        } else {
          // recorrido por muestras de camino con INTERPOLACIÓN lineal continua
          // (el versión anterior saltaba de muestra en muestra → teletransportes)
          const S = p.samples;
          const N = S.length;
          p.dist += p.speed * dt;
          const span = (N - 1) * 2;
          let u = ((p.dist % span) + span) % span;
          const dir = u < N - 1 ? 1 : -1;
          const f = u < N - 1 ? u : span - u;
          const i0 = Math.min(Math.floor(f), N - 2);
          const fr = f - i0;
          const a0 = S[i0], a1 = S[i0 + 1];
          x = a0.x + (a1.x - a0.x) * fr;
          z = a0.z + (a1.z - a0.z) * fr;
          dx = (a1.x - a0.x) * dir;
          dz = (a1.z - a0.z) * dir;
        }
        // primer frame: inicializar px,pz con la posición real (antes 0,0 → giro errático)
        if (p.px === 0 && p.pz === 0) { p.px = x; p.pz = z; }
        const y = heightAt(x, z);
        // bob REDUCIDO (antes abs(sin(t*6))*0.04 con fases distintas parecía un salto)
        n.grp.position.set(x, y + Math.abs(Math.sin(t * 4 + (p.phase || 0))) * 0.02, z);
        // ORIENTACIÓN FRONTAL: el target se recalcula por frame (en un camino casi recto
        // el dir del último tramo domina); suavizado rápido pero SIN acoplarse a saltos
        if (Math.hypot(dx, dz) > 1e-4) {
          const target = Math.atan2(dx, dz);
          let diff = target - n.grp.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          // solo girar despacio: evita el "tikitaka" de giros cuando dir cambia de signo
          n.grp.rotation.y += clamp(diff, -dt * 2.5, dt * 2.5);
        }
        p.px = x; p.pz = z;
        const sw = Math.sin(t * 4 + (p.phase || 0)) * 0.4;
        n.armL.rotation.x = sw;
        n.armR.rotation.x = -sw;
        n.legL.rotation.x = -sw * 0.7;
        n.legR.rotation.x = sw * 0.7;
      }
      // --- animales v2: deambulan, huyen del jugador, rebotan en los límites ---
      for (const a of animals) {
        a.timer -= dt;
        if (a.timer <= 0) { a.targetDir = a.dir + (rnd() - 0.5) * 2.4; a.timer = 1.5 + rnd() * 3; }
        let sp = a.speed * 0.4;
        const dxp = a.x - (a.playerX ?? 1e9), dzp = a.z - (a.playerZ ?? 1e9);
        const dp = Math.hypot(dxp, dzp);
        if (dp < 9 && dp < 1e8) {
          // huir del jugador: dirección directa + velocidad alta
          a.targetDir = Math.atan2(dxp, dzp);
          sp = a.speed * 2.2;
          a.timer = Math.max(a.timer, 0.8);
        }
        // suavizar giro (lerp angular) → sin giros bruscos ni "baile"
        let diff = a.targetDir - a.dir;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        a.dir += diff * Math.min(1, dt * 3);
        a.x += Math.cos(a.dir) * sp * dt;
        a.z += Math.sin(a.dir) * sp * dt;
        // no entrar al pueblo ni al río: rebote suave
        const rr = Math.hypot(a.x, a.z);
        if (rr < 45 || Math.abs(a.x - RIVER.x(a.z)) < 28) {
          a.targetDir = a.dir + Math.PI; a.dir += Math.PI * 0.5; a.timer = 1.2;
        }
        // rebote en el borde del mundo (antes clamp → se quedaban pegados a la pared)
        const R = 140;
        if (rr > R) {
          a.targetDir = Math.atan2(-a.z, -a.x) + (rnd() - 0.5);
          a.x = Math.cos(Math.atan2(a.z, a.x)) * R;
          a.z = Math.sin(Math.atan2(a.z, a.x)) * R;
        }
        const gy = heightAt(a.x, a.z);
        // rebobinito suave al caminar (los conejos más movidos)
        const bob = Math.abs(Math.sin(t * (a.isDeer ? 5 : 9))) * (a.isDeer ? 0.03 : 0.06) * Math.min(1, sp);
        a.grp.position.set(a.x, gy + bob, a.z);
        // orientación coherente: el modelo mira +z local → atan2(cos(dir), sin(dir)) NO
        a.grp.rotation.y = Math.atan2(Math.cos(a.dir), Math.sin(a.dir));
      }
    },
    setPlayerPos(x, z) { for (const a of animals) { a.playerX = x; a.playerZ = z; } },
  };
}