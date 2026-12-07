// ============================================================
// main.js — arranque, ensamblaje del mundo y bucle principal
// ============================================================
import * as THREE from 'three';
import { CONFIG, TEX, TELES } from './config.js';
import { createHUD } from './hud.js';
import { createTerrain } from './terrain.js';
import { createBuildings } from './buildings.js';
import { createNature } from './nature.js';
import { createEffects } from './effects.js';
import { createAudio } from './audio.js';
import { createControls } from './controls.js';
import { createBenchmark } from './benchmark.js';

const T0 = performance.now();
const hud = createHUD();
// red de seguridad global: si un módulo falla al importar o al construir, se ve en pantalla
// en vez de quedar la pantalla negra
function fatal(msg) {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;background:#200;z-color:#fff;z-index:999;padding:20px;font:13px monospace;overflow:auto;white-space:pre-wrap';
  d.textContent = 'ERROR AL ARRANCAR:\n' + msg;
  document.body.appendChild(d);
  document.title = 'PMB3D FAIL';
}
addEventListener('error', (e) => { if (!window.__PMB) fatal(e.message + '\n' + (e.filename || '') + ':' + e.lineno); });
addEventListener('unhandledrejection', (e) => { if (!window.__PMB) fatal('RECHAZO: ' + ((e.reason && (e.reason.stack || e.reason.message)) || e.reason)); });
// sonda: si a los 6 s main.js ni siquiera terminó de importar, algo faltó al cargar un módulo
setTimeout(() => { if (!window.__PMB) fatal('main.js no llegó a ejecutarse (fallo de importación o de un módulo)'); }, 6000);

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(CONFIG.calidad.pixelRatio);
renderer.shadowMap.enabled = CONFIG.calidad.sombras;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(CONFIG.camaras.fov, innerWidth / innerHeight, CONFIG.camaras.near, CONFIG.camaras.far);

// ---------- caché de texturas (solo diffuse; rough se conserva en disco) ----------
const manager = new THREE.LoadingManager();
const texLoader = new THREE.TextureLoader(manager);
const texCache = new Map();
function textures(name) {
  if (texCache.has(name)) return texCache.get(name);
  const t = texLoader.load(`./assets/textures/${name}_diff.jpg`);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  texCache.set(name, t);
  return t;
}

manager.onProgress = (_url, done, total) => hud.setBar(done / total);
manager.onLoad = () => {
  window.__loadTimeMs = Math.round(performance.now() - T0);
  hud.selftest(true, `carga ${window.__loadTimeMs}ms`);
};
// red de seguridad: si algo no carga en 20 s, continuar igual
setTimeout(() => { if (document.title.startsWith('Pueblo')) { window.__loadTimeMs = Math.round(performance.now() - T0); hud.selftest(true, 'timeout-carga'); } }, 20000);

// ---------- audio (se activa con el primer gesto) ----------
const audio = createAudio();
function wakeAudio() { audio.start(); }
addEventListener('pointerdown', wakeAudio, { once: false });
addEventListener('keydown', wakeAudio, { once: false });

// ---------- ensamblado del mundo (diferido 1 frame para pintar la barra) ----------
let terrain, buildings, nature, effects, controls, benchmark;
let orbit = false, orbitAng = 0;

requestAnimationFrame(() => setTimeout(build, 30));

function build() {
  try {
    terrain = createTerrain(scene, textures);
    buildings = createBuildings(scene, textures);
    nature = createNature(scene, textures, buildings, terrain);
    effects = createEffects(scene, renderer, camera, buildings);
    // colisiones móviles: NPCs y animales (cilindros {x,z,r})
    const movColliders = [];
    const getMovColliders = () => {
      movColliders.length = 0;
      if (!nature) return movColliders;
      for (const n of nature.npcs) movColliders.push({ x: n.grp.position.x, z: n.grp.position.z, r: 0.45 });
      for (const a of nature.animals) movColliders.push({ x: a.x, z: a.z, r: a.isDeer ? 0.7 : 0.35 });
      return movColliders;
    };
    controls = createControls(camera, renderer.domElement, buildings.colliders, (name) => {
      hud.toast(`✦ Teleporte: ${name}`);
      audio.uiChime(true);
    }, getMovColliders);
    benchmark = createBenchmark(renderer, camera, hud, hud.toast);

    // el loading manager ya terminó (o casi): ocultar pantalla
    setTimeout(() => hud.hideLoading(), 600);

    // ---------- teclado global ----------
    addEventListener('keydown', (e) => {
      switch (e.code) {
        case 'KeyH': hud.toggleHelp(); break;
        case 'KeyN': {
          const night = effects.isNight();
          effects.setNight(!night);
          hud.toast(night ? '☀ Amanece…' : '🌙 Cae la noche…');
          audio.uiChime(!night);
          break;
        }
        case 'KeyF': {
          controls.flying = !controls.flying;
          hud.toast(controls.flying ? '✈ Vuelo activado (Espacio/C para altura)' : '✈ Vuelo desactivado');
          audio.uiChime(controls.flying);
          break;
        }
        case 'KeyO': {
          orbit = !orbit;
          hud.toast(orbit ? '🎥 Cámara orbital' : '🎥 Primera persona');
          audio.uiChime(orbit);
          break;
        }
        case 'KeyB':
          if (benchmark.isOpen()) benchmark.close();
          else { benchmark.start(); hud.toast('📊 Benchmark iniciado (60 s)'); }
          break;
        case 'KeyM': {
          const m = audio.setMuted(!audio.muted);
          hud.toast(m ? '🔇 Silenciado' : '🔊 Audio activo');
          break;
        }
        case 'KeyK': {
          const q = effects.toggleQuality();
          hud.toast(q ? '✨ Calidad alta' : '⚡ Calidad baja (FPS+)');
          break;
        }
        case 'KeyJ': {
          // QA: recorre los puntos críticos con teletransportes (J = activar/desactivar)
          qaActive = !qaActive; qaStep = -1; qaAcc = 99;
          hud.toast(qaActive ? '🤖 QA activado (J para parar)' : '🤖 QA desactivado');
          audio.uiChime(qaActive);
          break;
        }
        case 'KeyP': {
          (effects ? effects.render() : renderer.render(scene, camera)); // F2: captura con bloom
          const a = document.createElement('a');
          a.href = renderer.domElement.toDataURL('image/png');
          a.download = `pueblo_${Date.now()}.png`;
          a.click();
          hud.toast('📸 Captura guardada');
          break;
        }
        case 'Escape': if (benchmark.isOpen()) benchmark.close(); break;
        case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5':
          controls.teleport(parseInt(e.code.slice(5)) - 1);
          break;
      }
    });

    addEventListener('resize', () => {
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight);
    });

    window.__PMB = { renderer, scene, camera, hud, controls };

    hud.toast('⚔ Bienvenido. Clic para capturar el ratón · H = ayuda');
    clock.start();
    renderer.setAnimationLoop(loop);
  } catch (err) {
    console.error(err);
    hud.selftest(false, String(err && err.message || err).slice(0, 80));
    document.getElementById('benchbody').innerHTML = `<p class="slow">Error al construir el mundo: ${err.message}</p>`;
    document.getElementById('bench').classList.add('show');
  }
}

// ---------- bucle ----------
const clock = new THREE.Clock(false);
let hudTimer = 0;
const fpsSmooth = { v: 60 };

// ---------- QA con tecla J (desactivado por defecto) ----------
let qaActive = false, qaStep = -1, qaAcc = 0;
function qaTick(dt) {
  if (!qaActive) return;
  qaAcc += dt;
  if (qaAcc < 2.5) return;
  qaAcc = 0;
  qaStep++;
  if (qaStep < TELES.length) {
    controls.teleport(qaStep);
    hud.toast(`🤖 QA ${qaStep + 1}/${TELES.length + 1}: ${TELES[qaStep][0]}`);
  } else if (qaStep === TELES.length) {
    // paso especial: sumergirse en el río para probar la natación sin paralizar
    controls.pos.set(130, 0, 6);
    controls.pos.y = -0.4;
    hud.toast('🤖 QA río: natación…');
  } else {
    controls.teleport(0);
    hud.toast('🤖 QA: fin del recorrido');
    qaActive = false;
  }
}

function loop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  let moveState = { speed: 0, onGround: true };
  if (benchmark && !benchmark.running) {
    if (orbit) {
      orbitAng += dt * 0.18;
      const p = controls.pos;
      camera.position.set(p.x + Math.cos(orbitAng) * 26, p.y + 13, p.z + Math.sin(orbitAng) * 26);
      camera.lookAt(p.x, p.y + 1, p.z);
      moveState = { speed: 0, onGround: true };
    } else {
      moveState = controls.update(dt);
    }
  } else if (benchmark && benchmark.running) {
    benchmark.update(dt, controls.pos);
  }

  qaTick(dt);
  if (terrain) terrain.update(t);
  if (buildings) buildings.update(t, dt);
  if (nature) { nature.update(t, dt); nature.setPlayerPos(camera.position.x, camera.position.z); }
  if (effects) effects.update(dt, t, camera.position);
  if (audio) audio.update(dt, t, camera.position, effects ? effects.isNight() : false, moveState.onGround, moveState.speed, controls ? controls.inWater : false);
  // splash al entrar/salir del agua y al nadar
  if (audio && controls) {
    const was = controls._wasWater || false;
    const now = controls.inWater;
    if (now && !was) audio.splash();
    controls._wasWater = now;
    if (now && controls.splashEvents > 0) audio.splash();
  }

  // métricas HUD cada 250 ms
  fpsSmooth.v = fpsSmooth.v * 0.92 + (1 / Math.max(dt, 1e-4)) * 0.08;
  hudTimer -= dt;
  if (hudTimer <= 0 && hud && effects) {
    hudTimer = 0.25;
    hud.stats({
      fps: fpsSmooth.v,
      ms: dt * 1000,
      calls: renderer.info.render.calls,
      tris: renderer.info.render.triangles,
      heap: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0,
      clock: worldClock(effects.timeOfDay),
      night: effects.isNight(),
      x: camera.position.x, z: camera.position.z,
      fly: controls.flying,
      muted: audio.muted,
    });
  }

  if (effects) effects.render(); // F2: render con bloom; fallback directo si no hay efectos
  else renderer.render(scene, camera);
}

function worldClock(tod) {
  const mins = Math.floor(tod * 24 * 60);
  const h = Math.floor(mins / 60), m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}