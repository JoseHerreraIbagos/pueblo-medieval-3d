// ============================================================
// config.js (Babylon) — números del mundo, idénticos al original
// ============================================================
export const CONFIG = {
  // Mundo más grande: la ruta principal atraviesa TODO ( granja al este )
  mundo: { tam: 460, segmentos: 170, radioAldea: 95, nivelAgua: -0.95 },
  jugador: { alturaOjos: 1.7, velocidad: 6.5, velocidadCorrer: 12, salto: 8.5, gravedad: -22 },
  TELES: [
    ['Plaza central', 6, 14],
    ['Castillo', 48, -38],
    ['Iglesia', -62, -6],
    ['Molino', 18, 78],
    ['Mirador río', 128, 8],
  ],
};

// Ruido de valor determinista (misma fórmula que src/utils.js original)
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function hash2(ix, iz) {
  const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
export function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}
export function fbm(x, z, oct = 4) {
  let v = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += amp * valueNoise(x * f, z * f); amp *= 0.5; f *= 2; }
  return v;
}

// ---------- funciones de mundo (idénticas a src/terrain.js original) ----------
export const RIVER = { x: (z) => 130 + 18 * Math.sin(z * 0.03), mitadAncho: 12, fondo: -2.3 };
export const CASTILLO = { cx: 66, cz: -46, R: 26, y: 2.3 };
export const PUENTE = { x0: 103, x1: 157, zAncho: 4.5, yBase: 1.35, arco: 0.65 };

export function bridgeDeckY(x) {
  const t = (x - 130) / 27;
  return PUENTE.yBase + PUENTE.arco * Math.cos(clamp(t, -1, 1) * Math.PI * 0.5);
}

export function heightAt(x, z) {
  let h = fbm(x * 0.012 + 7.3, z * 0.012 + 3.1, 4) * 4.2 - 0.6;
  const d = Math.hypot(x, z);
  if (d > 118) h += Math.pow((d - 118) / 55, 2) * 16;
  const flat = smoothstep(CONFIG.mundo.radioAldea + 28, CONFIG.mundo.radioAldea - 18, d);
  h = lerp(h, 0.9, flat * 0.92);
  // Granja al este (x 175..225, z -35..35): terreno llano para sembrados
  const dg = Math.hypot((x - 200) / 1.4, z);
  if (dg < 60) {
    const fg = smoothstep(60, 34, dg);
    h = lerp(h, 0.7, fg);
  }
  const dr = Math.abs(x - RIVER.x(z));
  const chan = smoothstep(RIVER.mitadAncho, 7, dr);
  h = lerp(h, RIVER.fondo, chan);
  return h;
}

export function groundAt(x, z) {
  let h = heightAt(x, z);
  if (x > PUENTE.x0 && x < PUENTE.x1 && Math.abs(z) < PUENTE.zAncho + 0.5) {
    h = Math.max(h, bridgeDeckY(x));
  }
  const dc = Math.hypot(x - CASTILLO.cx, z - CASTILLO.cz);
  if (dc < CASTILLO.R) {
    const f = smoothstep(CASTILLO.R, CASTILLO.R * 0.55, dc);
    h = lerp(h, CASTILLO.y, f);
  }
  return h;
}
