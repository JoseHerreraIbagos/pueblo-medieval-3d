// ============================================================
// benchmark.js — recorrido de prueba de 60 s con métricas:
// FPS medio/mínimo/1% low, draw calls, triángulos, heap,
// hora de inicio/fin (hora local ISO), exporta JSON a logs/
// vía POST /benchmark y compara con el anterior (localStorage).
// Tecla B para lanzarlo.
// ============================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { groundAt } from './terrain.js';

// waypoints del recorrido [x, z] (la cámara mira al siguiente punto)
const TOUR = [
  [6, 14], [-20, 20], [-45, -2], [-60, -30], [-20, -40],
  [30, -30], [70, -20], [110, 0], [130, 10], [60, 50], [20, 70], [6, 14],
];

export function createBenchmark(renderer, camera, hud, toastFn) {
  let running = false, t = 0, seg = 0, segT = 0;
  const fpsSamples = [];
  let calls0 = 0, tris0 = 0, heapMB = 0;
  let loadTime = 0;
  let startISO = '', endISO = '';
  let onSample = null; // callback(porcentaje)

  const elBench = document.getElementById('bench');
  const elBody = document.getElementById('benchbody');
  const elProg = document.getElementById('benchprogfill');

  function segDur(i) {
    const a = TOUR[i], b = TOUR[(i + 1) % TOUR.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return Math.max(2.5, d / 6); // ~6 m/s
  }

  function start() {
    if (running) return;
    running = true; t = 0; seg = 0; segT = 0;
    fpsSamples.length = 0;
    calls0 = renderer.info.render.calls;
    tris0 = renderer.info.render.triangles;
    heapMB = performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0;
    loadTime = window.__loadTimeMs || 0;
    startISO = new Date().toISOString();
    elBench.classList.add('show');
    elBody.innerHTML = `<p>Recorrido de prueba en curso… <b>${CONFIG.benchmark.duracion}s</b>. No cierres la pestaña.</p>
      <div id="benchprog"><div id="benchprogfill"></div></div>
      <p style="opacity:.6;font-size:12px;margin-top:8px">Inicio: ${new Date().toLocaleString('es-CO')}</p>`;
  }

  function update(dt, playerPos) {
    if (!running) return;
    t += dt;
    fpsSamples.push(1 / Math.max(dt, 1e-4));

    // avance del recorrido
    const total = TOUR.length;
    segT += dt;
    while (segT >= segDur(seg % total) && seg < total - 1) {
      segT -= segDur(seg % total);
      seg++;
    }
    const i = seg % total, j = (i + 1) % total;
    const f = Math.min(segT / segDur(i), 1);
    const ease = f * f * (3 - 2 * f);
    const x = TOUR[i][0] + (TOUR[j][0] - TOUR[i][0]) * ease;
    const z = TOUR[i][1] + (TOUR[j][1] - TOUR[i][1]) * ease;
    camera.position.set(x, groundAt(x, z) + CONFIG.jugador.alturaOjos + 1.5, z);
    const lx = TOUR[j][0], lz = TOUR[j][1];
    camera.lookAt(lx, groundAt(lx, lz) + 3, lz);

    const prog = Math.min(t / CONFIG.benchmark.duracion, 1);
    const pf = document.getElementById('benchprogfill');
    if (pf) pf.style.width = `${(prog * 100).toFixed(0)}%`;
    if (onSample) onSample(prog);

    if (t >= CONFIG.benchmark.duracion) finish();
  }

  function finish() {
    running = false;
    endISO = new Date().toISOString();
    const sorted = [...fpsSamples].sort((a, b) => a - b);
    const avg = fpsSamples.reduce((s, v) => s + v, 0) / fpsSamples.length;
    const min = sorted[0];
    const low1 = sorted[Math.floor(sorted.length * 0.01)];
    const heapNow = performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0;

    const result = {
      fecha: new Date().toLocaleString('es-CO'),
      inicio: startISO, fin: endISO,
      duracion_s: +t.toFixed(1),
      fps_medio: +avg.toFixed(1),
      fps_min: +min.toFixed(1),
      fps_1pct_low: +low1.toFixed(1),
      draw_calls: calls0,
      triángulos: tris0,
      heap_mb: +heapMB.toFixed(1),
      heap_final_mb: +heapNow.toFixed(1),
      tiempo_carga_ms: loadTime,
      resolucion: `${renderer.domElement.width}x${renderer.domElement.height}`,
      gpu: (() => { try { const gl = renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info'); return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'n/d'; } catch { return 'n/d'; } })(),
      agente: navigator.userAgent,
    };

    // comparación con el anterior
    let prev = null;
    try { prev = JSON.parse(localStorage.getItem('pmb3d_bench') || 'null'); } catch { }
    const better = !prev || avg > prev.fps_medio;
    try { localStorage.setItem('pmb3d_bench', JSON.stringify(result)); } catch { }

    const verdict = avg >= 55 ? '<span class="fast">⚡ RÁPIDO</span>'
      : avg >= 30 ? '<span style="color:#e8b04a">✔ ACEPTABLE</span>'
        : '<span class="slow">🐢 LENTO</span>';

    elBody.innerHTML = `
      <table>
        <tr><th>Métrica</th><th>Valor</th></tr>
        <tr><td>Inicio</td><td>${new Date(startISO).toLocaleString('es-CO')}</td></tr>
        <tr><td>Fin</td><td>${new Date(endISO).toLocaleString('es-CO')}</td></tr>
        <tr><td>FPS medio</td><td><b>${result.fps_medio}</b></td></tr>
        <tr><td>FPS mínimo</td><td>${result.fps_min}</td></tr>
        <tr><td>1% low</td><td>${result.fps_1pct_low}</td></tr>
        <tr><td>Draw calls</td><td>${result.draw_calls}</td></tr>
        <tr><td>Triángulos</td><td>${result.triángulos.toLocaleString('es-CO')}</td></tr>
        <tr><td>Heap JS</td><td>${result.heap_mb} → ${result.heap_final_mb} MB</td></tr>
        <tr><td>Carga</td><td>${result.tiempo_carga_ms} ms</td></tr>
        <tr><td>GPU</td><td style="font-size:11px">${result.gpu}</td></tr>
        ${prev ? `<tr><td>Anterior (FPS medio)</td><td>${prev.fps_medio} ${better ? '<span class="fast">▲ mejorado</span>' : '<span class="slow">▼ empeorado</span>'}</td></tr>` : ''}
      </table>
      <p class="verdict">Veredicto: ${verdict} &nbsp;·&nbsp; guardado en logs/ y localStorage</p>
      <p style="opacity:.6;font-size:12px;margin-top:8px">Pulsa <b>B</b> para repetir · <b>Esc</b> para cerrar</p>`;

    hud.toast(`Benchmark terminado: ${result.fps_medio} FPS de media`);

    // exportar al servidor (se guarda en logs/benchmark_*.json)
    fetch('/benchmark', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(result),
    }).catch(() => { /* offline: queda en localStorage */ });
  }

  function close() { elBench.classList.remove('show'); }
  function isOpen() { return elBench.classList.contains('show'); }

  return { start, update, close, isOpen, get running() { return running; } };
}