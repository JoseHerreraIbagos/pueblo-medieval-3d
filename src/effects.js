// ============================================================
// effects.js — cielo, sol/luna, ciclo día/noche, niebla,
// humo de chimeneas, luciérnagas, polvo atmosférico,
// ventanas emisivas y faroles que siguen al jugador.
//
// API esperada por main.js / audio.js / hud.js:
//   const fx = createEffects(scene, renderer, camera, buildings)
//   fx.update(dt, t, camPos)   // bucle por frame
//   fx.isNight()               // booleano (tecla N, audio)
//   fx.setNight(bool)          // salto forzado día <-> noche
//   fx.toggleQuality()         // tecla K; devuelve calidad alta?
//   fx.timeOfDay               // 0..1 (0.5 = mediodía) -> reloj HUD
// ============================================================
import * as THREE from 'three';
import { CONFIG, COLOR } from './config.js';
import { clamp, lerp, smoothstep, softSprite, mulberry32 } from './utils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const TAU = Math.PI * 2;

export function createEffects(scene, renderer, camera, buildings) {
  const rnd = mulberry32(20240607);

  // ---------------- ciclo temporal ----------------
  let tod = CONFIG.tiempo.inicio;        // 0..1; 0=medianoche, 0.5=mediodía
  let quality = !!CONFIG.calidad.sombras; // true = calidad alta

  const elevOf = (v) => Math.sin((v - 0.25) * TAU); // elevación solar -1..1

  // ---------------- luces ----------------
  const sun = new THREE.DirectionalLight(COLOR.solDia, 2.2);
  sun.castShadow = quality;
  sun.shadow.mapSize.setScalar(CONFIG.calidad.tamanoSombra);  // 2048px (config.js)
  const sc = sun.shadow.camera;
  // frustum más ajustado al área poblada → sombras más definidas con el mismo mapa
  sc.left = sc.bottom = -70; sc.right = sc.top = 70;
  sc.near = 20; sc.far = 300;
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 2.5; // suavizado PCFSoft
  scene.add(sun, sun.target);

  const moon = new THREE.DirectionalLight(0xa8c0ee, 0.0); // luna azulada más intensa
  scene.add(moon, moon.target);

  const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x39452e, 0.7);
  scene.add(hemi);

  // ---------------- niebla ----------------
  scene.fog = new THREE.FogExp2(COLOR.nieblaDia, 0.004);
  const fogDay = new THREE.Color(COLOR.nieblaDia);
  const fogNight = new THREE.Color(COLOR.nieblaNoche);

  // ---------------- domo de cielo (gradiente + estrellas) ----------------
  const skyUniforms = {
    topC:   { value: new THREE.Color(COLOR.cieloDiaArriba) },
    botC:   { value: new THREE.Color(COLOR.cieloDiaAbajo) },
    sunDir: { value: new THREE.Vector3(0, 1, 0) },
    sunC:   { value: new THREE.Color(COLOR.solDia) },
    nightF: { value: 0 },
    duskF:  { value: 0 },
    uTime:  { value: 0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 topC, botC, sunC, sunDir;
      uniform float nightF, duskF, uTime;
      varying vec3 vDir;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(botC, topC, pow(h, 0.75));
        // resplandor alrededor del sol (más fuerte al amanecer/atardecer)
        float s = max(dot(d, normalize(sunDir)), 0.0);
        col += sunC * pow(s, 6.0) * (0.22 + duskF * 1.1);
        // estrellas por hash, solo de noche y sobre el horizonte
        if (nightF > 0.02 && d.y > 0.0) {
          vec3 p = floor(d * 230.0);
          float r = hash(p);
          float tw = 0.6 + 0.4 * sin(uTime * (2.0 + r * 6.0) + r * 40.0);
          col += vec3(0.9, 0.95, 1.0) * step(0.9965, r) * tw * nightF
               * smoothstep(0.02, 0.3, d.y);
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(650, 24, 12), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  // ---------------- discos solar / luna ----------------
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(16, 24),
    new THREE.MeshBasicMaterial({ color: 0xfff3cf, fog: false, transparent: true }));
  const moonDisc = new THREE.Mesh(
    new THREE.CircleGeometry(10, 24),
    new THREE.MeshBasicMaterial({ color: 0xd9e4ff, fog: false, transparent: true }));
  sunDisc.frustumCulled = moonDisc.frustumCulled = false;
  scene.add(sunDisc, moonDisc);

  // ---------------- paletas para interpolar ----------------
  const cTopDay = new THREE.Color(COLOR.cieloDiaArriba);
  const cBotDay = new THREE.Color(COLOR.cieloDiaAbajo);
  const cTopNight = new THREE.Color(COLOR.cieloNocheArriba);
  const cBotNight = new THREE.Color(COLOR.cieloNocheAbajo);
  const cTopDusk = new THREE.Color(COLOR.cieloAtardecerArriba);
  const cBotDusk = new THREE.Color(COLOR.cieloAtardecerAbajo);
  const cSolDia = new THREE.Color(COLOR.solDia);
  const cSolNoche = new THREE.Color(COLOR.solNoche);
  const tmpA = new THREE.Color(), tmpB = new THREE.Color();
  const sunDir = new THREE.Vector3();

  // ---------------- humo de chimeneas ----------------
  const smokeSpots = (buildings && buildings.smokeSpots) || [];
  const PPM = 12; // partículas por chimenea (subido 8→12 para humo más denso)
  const smokeCount = smokeSpots.length * PPM;
  const smokePos = new Float32Array(Math.max(smokeCount, 1) * 3);
  const smokeAge = new Float32Array(Math.max(smokeCount, 1));
  for (let i = 0; i < smokeCount; i++) smokeAge[i] = rnd() * 6;
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  const smokeTex = softSprite('rgba(200,200,205,0.9)', 'rgba(200,200,205,0)');
  const smokeMat = new THREE.PointsMaterial({
    map: smokeTex, size: 3.4, transparent: true, opacity: 0.34,
    depthWrite: false, sizeAttenuation: true,
  });
  const smokePts = new THREE.Points(smokeGeo, smokeMat);
  smokePts.frustumCulled = false;
  scene.add(smokePts);

  // ============ F6: BRASAS ascendentes desde las chimeneas ============
  const EMB_PPM = 4; // brasas por chimenea
  const embCount = smokeSpots.length * EMB_PPM;
  const embPos = new Float32Array(Math.max(embCount, 1) * 3);
  const embAge = new Float32Array(Math.max(embCount, 1));
  const embLife = new Float32Array(Math.max(embCount, 1));
  for (let i = 0; i < embCount; i++) {
    embLife[i] = 1.6 + rnd() * 1.8;
    embAge[i] = rnd() * embLife[i];
  }
  const embGeo = new THREE.BufferGeometry();
  embGeo.setAttribute('position', new THREE.BufferAttribute(embPos, 3));
  const embTex = softSprite('rgba(255,170,60,1)', 'rgba(255,90,20,0)');
  const embMat = new THREE.PointsMaterial({
    map: embTex, size: 0.55, transparent: true, opacity: 0.9,
    depthWrite: false, sizeAttenuation: true, blending: THREE.AdditiveBlending,
    color: 0xffb050,
  });
  const embPts = new THREE.Points(embGeo, embMat);
  embPts.frustumCulled = false;
  embPts.visible = false; // solo de noche (se activa en update)
  scene.add(embPts);

  // ---------------- luciérnagas (noche) ----------------
  const FIRE_N = 70;
  const fireBase = [];
  const firePos = new Float32Array(FIRE_N * 3);
  for (let i = 0; i < FIRE_N; i++) {
    const a = rnd() * TAU, r = 15 + rnd() * 80;
    fireBase.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: 0.8 + rnd() * 2.2, p: rnd() * TAU });
  }
  const fireGeo = new THREE.BufferGeometry();
  fireGeo.setAttribute('position', new THREE.BufferAttribute(firePos, 3));
  const fireMat = new THREE.PointsMaterial({
    map: softSprite('rgba(220,255,140,1)', 'rgba(220,255,140,0)'),
    color: 0xd8ff7a, size: 0.4, transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const firePts = new THREE.Points(fireGeo, fireMat);
  firePts.frustumCulled = false;
  scene.add(firePts);

  // ---------------- polvo atmosférico (día, sigue a la cámara) ----------------
  const DUST_N = 130;
  const dustPos = new Float32Array(DUST_N * 3);
  const dustVel = new Float32Array(DUST_N * 3);
  for (let i = 0; i < DUST_N; i++) {
    dustVel[i * 3] = (rnd() - 0.5) * 0.25;
    dustVel[i * 3 + 1] = 0.05 + rnd() * 0.12;
    dustVel[i * 3 + 2] = (rnd() - 0.5) * 0.25;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    map: softSprite('rgba(255,244,220,1)', 'rgba(255,244,220,0)'),
    color: 0xfff2dc, size: 0.14, transparent: true, opacity: 0,
    depthWrite: false, sizeAttenuation: true,
  });
  const dustPts = new THREE.Points(dustGeo, dustMat);
  dustPts.frustumCulled = false;
  scene.add(dustPts);

  // ---------------- ventanas emisivas ----------------
  const windowMat = buildings && buildings.windowMat;

  // ---------------- faroles: sprites de glow + pool de luces ----------------
  const lanternSpots = (buildings && buildings.lanternSpots) || [];
  const glowTex = softSprite('rgba(255,190,90,1)', 'rgba(255,150,40,0)');
  const glows = lanternSpots.map((s) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffb45a, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    sp.position.set(s.x, s.y, s.z);
    sp.scale.setScalar(2.3); // halo más grande y visible
    scene.add(sp);
    return sp;
  });
  const LIGHT_POOL = 6;
  const lanternLights = [];
  for (let i = 0; i < LIGHT_POOL; i++) {
    const L = new THREE.PointLight(0xffa640, 0, 30, 1.9); // F1: alcance real (candela física r155+)
    scene.add(L);
    lanternLights.push(L);
  }

  // ============ F4: "REBOTES" simulados ============
  // Luces de relleno sin sombras que acompañan a los faroles activos, imitando
  // la luz cálida que rebota del suelo/paredes (GI fake barato).
  const bounceLights = [];
  for (let i = 0; i < LIGHT_POOL; i++) {
    const B = new THREE.PointLight(0xff9a3c, 0, 13, 2); // cálida, corto alcance, sin sombra
    scene.add(B);
    bounceLights.push(B);
  }

  // ---------------- helpers de calidad ----------------
  // ============ F3: REFLEJOS (envMap PMREM + charco especular) ============
  // envMap sutil para que los materiales con metalness bajo capten el entorno
  // (se regenera al cambiar de día/noche para reflejar el cielo correcto)
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envNight = null;
  function regenEnv(night) {
    const s = new THREE.Scene();
    s.background = night ? new THREE.Color(0x0a1024) : new THREE.Color(0x87b5e0);
    const g = new THREE.SphereGeometry(50, 16, 8);
    s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      color: night ? 0x101a33 : 0xa8c8e8, side: THREE.BackSide,
    })));
    if (night) {
      // punto brillante que simula la luna para el reflejo especular
      const m = new THREE.Mesh(new THREE.SphereGeometry(3, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xcfe0ff }));
      m.position.set(-20, 30, -10);
      s.add(m);
    }
    const rt = pmrem.fromScene(s, 0.04);
    if (envNight) envNight.dispose();
    envNight = rt.texture;
    scene.environment = envNight;
    scene.environmentIntensity = night ? 0.5 : 0.35;
  }
  let envIsNight = false;
  regenEnv(false);

  // charco central de la plaza con reflejo especular (F3)
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x18303f, metalness: 1.0, roughness: 0.08,
    emissive: 0x0a1622, emissiveIntensity: 0.25,
    envMapIntensity: 2.2, transparent: true, opacity: 0.92,
  });
  const puddle = new THREE.Mesh(new THREE.CircleGeometry(3.2, 28), puddleMat);
  puddle.rotation.x = -Math.PI / 2;
  puddle.position.set(0, 0.02, 0); // plaza ~origen; se ajusta si el relieve varía
  puddle.receiveShadow = true;
  scene.add(puddle);

  // ============ F2: BLOOM (EffectComposer + UnrealBloomPass) ============
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.55,  // strength: fuerza del halo
    0.4,   // radio: extensión del halo
    0.85   // threshold: solo brillan los muy luminosos (faroles, ventanas, luna)
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  function applyQuality() {
    renderer.shadowMap.enabled = quality;
    sun.castShadow = quality;
    const n = quality ? smokeCount : Math.floor(smokeCount * 0.4);
    smokeGeo.setDrawRange(0, Math.max(n, 1));
    dustPts.visible = quality;
    firePts.visible = quality;  // oculto en baja calidad para ahorrar draw calls
    bloomPass.enabled = quality; // sin bloom en calidad baja (FPS+)
    scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  }
  applyQuality();

  // redimensionar composer junto con el renderer (main.js llama effects.resize)
  function resize() {
    composer.setSize(window.innerWidth, window.innerHeight);
    bloomPass.resolution.set(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', resize);

  // ---------------- bucle por frame ----------------
  let dustInit = false;

  function update(dt, t, camPos) {
    tod = (tod + dt / CONFIG.tiempo.duracionDia) % 1;

    const el = elevOf(tod);
    const dayF = smoothstep(-0.08, 0.25, el);
    const nightF = 1 - smoothstep(-0.12, 0.05, el);
    const duskF = smoothstep(-0.28, -0.02, el) * (1 - smoothstep(-0.02, 0.3, el));

    // dirección del sol (inclinada levemente hacia el sur)
    const ang = (tod - 0.25) * TAU;
    sunDir.set(Math.cos(ang) * 0.85, Math.sin(ang), 0.5).normalize();

    // cielo
    tmpA.copy(cTopNight).lerp(cTopDay, dayF).lerp(cTopDusk, duskF * 0.7);
    tmpB.copy(cBotNight).lerp(cBotDay, dayF).lerp(cBotDusk, duskF * 0.85);
    skyUniforms.topC.value.copy(tmpA);
    skyUniforms.botC.value.copy(tmpB);
    skyUniforms.sunDir.value.copy(sunDir);
    skyUniforms.nightF.value = nightF;
    skyUniforms.duskF.value = duskF;
    skyUniforms.uTime.value = t;
    skyUniforms.sunC.value.copy(tmpA.copy(cSolNoche).lerp(cSolDia, dayF));
    sky.position.copy(camPos);

    // luces principales
    sun.color.copy(cSolNoche).lerp(cSolDia, dayF);
    sun.intensity = 2.4 * dayF + 0.05;
    sun.position.copy(camPos).addScaledVector(sunDir, 170);
    sun.target.position.copy(camPos);
    moon.intensity = 0.6 * nightF;
    moon.position.copy(camPos).addScaledVector(sunDir, -170);
    moon.target.position.copy(camPos);
    // F4: noche menos apagada + suelo cálido (simula rebote del entorno)
    hemi.intensity = 0.32 + 0.55 * dayF;
    hemi.groundColor.setHex(dayF > 0.5 ? 0x39452e : 0x2a1f14);
    // F3: regenerar envMap solo al cruzar el umbral día/noche (costeoso si va por frame)
    const wantNight = nightF > 0.5;
    if (wantNight !== envIsNight) { envIsNight = wantNight; regenEnv(wantNight); }

    // F3: el charco brilla con la luna y los faroles de noche
    puddleMat.emissiveIntensity = 0.25 + nightF * 0.9;
    puddleMat.envMapIntensity = 2.2 + nightF * 1.5;

    hemi.color.copy(tmpA.copy(cTopNight).lerp(cTopDay, dayF));

    // niebla
    scene.fog.color.copy(fogNight).lerp(fogDay, dayF).lerp(tmpB, duskF * 0.35);
    scene.fog.density = lerp(0.0062, 0.0038, dayF) + duskF * 0.0009;

    // discos solar/luna
    sunDisc.position.copy(camPos).addScaledVector(sunDir, 560);
    sunDisc.lookAt(camPos);
    sunDisc.material.opacity = clamp(el * 4 + 0.2, 0, 1);
    sunDisc.visible = sunDisc.material.opacity > 0.01;
    moonDisc.position.copy(camPos).addScaledVector(sunDir, -560);
    moonDisc.lookAt(camPos);
    moonDisc.material.opacity = clamp(-el * 4 + 0.2, 0, 1) * nightF;
    moonDisc.visible = moonDisc.material.opacity > 0.01;

    // ventanas: emisivo nocturno con flicker hogareño
    if (windowMat) {
      const flick = 1 + 0.18 * Math.sin(t * 6.3) * Math.sin(t * 2.7 + 1.3);
      windowMat.emissiveIntensity = nightF * 5.5 * flick; // F1: emisivo fuerte (brillará con bloom F2)
    }

    // faroles: glow siempre (noche) + luces en los 6 más cercanos
    const glowO = nightF * (0.85 + 0.15 * Math.sin(t * 5.1));
    for (let i = 0; i < glows.length; i++) glows[i].material.opacity = glowO;
    if (lanternSpots.length) {
      const near = lanternSpots
        .map((s, i) => ({ i, d: (s.x - camPos.x) ** 2 + (s.z - camPos.z) ** 2 }))
        .sort((a, b) => a.d - b.d)
        .slice(0, LIGHT_POOL);
      for (let k = 0; k < LIGHT_POOL; k++) {
        const L = lanternLights[k];
        const hit = near[k];
        const B = bounceLights[k];
        if (hit && nightF > 0.02) {
          const s = lanternSpots[hit.i];
          L.position.set(s.x, s.y, s.z);
          // F4: luz de relleno abajo/lateral del farol = luz rebotada fake
          B.position.set(s.x, Math.max(s.y - 1.2, 0.4), s.z);
          // parpadeo de llama: dos senos desfasados + chispazo ocasional
          // F1: parpadeo de llama con picos de chispa; intensidad en candela (alcance real)
          const fl = 0.72 + 0.2 * Math.sin(t * 9.3 + hit.i * 2.4) + 0.12 * Math.sin(t * 23.7 + hit.i);
          L.intensity = nightF * 48 * fl;
          B.intensity = nightF * 14 * (0.8 + 0.2 * fl);
        } else {
          L.intensity = 0;
          B.intensity = 0;
        }
      }
    }

    // humo de chimeneas
    const wind = 0.35 + 0.2 * Math.sin(t * 0.4);
    for (let i = 0; i < smokeCount; i++) {
      smokeAge[i] += dt;
      if (smokeAge[i] > 6) smokeAge[i] -= 6;
      const s = smokeSpots[(i / PPM) | 0];
      const a = smokeAge[i];
      smokePos[i * 3] = s.x + wind * a + Math.sin(a * 2 + i) * 0.22;
      smokePos[i * 3 + 1] = s.y + a * 1.05;
      smokePos[i * 3 + 2] = s.z + Math.cos(a * 1.7 + i) * 0.22;
    }
    smokeGeo.attributes.position.needsUpdate = true;
    smokeMat.opacity = 0.22 + 0.22 * dayF;

    // F6: brasas — suben rápido, titilan y se apagan; solo visibles de noche
    embPts.visible = quality && nightF > 0.15;
    if (embPts.visible) {
      for (let i = 0; i < embCount; i++) {
        embAge[i] += dt;
        if (embAge[i] > embLife[i]) embAge[i] -= embLife[i];
        const s = smokeSpots[(i / EMB_PPM) | 0];
        const a = embAge[i];
        const k = a / embLife[i]; // 0→1 progreso de vida
        embPos[i * 3] = s.x + wind * a * 0.6 + Math.sin(a * 5 + i * 2.1) * 0.22 * k;
        embPos[i * 3 + 1] = s.y + a * 1.35;
        embPos[i * 3 + 2] = s.z + Math.cos(a * 4.3 + i) * 0.22 * k;
      }
      embGeo.attributes.position.needsUpdate = true;
      // parpadeo global suave + opacidad por edad simulada con tamaño fijo
      embMat.opacity = nightF * (0.65 + 0.25 * Math.sin(t * 8.2));
    }

    // luciérnagas
    fireMat.opacity = nightF * 0.9;
    if (nightF > 0.02) {
      for (let i = 0; i < FIRE_N; i++) {
        const f = fireBase[i];
        firePos[i * 3] = f.x + Math.sin(t * 0.6 + f.p) * 2.5;
        firePos[i * 3 + 1] = f.y + Math.sin(t * 1.1 + f.p * 2) * 0.6;
        firePos[i * 3 + 2] = f.z + Math.cos(t * 0.5 + f.p) * 2.5;
      }
      fireGeo.attributes.position.needsUpdate = true;
    }

    // polvo atmosférico alrededor de la cámara
    dustMat.opacity = dayF * 0.22;
    if (dustPts.visible && dayF > 0.02) {
      if (!dustInit) {
        for (let i = 0; i < DUST_N; i++) {
          dustPos[i * 3] = camPos.x + (rnd() - 0.5) * 36;
          dustPos[i * 3 + 1] = camPos.y - 2 + rnd() * 8;
          dustPos[i * 3 + 2] = camPos.z + (rnd() - 0.5) * 36;
        }
        dustInit = true;
      }
      for (let i = 0; i < DUST_N; i++) {
        dustPos[i * 3] += dustVel[i * 3] * dt;
        dustPos[i * 3 + 1] += dustVel[i * 3 + 1] * dt;
        dustPos[i * 3 + 2] += dustVel[i * 3 + 2] * dt;
        // envolver dentro de la caja que sigue a la cámara
        for (let k = 0; k < 3; k++) {
          const c = k === 1 ? camPos.y - 2 : camPos[k === 0 ? 'x' : 'z'] - 18;
          const span = k === 1 ? 8 : 36;
          if (dustPos[i * 3 + k] - c > span / 2) dustPos[i * 3 + k] -= span;
          else if (dustPos[i * 3 + k] - c < -span / 2) dustPos[i * 3 + k] += span;
        }
      }
      dustGeo.attributes.position.needsUpdate = true;
    }
  }

  // ---------------- API pública ----------------
  return {
    update,
    render() { composer.render(); }, // F2: render con bloom (main.js debe llamar esto)
    resize,
    isNight() { return elevOf(tod) < -0.03; },
    setNight(night) { tod = night ? 0.0 : 0.35; },
    toggleQuality() { quality = !quality; applyQuality(); return quality; },
    get timeOfDay() { return tod; },
    set timeOfDay(v) { tod = ((v % 1) + 1) % 1; },
    get timeOfDaySetting() { return tod; },
    set timeOfDaySetting(v) { tod = ((v % 1) + 1) % 1; },
  };
}