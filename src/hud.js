// ============================================================
// hud.js — panel de métricas, toasts, ayuda, barra de carga
// y selftest (escribe el estado en document.title).
// ============================================================

export function createHUD() {
  const elStats = document.getElementById('stats');
  const elToast = document.getElementById('toast');
  const elHelp = document.getElementById('help');
  const elLoad = document.getElementById('loading');
  const elBar = document.getElementById('barfill');

  let toastTimer = null;
  function toast(msg, ms = 2600) {
    elToast.textContent = msg;
    elToast.style.opacity = 1;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { elToast.style.opacity = 0; }, ms);
  }

  function setBar(p) { elBar.style.width = `${Math.round(p * 100)}%`; }

  function hideLoading() {
    elLoad.style.opacity = 0;
    setTimeout(() => elLoad.remove(), 900);
  }

  function toggleHelp() {
    elHelp.classList.toggle('hidden');
    return !elHelp.classList.contains('hidden');
  }

  const cls = (fps) => fps >= 50 ? '' : fps >= 30 ? ' class="warn"' : ' class="bad"';

  function stats(info) {
    elStats.innerHTML =
      `<b>⚔ PUEBLO MEDIEVAL 3D</b><br>` +
      `FPS: <span${cls(info.fps)}>${info.fps.toFixed(0)}</span> · frame ${info.ms.toFixed(1)} ms<br>` +
      `Draw calls: ${info.calls} · Triángulos: ${(info.tris / 1000).toFixed(0)}k<br>` +
      (info.heap ? `Memoria JS: ${info.heap} MB<br>` : '') +
      `Hora del mundo: <b>${info.clock}</b>${info.night ? ' 🌙' : ' ☀'}<br>` +
      `Pos: (${info.x.toFixed(0)}, ${info.z.toFixed(0)})${info.fly ? ' · ✈ vuelo' : ''}` +
      `${info.muted ? ' · 🔇' : ''}`;
  }

  // selftest para smoke tests headless
  function selftest(ok, msg = '') {
    document.title = ok ? `PMB3D OK ${msg}` : `PMB3D FAIL ${msg}`;
  }

  return { toast, setBar, hideLoading, toggleHelp, stats, selftest, elBar };
}