// ============================================================
// audio.js — audio 100% procedural con Web Audio API:
// viento, río (por distancia), pájaros de día / grillos de
// noche, pasos según superficie, música de laúd
// (Karplus-Strong, pentatónica, con reverb Convolver),
// campanas de iglesia y chimes de interfaz. Tecla M silencia.
// ============================================================
import { clamp } from './utils.js';
import { RIVER } from './terrain.js';

export function createAudio() {
  let ctx = null;
  let master = null, musicGain = null, ambGain = null, fxGain = null;
  let started = false, muted = false;
  let volume = 0.8;

  // capas ambientales
  let windGain = null, riverGain = null;
  let birdTimer = 0, cricketTimer = 0, bellTimer = 0, musicTimer = 0;

  function noiseBuffer(seconds = 2) {
    const len = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02; // ruido rosado aproximado
      d[i] = last * 3.5;
    }
    return buf;
  }

  function makeReverb(seconds = 2.2, decay = 2.5) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = buf;
    return conv;
  }

  // ---------- laúd: cuerda Karplus-Strong ----------
  function pluck(freq, when, gain = 0.25, dur = 1.8) {
    const sr = ctx.sampleRate;
    const n = Math.max(2, Math.round(sr / freq));
    const len = Math.floor(sr * dur);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const ring = new Float32Array(n);
    for (let i = 0; i < n; i++) ring[i] = Math.random() * 2 - 1;
    let idx = 0, prev = 0;
    for (let i = 0; i < len; i++) {
      const cur = ring[idx];
      const next = ring[(idx + 1) % n];
      const v = (cur + next) * 0.5 * 0.996; // amortiguación
      ring[idx] = v;
      d[i] = cur;
      prev = cur; idx = (idx + 1) % n;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + dur);
    src.connect(g).connect(musicGain);
    src.start(when);
  }

  // escala pentatónica menor sobre Re (Hz)
  const PENTA = [146.83, 174.61, 196.0, 220.0, 261.63, 293.66, 349.23, 392.0, 440.0, 523.25];
  let phrase = [];
  function nextPhrase() {
    phrase = [];
    let deg = 2 + Math.floor(Math.random() * 3);
    const beats = 8;
    for (let b = 0; b < beats; b++) {
      if (Math.random() < 0.75) {
        deg = clamp(deg + (Math.floor(Math.random() * 5) - 2), 0, PENTA.length - 1);
        phrase.push({ t: b * 0.75, deg });
      }
    }
    // bordón grave al inicio
    phrase.unshift({ t: 0, deg: 0 });
  }

  // ---------- campana ----------
  function bell(when, base = 98) {
    for (const [mult, g] of [[1, 0.5], [2.02, 0.22], [2.98, 0.1], [4.2, 0.05]]) {
      const o = ctx.createOscillator();
      o.frequency.value = base * mult;
      const gg = ctx.createGain();
      gg.gain.setValueAtTime(g, when);
      gg.gain.exponentialRampToValueAtTime(0.0005, when + 4.5 / mult);
      o.connect(gg).connect(fxGain);
      o.start(when); o.stop(when + 5);
    }
  }

  // ---------- pájaro / grillo ----------
  function chirp(when) {
    const o = ctx.createOscillator();
    const f = 1800 + Math.random() * 1600;
    o.frequency.setValueAtTime(f, when);
    o.frequency.exponentialRampToValueAtTime(f * (0.7 + Math.random() * 0.7), when + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(0.06, when + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0005, when + 0.16);
    o.connect(g).connect(ambGain);
    o.start(when); o.stop(when + 0.2);
  }
  function cricket(when) {
    for (let i = 0; i < 3; i++) {
      const t = when + i * 0.07;
      const o = ctx.createOscillator();
      o.frequency.value = 4200 + Math.random() * 300;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.028, t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.05);
      o.connect(g).connect(ambGain);
      o.start(t); o.stop(t + 0.06);
    }
  }

  // ---------- pasos (disparado por controls) ----------
  let stepBuf = null;
  function footstep(surface, moving = 1) {
    if (!ctx || muted) return;
    const when = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = stepBuf;
    src.playbackRate.value = 0.9 + Math.random() * 0.25;
    const filt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    if (surface === 'piedra') {
      filt.type = 'bandpass'; filt.frequency.value = 900; filt.Q.value = 1.2;
      g.gain.setValueAtTime(0.16 * moving, when);
    } else if (surface === 'madera') {
      filt.type = 'bandpass'; filt.frequency.value = 500; filt.Q.value = 2;
      g.gain.setValueAtTime(0.18 * moving, when);
    } else if (surface === 'agua') {
      filt.type = 'lowpass'; filt.frequency.value = 1400;
      g.gain.setValueAtTime(0.12 * moving, when);
    } else { // hierba/tierra
      filt.type = 'lowpass'; filt.frequency.value = 700;
      g.gain.setValueAtTime(0.09 * moving, when);
    }
    g.gain.exponentialRampToValueAtTime(0.0005, when + 0.09);
    src.connect(filt).connect(g).connect(fxGain);
    src.start(when, Math.random());
    src.stop(when + 0.12);
  }

  // ---------- chime UI ----------
  function uiChime(up = true) {
    if (!ctx) return;
    const when = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(up ? 660 : 520, when);
    o.frequency.exponentialRampToValueAtTime(up ? 990 : 390, when + 0.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.08, when);
    g.gain.exponentialRampToValueAtTime(0.0005, when + 0.25);
    o.connect(g).connect(fxGain);
    o.start(when); o.stop(when + 0.3);
  }

  // ---------- inicio (requiere gesto del usuario) ----------
  function start() {
    if (started) { if (ctx.state === 'suspended') ctx.resume(); return; }
    started = true;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted ? 0 : volume;
    master.connect(ctx.destination);
    ambGain = ctx.createGain(); ambGain.gain.value = 1; ambGain.connect(master);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.5; musicGain.connect(master);
    fxGain = ctx.createGain(); fxGain.gain.value = 0.9; fxGain.connect(master);

    stepBuf = noiseBuffer(0.5);
    const reverb = makeReverb();
    const reverbGain = ctx.createGain(); reverbGain.gain.value = 0.35;
    musicGain.connect(reverb); reverb.connect(reverbGain); reverbGain.connect(master);

    // viento: ruido + bandpass con LFO
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer(4); windSrc.loop = true;
    const windFilt = ctx.createBiquadFilter();
    windFilt.type = 'bandpass'; windFilt.frequency.value = 300; windFilt.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0.05;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lfoG = ctx.createGain(); lfoG.gain.value = 140;
    lfo.connect(lfoG).connect(windFilt.frequency);
    windSrc.connect(windFilt).connect(windGain).connect(ambGain);
    windSrc.start(); lfo.start();

    // río: ruido + lowpass (ganancia por distancia en update)
    const rivSrc = ctx.createBufferSource();
    rivSrc.buffer = noiseBuffer(3); rivSrc.loop = true;
    const rivFilt = ctx.createBiquadFilter();
    rivFilt.type = 'lowpass'; rivFilt.frequency.value = 900;
    riverGain = ctx.createGain(); riverGain.gain.value = 0;
    rivSrc.connect(rivFilt).connect(riverGain).connect(ambGain);
    rivSrc.start();

    nextPhrase();
  }

  // ---------- bucle ----------
  function splash() {
    if (!ctx || muted) return;
    const when = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(0.5);
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass'; filt.frequency.value = 800 + Math.random() * 500; filt.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, when);
    g.gain.exponentialRampToValueAtTime(0.0005, when + 0.35);
    src.connect(filt).connect(g).connect(fxGain);
    src.start(when);
    src.stop(when + 0.4);
  }

  function update(dt, t, playerPos, isNight, onGround, speed, inWater = false) {
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // volumen del río según distancia a la línea del río
    const dr = Math.abs(playerPos.x - RIVER.x(playerPos.z));
    riverGain.gain.value = clamp(1 - dr / 55, 0, 1) ** 2 * 0.35;
    windGain.gain.value = 0.03 + 0.04 * (0.5 + 0.5 * Math.sin(t * 0.21));

    // fauna sonora
    birdTimer -= dt;
    if (!isNight && birdTimer <= 0) {
      chirp(now); if (Math.random() < 0.4) chirp(now + 0.22);
      birdTimer = 1.5 + Math.random() * 5;
    }
    cricketTimer -= dt;
    if (isNight && cricketTimer <= 0) {
      cricket(now);
      cricketTimer = 0.4 + Math.random() * 1.4;
    }
    // campanas de iglesia ocasionales
    bellTimer -= dt;
    if (bellTimer <= 0) { bell(now); bellTimer = 55 + Math.random() * 50; }

    // música: frases cada ~7 s con pausas
    musicTimer -= dt;
    if (musicTimer <= 0) {
      musicTimer = 7.5;
      if (Math.random() < 0.85) {
        for (const p of phrase) pluck(PENTA[p.deg], now + p.t + 0.1, 0.16 + Math.random() * 0.08, 2.2);
        nextPhrase();
      }
    }

    // pasos de agua al nadar
    if (inWater && speed > 0.5) {
      update._swimAcc = (update._swimAcc || 0) + speed * dt;
      if (update._swimAcc > 1.4) {
        update._swimAcc = 0;
        splash();
      }
    }

    // pasos
    if (onGround && speed > 1) {
      update._stepAcc = (update._stepAcc || 0) + speed * dt;
      const stride = 2.2;
      if (update._stepAcc > stride) {
        update._stepAcc = 0;
        let surface = 'hierba';
        // superficies: piedra en pueblo/plaza, madera en puentes, agua junto al río
        const d = Math.hypot(playerPos.x, playerPos.z);
        if (Math.abs(playerPos.x - 130) < 27 && Math.abs(playerPos.z) < 4.5) surface = 'madera';
        else if (d < 26) surface = 'piedra';
        else if (dr < 30) surface = 'agua';
        footstep(surface, clamp(speed / 8, 0.3, 1));
      }
    }
  }

  function setMuted(m) {
    muted = m;
    if (master) master.gain.linearRampToValueAtTime(m ? 0 : volume, ctx.currentTime + 0.1);
    return muted;
  }
  function setVolume(v) {
    volume = clamp(v, 0, 1);
    if (master && !muted) master.gain.value = volume;
  }

  return { start, update, footstep, splash, uiChime, setMuted, setVolume, get muted() { return muted; }, get ready() { return started; } };
}