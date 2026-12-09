// main.js — Fase 2.2 migración Babylon.js (mobile-ready):
// PC:  WASD, ratón (pointer lock), Shift correr, Espacio saltar, C agacharse,
//      E puertas, F volar, N día/noche, O órbita, 1-6 teleporte, H ayuda.
// Móvil: joystick izq, arrastrar der, botones SALTAR/AGACHAR/VUELO/🌙/🎥.
// Fase 2: terreno con texturas, casas, castillo, iglesia, molino, potreros
// con accesos bajos (dinámica de agacharse), árboles/rocas con thin instances.

import { groundAt } from './config.js?v=f731154229f2';
import { buildTerrain } from './terrain.js?v=f731154229f2';
import { buildBuildings, toggleDoor } from './buildings.js?v=f731154229f2';
import { buildNature } from './nature.js?v=f731154229f2';

const IS_MOBILE = !!window.__IS_MOBILE;

const CFG = {
  alturaOjos: 1.7, alturaAgachado: 0.95, velocidad: 6.5, velocidadCorrer: 12,
  velocidadAgachado: 2.6, salto: 8.5, gravedad: -22, fov: 70,
  TELES: [
    ['Plaza central', 6, 14],
    ['Castillo', 48, -38],
    ['Iglesia', -62, -6],
    ['Molino', 18, 78],
    ['Puente río', 112, 4],
    ['Granja', 195, 6],
  ],
};

const canvas = document.getElementById('renderCanvas');
// En móvil limitamos devicePixelRatio para no ahogar la GPU del teléfono
const maxDPR = IS_MOBILE ? 1.5 : (window.devicePixelRatio || 1);
const engine = new BABYLON.Engine(canvas, true, { stencil: true }, true);
engine.setHardwareScalingLevel(1 / Math.min(maxDPR, 1.5));

const scene = new BABYLON.Scene(engine);
scene.clearColor = new BABYLON.Color4(0.55, 0.72, 0.9, 1);

// ---------- Cámara ----------
const camera = new BABYLON.UniversalCamera('cam', new BABYLON.Vector3(6, CFG.alturaOjos, 14), scene);
camera.setTarget(new BABYLON.Vector3(6, CFG.alturaOjos, 0));
camera.fov = (CFG.fov * Math.PI) / 180;
camera.minZ = 0.1;
camera.maxZ = 900;
// Sin inputs de Babylon: manejamos nosotros teclado, ratón (pointer lock) y touch.
// Evita el conflicto de los inputs genéricos de Babylon 9 con pointer lock / multi-touch.
camera.inputs.clear();

// Cámara de órbita (tecla O / botón 🎥)
const orbitCam = new BABYLON.ArcRotateCamera('orbit', -Math.PI / 4, Math.PI / 3.2, 70, new BABYLON.Vector3(0, 4, 0), scene);
orbitCam.lowerRadiusLimit = 10; orbitCam.upperRadiusLimit = 250;
scene.activeCamera = camera;
let orbitando = false;

// ---------- Estado del jugador ----------
const pos = new BABYLON.Vector3(6, CFG.alturaOjos, 14);
let vy = 0, onGround = true, volando = false, agachado = false;
const keys = {};
let lastKeyCode = '(ninguna)';
window.addEventListener('keydown', (e) => { keys[e.code] = true; lastKeyCode = e.code; onKey(e); });
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

// ---------- Mirada propia (PC: pointer lock, Móvil: arrastre) ----------
// Idéntico en ambas plataformas: rotamos camera.rotation con YXO order.
let rotY = camera.rotation.y, rotX = camera.rotation.x; // yaw/pitch actuales
const SENS_PC = 0.0022;      // equivale a sensRaton del Three.js original
const SENS_MOBILE = 0.0045; // un poco más rápido para el dedo

function applyLook(dx, dy, sens) {
  rotY += dx * sens;
  rotX += dy * sens;
  rotX = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, rotX));
  camera.rotation.x = rotX;
  camera.rotation.y = rotY;
}

if (!IS_MOBILE) {
  // PC: clic captura el puntero; mousemove con pointer lock rota la cámara
  canvas.addEventListener('click', () => {
    if (document.pointerLockElement !== canvas) canvas.requestPointerLock();
  });
  document.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === canvas && !orbitando) {
      applyLook(e.movementX, e.movementY, SENS_PC);
    }
  });
} else {
  // Móvil: arrastrar en la mitad derecha de la pantalla = mirar
  let lookId = null, lookX = 0, lookY = 0;
  canvas.addEventListener('touchstart', (e) => {
    for (const t of e.changedTouches) {
      if (lookId === null && t.clientX > window.innerWidth * 0.35) {
        lookId = t.identifier; lookX = t.clientX; lookY = t.clientY;
      }
    }
  }, { passive: true });
  canvas.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === lookId && !orbitando) {
        applyLook(t.clientX - lookX, t.clientY - lookY, SENS_MOBILE);
        lookX = t.clientX; lookY = t.clientY;
      }
    }
  }, { passive: true });
  const endLook = (e) => {
    for (const t of e.changedTouches) if (t.identifier === lookId) lookId = null;
  };
  canvas.addEventListener('touchend', endLook);
  canvas.addEventListener('touchcancel', endLook);
}

// ---------- Joystick virtual + botones táctiles ----------
const touch = { x: 0, y: 0, active: false, id: null };
const joyState = { id: null, cx: 0, cy: 0 };
const joyZone = document.getElementById('joyZone');
const joyBase = document.getElementById('joyBase');
const joyKnob = document.getElementById('joyKnob');
const JOY_R = 55; // radio máximo del joystick en px

if (IS_MOBILE) {
  joyZone.addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0];
    joyState.id = t.identifier; joyState.cx = t.clientX; joyState.cy = t.clientY;
    joyBase.style.display = joyKnob.style.display = 'block';
    joyBase.style.left = (t.clientX - 55) + 'px'; joyBase.style.top = (t.clientY - 55) + 'px';
    joyKnob.style.left = (t.clientX - 24) + 'px'; joyKnob.style.top = (t.clientY - 24) + 'px';
    e.preventDefault();
  }, { passive: false });

  window.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyState.id) {
        let dx = t.clientX - joyState.cx, dy = t.clientY - joyState.cy;
        const len = Math.hypot(dx, dy);
        if (len > JOY_R) { dx = dx / len * JOY_R; dy = dy / len * JOY_R; }
        touch.x = dx / JOY_R; touch.y = dy / JOY_R; touch.active = true;
        joyKnob.style.left = (joyState.cx + dx - 24) + 'px';
        joyKnob.style.top = (joyState.cy + dy - 24) + 'px';
      }
    }
    e.preventDefault();
  }, { passive: false });

  const endJoy = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyState.id) {
        joyState.id = null; touch.x = 0; touch.y = 0; touch.active = false;
        joyBase.style.display = joyKnob.style.display = 'none';
      }
    }
  };
  window.addEventListener('touchend', endJoy);
  window.addEventListener('touchcancel', endJoy);

  const bind = (id, fn) => {
    const el = document.getElementById(id);
    el.addEventListener('touchstart', (e) => { fn(); e.preventDefault(); }, { passive: false });
  };
  bind('btnJump', () => { if (onGround && !volando) { vy = CFG.salto; onGround = false; } });
  bind('btnFly', () => { volando = !volando; vy = 0; toast(volando ? '✈ Vuelo ON' : '✈ Vuelo OFF'); document.getElementById('btnFly').classList.toggle('on', volando); });
  bind('btnNight', () => { setNight(!isNight); toast(isNight ? '🌙 Noche' : '☀ Día'); });
  bind('btnOrbit', toggleOrbit);
  const crouchBtn = document.getElementById('btnCrouch');
  bind('btnCrouch', () => { agachado = !agachado; crouchBtn.classList.toggle('on', agachado); });
  bind('btnDoor', tryUseDoor);
}

// ---------- Luces ----------
const sun = new BABYLON.DirectionalLight('sun', new BABYLON.Vector3(-0.5, -1, -0.4), scene);
sun.position = new BABYLON.Vector3(40, 60, 30);
sun.intensity = 1.6;
const hemi = new BABYLON.HemisphericLight('hemi', new BABYLON.Vector3(0, 1, 0), scene);
hemi.intensity = 0.5;

// ---------- Mundo (Fase 2) ----------
// Orden: buildings y nature registran obstáculos en window.__obst ANTES
// de que empiece el movimiento (terrain solo registra el puente).
let terrain, buildings, nature;
window.__obst = [];
try {
  buildings = buildBuildings(scene, IS_MOBILE);
  nature = buildNature(scene, IS_MOBILE);
  terrain = buildTerrain(scene, IS_MOBILE);
  window.__world = { terrain, buildings, nature };
} catch (err) {
  console.error('[mundo] FALLO:', err && (err.stack || err.message || err));
  throw err;
}

// Sombras: sol direccional covering el centro del pueblo
const shadowGen = new BABYLON.ShadowGenerator(IS_MOBILE ? 512 : 1024, sun);
sun.autoUpdateExtends = true;
for (const m of [...buildings.shadowCasters, ...nature.shadowCasters]) {
  shadowGen.addShadowCaster(m);
}
shadowGen.usePercentageCloserFiltering = !IS_MOBILE;
shadowGen.filteringQuality = IS_MOBILE ? BABYLON.ShadowGenerator.QUALITY_LOW : BABYLON.ShadowGenerator.QUALITY_MEDIUM;

// ---------- Niebla ----------
scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
scene.fogDensity = 0.006;
scene.fogColor = new BABYLON.Color3(0.65, 0.75, 0.88);

// ---------- Día/noche ----------
let isNight = false;
function setNight(v) {
  isNight = v;
  sun.intensity = v ? 0.15 : 1.6;
  hemi.intensity = v ? 0.12 : 0.5;
  scene.clearColor = v ? new BABYLON.Color4(0.04, 0.05, 0.12, 1) : new BABYLON.Color4(0.55, 0.72, 0.9, 1);
  scene.fogColor = v ? new BABYLON.Color3(0.05, 0.07, 0.13) : new BABYLON.Color3(0.65, 0.75, 0.88);
}

// ---------- Órbita ----------
function toggleOrbit() {
  orbitando = !orbitando;
  if (orbitando) {
    orbitCam.setTarget(camera.position.clone());
    scene.activeCamera = orbitCam;
    orbitCam.attachControl(canvas, true);
  } else {
    scene.activeCamera = camera;
    orbitCam.detachControl();
    // re-sincronizar rotación propia desde la cámara de órbita
    rotY = camera.rotation.y; rotX = camera.rotation.x;
  }
  toast(orbitando ? '🎥 Cámara órbita' : '🎥 Cámara primera persona');
}

// ---------- Teclas (PC) ----------
function onKey(e) {
  const k = e.key.toLowerCase();
  if (e.code === 'Space' && onGround && !volando && !agachado) { vy = CFG.salto; onGround = false; }
  if (k === 'c') { agachado = !agachado; toast(agachado ? '🫡 Agachado (C para levantar)' : '🫡 De pie'); }
  if (k === 'f') { volando = !volando; vy = 0; toast(volando ? '✈ Vuelo ON' : '✈ Vuelo OFF'); }
  if (k === 'n') { setNight(!isNight); toast(isNight ? '🌙 Noche' : '☀ Día'); }
  if (k === 'e') tryUseDoor();
  if (k === 'o') toggleOrbit();
  if (k >= '1' && k <= '6') {
    const t = CFG.TELES[parseInt(k) - 1];
    pos.set(t[1], CFG.alturaOjos, t[2]); vy = 0;
    if (!orbitando) camera.position.copyFrom(pos);
    toast('📍 ' + t[0]);
  }
  if (k === 'j') toggleDiag();
  if (k === 'h') toast(IS_MOBILE
    ? 'Joystick izq: mover · arrastra der: mirar · 🚪 puertas · AGACHAR potreros'
    : 'WASD mover · Shift correr · Espacio saltar · C agacharte · E puertas · F volar · N noche · O órbita · 1-6 teleporte');
}

// ---------- Uso de puertas (tecla E / botón táctil) ----------
// Busca la puerta más cercana (≤3.2 m) y la abre/cierra. Los NPCs del
// futuro llamarán a la misma función toggleDoor(d).
function tryUseDoor() {
  const list = window.__doors || [];
  let best = null, bestD = 9;
  for (const d of list) {
    const dx = d.opts.x - pos.x, dz = d.opts.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < bestD) { bestD = dist; best = d; }
  }
  if (best && bestD <= 3.2) {
    const abierta = toggleDoor(best);
    toast(abierta ? '🚪 Puerta abierta (E para cerrar)' : '🚪 Puerta cerrada');
  } else {
    toast('No hay ninguna puerta cerca');
  }
}

// ---------- Colisiones (cajas y círculos registrados por los módulos) ----------
// El jugador es un cilindro de radio PLAYER_R; se resuelve contra cada
// obstáculo empujándolo fuera (en el eje de menor penetración).
const PLAYER_R = 0.45;
function collide(px, pz) {
  const list = window.__obst || [];
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (o.disabled) continue; // puertas abiertas no bloquean
    if (o.r !== undefined) {
      // Círculo
      const dx = px - o.x, dz = pz - o.z;
      const rr = o.r + PLAYER_R;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-9) {
        const d = Math.sqrt(d2);
        px = o.x + (dx / d) * rr;
        pz = o.z + (dz / d) * rr;
      }
    } else {
      // Caja Axis-Aligned (centro o.x/o.z, semi-ejes o.hw/o.hd)
      const dx = px - o.x, dz = pz - o.z;
      const ox = o.hw + PLAYER_R - Math.abs(dx);
      if (ox <= 0) continue;
      const oz = o.hd + PLAYER_R - Math.abs(dz);
      if (oz <= 0) continue;
      if (ox < oz) px = o.x + Math.sign(dx || 1) * (o.hw + PLAYER_R);
      else pz = o.z + Math.sign(dz || 1) * (o.hd + PLAYER_R);
    }
  }
  return [px, pz];
}

// ---------- Movimiento por frame ----------
// Dirección calculada desde rotY (yaw propio) — plano horizontal, sin allocations.
// (getDirection de Babylon NO escribe en un parámetro de salida: era el bug)
const fwd = new BABYLON.Vector3(), rgt = new BABYLON.Vector3(), mv = new BABYLON.Vector3();
function updatePlayer(dt) {
  if (orbitando) return;
  const sy = Math.sin(rotY), cy = Math.cos(rotY);
  fwd.set(sy, 0, cy);   // adelante (Babylon es left-handed: yaw 0 = +Z)
  rgt.set(cy, 0, -sy);  // derecha
  // Velocidad: agachado > correr > andar; correr mientras agachado no aplica
  const vel = agachado ? CFG.velocidadAgachado
    : ((keys['ShiftLeft'] || keys['ShiftRight']) ? CFG.velocidadCorrer : CFG.velocidad);
  mv.setAll(0);
  if (keys['KeyW']) mv.addInPlace(fwd);
  if (keys['KeyS']) mv.subtractInPlace(fwd);
  if (keys['KeyD']) mv.addInPlace(rgt);
  if (keys['KeyA']) mv.subtractInPlace(rgt);
  // Joystick móvil: touch.y negativo = adelante
  if (touch.active) {
    mv.addInPlace(fwd.scale(-touch.y));
    mv.addInPlace(rgt.scale(touch.x));
  }
  if (mv.lengthSquared() > 0) mv.normalize().scaleInPlace(vel * dt);
  // Movimiento con colisiones: se resuelve por ejes (X y Z por separado)
  // → si algo bloquea en X, se desliza en Z y viceversa.
  if (!volando) {
    // Ejes por separado → deslizamiento a lo largo de muros
    const [cx] = collide(pos.x + mv.x, pos.z);
    pos.x = cx;
    const [, fz] = collide(pos.x, pos.z + mv.z);
    pos.z = fz;
  } else {
    pos.addInPlace(mv);
  }

  if (volando) {
    if (keys['Space'] || (touch.active && touch.y < -0.5)) pos.y += vel * dt * 0.8;
    if (keys['ControlLeft'] || (touch.active && touch.y > 0.5)) pos.y -= vel * dt * 0.8;
    vy = 0;
  } else {
    vy += CFG.gravedad * dt;
    pos.y += vy * dt;
    // Suelo: altura del terreno + ojos (agachado baja la cámara y el techo permitido)
    const gy = groundAt(pos.x, pos.z) + (agachado ? CFG.alturaAgachado : CFG.alturaOjos);
    if (pos.y <= gy) { pos.y = gy; vy = 0; onGround = true; }
    else onGround = false;
  }
  camera.position.copyFrom(pos);
}

// ---------- Diagnóstico en pantalla (tecla J las mostra/oculta) ----------
const diagEl = document.getElementById('diag');
let diagOn = false;
function toggleDiag() { diagOn = !diagOn; diagEl.style.display = diagOn ? 'block' : 'none'; }
setInterval(() => {
  if (!diagOn) return;
  const inputs = Object.keys(camera.inputs.attached || {}).join(',') || 'NINGUNO';
  const pl = document.pointerLockElement ? 'SI' : 'no';
  diagEl.textContent = `tecla: ${lastKeyCode} | W:${!!keys['KeyW']} Shift:${!!keys['ShiftLeft']} | inputs cámara: ${inputs} | pointerLock: ${pl} | pos: ${pos.x.toFixed(1)},${pos.z.toFixed(1)} | rot: ${camera.rotation.x.toFixed(2)},${camera.rotation.y.toFixed(2)} | J ocultar`;
}, 250);

// ---------- Toast ----------
const toastEl = document.getElementById('toast');
let toastTimer = null;
function toast(msg) {
  toastEl.textContent = msg; toastEl.style.opacity = 1;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.style.opacity = 0; }, 2500);
}

// ---------- HUD ----------
const statsEl = document.getElementById('stats');
let frames = 0, lastT = performance.now();
scene.onAfterRenderObservable.add(() => {
  frames++;
  const now = performance.now();
  if (now - lastT > 500) {
    const fps = Math.round(frames * 1000 / (now - lastT));
    const modo = orbitando ? 'órbita' : (volando ? 'vuelo' : (agachado ? 'agachado' : (keys['ShiftLeft'] ? 'corriendo' : (touch.active ? 'joystick' : 'caminando'))));
    statsEl.innerHTML = `<b>FPS:</b> ${fps} · <b>DC:</b> ${engine.drawCalls?.current ?? '?'}<br><b>Modo:</b> ${modo} · <b>Pos:</b> ${pos.x.toFixed(0)},${pos.z.toFixed(0)}<br><b>Motor:</b> Babylon ${BABYLON.Engine.Version}${IS_MOBILE ? ' 📱' : ''} (Fase 2)`;
    frames = 0; lastT = now;
  }
});

// ---------- Bucle ----------
scene.executeWhenReady(() => {
  window.__PMB = true;
  const l = document.getElementById('loading');
  l.style.opacity = 0;
  setTimeout(() => l.remove(), 900);
  toast(IS_MOBILE ? 'Móvil — joystick izq mover · Crouch para agacharte' : 'Fase 2 — clic para capturar ratón, C agacharte, H ayuda');
});
engine.runRenderLoop(() => {
  updatePlayer(Math.min(engine.getDeltaTime() / 1000, 0.05));
  scene.render();
});
window.addEventListener('resize', () => engine.resize());

// Exposición para pruebas
window.__pmb = { engine, scene, camera, orbitCam, get pos() { return pos; }, get volando() { return volando; }, get agachado() { return agachado; }, setNight, get isMobile() { return IS_MOBILE; } };
