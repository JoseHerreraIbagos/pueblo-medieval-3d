// ============================================================
// config.js — todos los números mágicos y rutas del mundo
// ============================================================

export const CONFIG = {
  mundo: {
    tam: 340,            // lado del terreno (m)
    segmentos: 150,      // resolución del terreno
    radioAldea: 95,      // radio aplanado del pueblo
    nivelAgua: -0.95,
  },
  jugador: {
    alturaOjos: 1.7,
    velocidad: 6.5,
    velocidadCorrer: 12,
    salto: 8.5,
    gravedad: -22,
    sensRaton: 0.0022,
  },
  tiempo: {
    duracionDia: 240,    // segundos de un día completo
    inicio: 0.30,        // 0=medianoche, 0.25=amanecer, 0.5=mediodía, 0.75=atardecer
  },
  camaras: {
    fov: 70,
    near: 0.1,
    far: 900,
  },
  calidad: {
    sombras: true,
    tamanoSombra: 2048,  // la RX 9070 XT lo aguanta: más definición de sombras
    pixelRatio: Math.min(window.devicePixelRatio || 1, 1.25),  // reducido de 1.5 -> 1.25
    particulas: 1.0,
  },
  benchmark: {
    duracion: 60,        // segundos del recorrido de prueba
  },
  puertos: { servidor: 8123 },
};

// Texturas CC0 descargadas de Poly Haven (assets/textures)
export const TEX = {
  hierba:    'leafy_grass',
  camino:    'stony_dirt_path',
  empedrado: 'cobblestone_floor_02',
  paja:      'thatch_roof_angled',
  madera:    'medieval_wood',
  tablones:  'brown_planks_03',
  yeso:      'clay_plaster',
  piedra:    'old_stone_wall',
  ladrillo:  'castle_brick_01',
  teja:      'roof_tiles_14',
  puerta:    'wooden_gate',
  musgo:     'mossy_cobblestone',
  junco:     'reed_roof_04',
  barril:    'wooden_barrel',
};

export const COLOR = {
  nieblaDia:   0xbcd4e6,
  nieblaNoche: 0x0a1220,
  cieloDiaArriba:   0x3f74c9,
  cieloDiaAbajo:    0xcfe4f2,
  cieloNocheArriba: 0x050a18,
  cieloNocheAbajo:  0x101c33,
  cieloAtardecerArriba: 0x2c3e6e,
  cieloAtardecerAbajo:  0xe8945a,
  solDia:   0xfff2d8,
  solNoche: 0x8aa4d8,
  agua:     0x2e6f8e,
};

// Waypoints de teleporte: [nombre, x, z, yaw]
export const TELES = [
  ['Plaza central', 6, 14, Math.PI],
  ['Castillo', 48, -38, Math.PI * 1.25],
  ['Iglesia', -62, -6, Math.PI * 0.5],
  ['Molino', 18, 78, Math.PI],
  ['Mirador río', 128, 8, -Math.PI * 0.5],
];