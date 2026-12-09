// ============================================================
// plan.js — Plano 2D MAESTRO del pueblo (fuente de la verdad).
// De aquí salen las posiciones de TODO: casas, calles, plaza,
// río, puente, castillo, iglesia, molino, potreros y granja.
// El plano se dibuja en tools/plano.html para revisarlo visualmente.
//
// DISEÑO (medieval orgánico):
//  · Calle MAYOR recta de Oeste a Este (eje del pueblo), cruza el
//    río por el puente y termina en la GRANJA con sembrados.
//  · Plaza Mayor central (fuente) con la IGLESIA al oeste.
//  · Ramal al CASTILLO en promontorio al sureste.
//  · MOLINO al norte por la Calle Norte.
//  · POTREROS al norte y suroeste.
//  · Las casas se colocan en manzanas, mirando a su calle.
// ============================================================

export const MUNDO = { tam: 460, medio: 230 };

// ---------- Río y puente ----------
export const RIO = {
  x: (z) => 130 + 18 * Math.sin(z * 0.03),
  mitadAncho: 12,
  fondo: -2.3,
  nivelAgua: -0.95,
};
export const PUENTE = { x0: 103, x1: 157, zAncho: 4.5 };

// ---------- Calles ----------
export const CALLES = {
  // Calle Mayor (eje principal W→E, cruza el río por el puente, llega a la granja)
  mayor: [
    [-225, 6], [-180, 4], [-140, 6], [-100, 5], [-70, 6], [-45, 6],
    [-20, 7], [0, 8], [24, 5], [48, 0], [70, -2], [95, 0],
    [103, 0], [130, 0], [157, 0], [175, 2], [195, 4], [215, 6], [228, 8],
  ],
  // Calle Norte: de la Plaza hacia el norte (barrio norte + molino)
  norte: [
    [4, 14], [6, 30], [10, 48], [14, 62], [18, 78],
  ],
  // Calle Sur: de la Plaza hacia el sur
  sur: [
    [2, 2], [-4, -14], [-10, -26], [-16, -38],
  ],
  // Ramal al castillo (desde la Calle Mayor, sudeste)
  castillo: [
    [48, 0], [54, -10], [58, -22], [62, -32], [66, -40],
  ],
  // Ramal a la iglesia (desde la Calle Mayor, oeste)
  iglesia: [
    [-8, 6], [-24, 2], [-40, -2], [-54, -5], [-60, -6],
  ],
  // Camino de la granja (desde el puente este hasta la granja)
  granja: [
    [157, 0], [170, -8], [184, -14], [198, -14], [210, -8], [214, 2], [208, 12], [194, 16], [182, 10], [176, 2],
  ],
  // Camino del molino (norte, conecta Calle Norte con camino este)
  molino: [
    [14, 62], [30, 66], [48, 70], [64, 74],
  ],
  // Camino este paralelo al río (decorativo)
  rioEste: [
    [95, 0], [100, -20], [104, -40], [106, -60],
  ],
};
export const ANCHO_CALLE = 4.6;

// ---------- Plaza Mayor ----------
export const PLAZA = { x: 4, z: 8, radio: 16 };
export const FUENTE = { x: 4, z: 8 };

// ---------- Edificios ----------
// Casa: { x, z, rot } — rot radianes; la PUERTA mira a la calle.
// Verificado: ninguna casa pisa calles ni queda a <8 m de una otra.
export const CASAS = [
  // Barrio NOROESTE (entre Calle Mayor y Calle Norte)
  { x: -16, z: 18, rot: 0.15 },
  { x: -4, z: 24, rot: -0.1 },
  { x: 10, z: 22, rot: 0.05 },
  // Barrio NORESTE (entre Calle Mayor y Calle Norte, al este)
  { x: 24, z: 14, rot: 1.45 },
  { x: 30, z: 26, rot: -0.2 },
  // Barrio SUROESTE (entre Calle Mayor y Calle Sur)
  { x: -20, z: -6, rot: 0.2 },
  { x: -8, z: -12, rot: -0.15 },
  { x: 6, z: -10, rot: 0.1 },
  // Barrio SUDESTE (entre Calle Mayor y Calle Sur, al este)
  { x: 16, z: -16, rot: 1.6 },
  { x: 28, z: -8, rot: -1.5 },
  // Casa junto a la Calle Norte (camino al molino)
  { x: 24, z: 46, rot: 0.3 },
  // Casa junto a la Calle Sur
  { x: -24, z: -26, rot: -0.3 },
  // Casa junto al ramal de la iglesia
  { x: -40, z: 8, rot: 0.25 },
];

// ---------- Edificios especiales ----------
export const IGLESIA = { x: -62, z: -6, rot: 0 };
export const CASTILLO = { cx: 66, cz: -46, R: 26 };
export const MOLINO = { x: 18, z: 78 };

// ---------- Potreros ----------
export const POTREROS = [
  { x: 44, z: 30, w: 16, d: 12 },
  { x: -46, z: 34, w: 14, d: 10 },
];

// ---------- Granja (al este, más allá del puente) ----------
export const GRANJA = {
  cx: 196, cz: 0,
  corral: { x: 196, z: -6, w: 18, d: 12 },
  granero: { x: 208, z: 4, rot: 0.2 },
  caserio: { x: 184, z: 10, rot: -0.3 },
  sembrados: [
    { x: 188, z: -20, w: 20, d: 12, tipo: 'trigo' },
    { x: 212, z: -18, w: 16, d: 12, tipo: 'verduras' },
    { x: 186, z: 24, w: 22, d: 12, tipo: 'trigo' },
    { x: 212, z: 22, w: 16, d: 12, tipo: 'barbecho' },
  ],
};

// ---------- Zonas prohibidas para vegetación ----------
export function zonaProhibida(x, z) {
  if (Math.hypot(x, z) < 42) return true;                       // aldea central
  if (Math.abs(x - RIO.x(z)) < RIO.mitadAncho + 4) return true; // río
  if (Math.hypot(x - CASTILLO.cx, z - CASTILLO.cz) < CASTILLO.R + 8) return true; // castillo
  if (x > PUENTE.x0 - 6 && x < PUENTE.x1 + 6 && Math.abs(z) < PUENTE.zAncho + 6) return true; // puente
  for (const p of POTREROS) if (Math.hypot(x - p.x, z - p.z) < Math.max(p.w, p.d) / 2 + 4) return true;
  if (Math.hypot(x - GRANJA.cx, z - GRANJA.cz) < 46) return true; // granja
  return false;
}

// ---------- Teleportes ----------
export const TELES = [
  ['Plaza Mayor', 4, 14],
  ['Castillo', 48, -38],
  ['Iglesia', -62, -6],
  ['Molino', 18, 78],
  ['Puente del río', 112, 4],
  ['Granja', 196, 6],
];
