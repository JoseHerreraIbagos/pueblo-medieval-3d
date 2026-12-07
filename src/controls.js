// ============================================================
// controls.js — controles en primera persona:
// PointerLock, WASD + Shift + Space, gravedad, colisiones
// AABB por ejes, vuelo (F), cámara orbital (O),
// teleportes (1-5) y detección de superficie para pasos.
// ============================================================
import * as THREE from 'three';
import { CONFIG, TELES } from './config.js';
import { clamp } from './utils.js';
import { groundAt } from './terrain.js';

export function createControls(camera, dom, colliders, onTeleport, getMovColliders) {
  const { jugador } = CONFIG;
  const keys = Object.create(null);
  let yaw = Math.PI, pitch = 0;
  let fly = false;
  let locked = false;
  let inWater = false;

  const pos = new THREE.Vector3(6, 0, 14);   // empieza en la plaza
  pos.y = groundAt(pos.x, pos.z) + jugador.alturaOjos;

  // ---- guardas anti-NaN (paraliza toda la simulación si algo devuelve NaN) ----
  function safeGround(x, z) {
    const g = groundAt(x, z);
    return Number.isFinite(g) ? g : 0.9;
  }
  function safePos() {
    if (!Number.isFinite(pos.x)) pos.x = 6;
    if (!Number.isFinite(pos.z)) pos.z = 14;
    if (!Number.isFinite(pos.y)) pos.y = safeGround(pos.x, pos.z) + jugador.alturaOjos;
  }
  let vy = 0;
  let onGround = true;
  let speedNow = 0;

  camera.position.copy(pos);

  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === dom;
  });

  dom.addEventListener('click', () => {
    if (!locked) dom.requestPointerLock();
  });

  document.addEventListener('mousemove', (e) => {
    if (!locked) return;
    yaw -= e.movementX * jugador.sensRaton;
    pitch = clamp(pitch - e.movementY * jugador.sensRaton, -1.45, 1.45);
  });

  document.addEventListener('keydown', (e) => { keys[e.code] = true; });
  document.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function teleport(i) {
    const t = TELES[i];
    if (!t) return;
    pos.set(t[1], 0, t[2]);
    pos.y = safeGround(pos.x, pos.z) + jugador.alturaOjos;
    vy = 0;
    yaw = t[3]; pitch = 0;
    onTeleport && onTeleport(t[0]);
  }

  // colisión AABB: intenta mover un eje, revierte si choca
  function collides(x, z) {
    const r = 0.45;
    for (const c of colliders) {
      if (x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r) {
        // ignorar si el jugador va por encima del muro (vuelo/salto alto)
        const feet = pos.y - jugador.alturaOjos;
        if (feet < (groundAt(c.minX, c.minZ) + c.h)) return true;
      }
    }
    // colisiones móviles (NPCs y animales que se acercan): cilindros {x, z, r}
    if (getMovColliders) {
      const feet = pos.y - jugador.alturaOjos;
      if (feet < 2.2) { // en el agua o en el suelo, no volando alto
        for (const m of getMovColliders()) {
          const dx = x - m.x, dz = z - m.z;
          const rr = m.r + r;
          if (dx * dx + dz * dz < rr * rr) return true;
        }
      }
    }
    return false;
  }

  function update(dt) {
    // ---- teclas de modo ----
    // (el toggle de vuelo/órbita/teleporte lo despacha main.js con eventos)

    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    let mx = 0, mz = 0;
    if (keys['KeyW']) { mx -= sin; mz -= cos; }
    if (keys['KeyS']) { mx += sin; mz += cos; }
    if (keys['KeyA']) { mx -= cos; mz += sin; }
    if (keys['KeyD']) { mx += cos; mz -= sin; }
    const len = Math.hypot(mx, mz);
    const run = keys['ShiftLeft'] || keys['ShiftRight'];
    let vel = fly ? jugador.velocidadCorrer * 1.6 : (run ? jugador.velocidadCorrer : jugador.velocidad);
    // en el agua el movimiento es más lento
    if (!fly && groundAt(pos.x, pos.z) < CONFIG.mundo.nivelAgua) vel *= 0.45;
    if (len > 0) { mx /= len; mz /= len; }
    speedNow = len > 0 ? vel : 0;

    // ---- movimiento horizontal con colisión por ejes ----
    const nx = pos.x + mx * vel * dt;
    const nz = pos.z + mz * vel * dt;
    if (Number.isFinite(nx) && Number.isFinite(nz)) {
      if (!collides(nx, pos.z)) pos.x = nx;
      if (!collides(pos.x, nz)) pos.z = nz;
    }
    // límite del mundo
    pos.x = clamp(pos.x, -165, 165);
    pos.z = clamp(pos.z, -165, 165);
    safePos();

    // ---- vertical ----
    const groundY = safeGround(pos.x, pos.z) + jugador.alturaOjos;
    if (fly) {
      let dy = 0;
      if (keys['Space']) dy += 1;
      if (keys['KeyC'] || keys['ControlLeft']) dy -= 1;
      pos.y = Math.max(groundY, pos.y + dy * vel * dt);
      vy = 0;
      onGround = false;
    } else {
      // ---- natación: si el suelo está bajo el nivel del agua, flotar ----
      const waterY = CONFIG.mundo.nivelAgua;
      if (!fly && safeGround(pos.x, pos.z) < waterY) {
        inWater = true;
        const floatY = waterY + 0.35 + jugador.alturaOjos;
        // empuje vertical: Space sube, S baja, si no se flota suave
        let target = floatY;
        if (keys['Space']) target = floatY + 0.8;
        if (keys['KeyC'] || keys['ControlLeft']) target = waterY - 0.6;
        pos.y += (target - pos.y) * Math.min(1, dt * 3);
        if (!Number.isFinite(pos.y)) pos.y = floatY;
        vy = 0;
        onGround = false;
        // splash suave al moverse (el evento lo consume main.js → audio)
        if (len > 0 && Math.random() < dt * 6) splashAcc = (splashAcc || 0) + 1;
      } else {
        inWater = false;
        if (keys['Space'] && onGround) { vy = jugador.salto; onGround = false; }
        vy += jugador.gravedad * dt;
        pos.y += vy * dt;
        if (pos.y <= groundY) {
          pos.y = groundY; vy = 0; onGround = true;
        } else if (pos.y < groundY + 0.02 && vy <= 0) {
          pos.y = groundY; vy = 0; onGround = true;
        }
      }
    }

    // ---- cámara ----
    camera.position.copy(pos);
    camera.rotation.set(0, 0, 0);
    camera.rotateY(yaw);
    camera.rotateX(pitch);

    return { speed: speedNow, onGround };
  }

  function setYaw(y) { yaw = y; }
  return { update, teleport, keys, get locked() { return locked; }, pos, get onGround() { return onGround; }, get flying() { return fly; }, get inWater() { return inWater; }, get splashEvents() { const n = splashAcc || 0; splashAcc = 0; return n; }, set flying(v) { fly = v; vy = 0; } };
}