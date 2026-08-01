/**
 * Música y efectos, sintetizados en vivo.
 *
 * No hay archivo de audio: un MP3 decente son cientos de kilobytes, más que todo
 * el juego junto, y este proyecto se sostiene sobre cargar rápido. Aquí unos
 * osciladores tocan una melodía escrita nota por nota.
 *
 * Todo se construye recién con el primer gesto del jugador: los navegadores no
 * dejan sonar nada antes, y con razón.
 */

const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * Un solo AudioContext para música y efectos.
 *
 * Los navegadores limitan cuántos contextos puede abrir una página, y además
 * compartirlo deja que el botón de silencio corte todo de una vez. Se crea
 * perezosamente, y solo desde un gesto del jugador: antes de eso el navegador
 * no deja sonar nada, con razón.
 */
let sharedCtx = null;

function ensureContext() {
  if (sharedCtx !== null) return sharedCtx;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null; // navegador sin Web Audio: el juego sigue, mudo
  try {
    sharedCtx = new Ctx();
  } catch (_) {
    sharedCtx = null;
  }
  return sharedCtx;
}

/**
 * Efectos de sonido.
 *
 * También sintetizados: son unas pocas líneas de osciladores contra dos archivos
 * más que descargar.
 */
export class Sfx {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.bus = null;
    this.noise = null;
    this._lastEatAt = 0;
  }

  _prepare() {
    if (!this.enabled) return false;
    if (this.ctx === null) {
      this.ctx = ensureContext();
      if (this.ctx === null) return false;
      this.bus = this.ctx.createGain();
      this.bus.gain.value = 1;
      this.bus.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') return false;
    return true;
  }

  /**
   * Al comer. El mismo sonido para una bolita chica que para una grande.
   *
   * Con el imán activo, una serpiente grande se traga decenas de pellets por
   * segundo: sin este intervalo mínimo el efecto se vuelve una ametralladora y
   * hay que apagar el sonido a los diez segundos.
   */
  eat() {
    if (!this._prepare()) return;
    const t = this.ctx.currentTime;
    if (t - this._lastEatAt < 0.055) return;
    this._lastEatAt = t;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.1, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2600;

    gain.connect(filter);
    filter.connect(this.bus);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(540, t);
    osc.frequency.exponentialRampToValueAtTime(910, t + 0.055);
    osc.connect(gain);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  /** Al morir: golpe grave con ruido, que corta el momento en seco. */
  death() {
    if (!this._prepare()) return;
    const t = this.ctx.currentTime;

    // Ruido filtrado: el "choque".
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer();

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.setValueAtTime(2000, t);
    noiseFilter.frequency.exponentialRampToValueAtTime(180, t + 0.55);

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.3, t + 0.015);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);

    src.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.bus);
    src.start(t);
    src.stop(t + 0.7);

    // Tono que cae: le da el peso de "se acabó".
    const toneGain = this.ctx.createGain();
    toneGain.gain.setValueAtTime(0.0001, t);
    toneGain.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
    toneGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);

    const toneFilter = this.ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.value = 800;

    toneGain.connect(toneFilter);
    toneFilter.connect(this.bus);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(200, t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.6);
    osc.connect(toneGain);
    osc.start(t);
    osc.stop(t + 0.75);
  }

  /** Cuando el que muere es otro por tu culpa: corto y satisfactorio. */
  kill() {
    if (!this._prepare()) return;
    const t = this.ctx.currentTime;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1100;

    gain.connect(filter);
    filter.connect(this.bus);

    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(320, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.16);
    osc.connect(gain);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  /** El ruido se genera una sola vez y se reutiliza. */
  _noiseBuffer() {
    if (this.noise !== null) return this.noise;
    const len = Math.floor(this.ctx.sampleRate * 0.7);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;
    return buf;
  }
}

/**
 * Do mayor, con una melodía de verdad.
 *
 * La primera versión era La menor y sonaba triste. El cambio no es solo de tono:
 * antes el arpegio elegía notas al azar dentro del acorde, y algo aleatorio nunca
 * se te queda. Lo pegadizo es un motivo que se reconoce y vuelve.
 *
 * Son ocho compases: cuatro con la frase y cuatro con su respuesta, más aguda.
 * La misma figura se transporta a cada acorde, que es el truco más viejo para que
 * una melodía se cante sola.
 *
 * Aun así tiene que poder ignorarse: alguien va a tener esto sonando media hora.
 * Por eso la melodía va suave frente al colchón, y hay silencios en cada compás.
 */

const BPM = 112;
const BEAT = 60 / BPM;
const STEP = BEAT / 2; // corcheas
const STEPS_PER_BAR = 8;
const LOOKAHEAD = 0.4;

// null = silencio. Sin ellos la melodía atropella y cansa a la segunda vuelta.
const BARS = [
  { bass: 48, chord: [64, 67, 72], melody: [76, 79, 84, null, 79, null, 76, null] }, // Do
  { bass: 43, chord: [62, 67, 71], melody: [74, 79, 83, null, 79, null, 74, null] }, // Sol
  { bass: 45, chord: [64, 69, 72], melody: [72, 76, 81, null, 76, null, 72, null] }, // Lam
  { bass: 41, chord: [65, 69, 72], melody: [69, 72, 77, null, 72, null, 74, null] }, // Fa
  { bass: 48, chord: [64, 67, 72], melody: [76, 79, 84, 88, 84, null, 79, null] },   // Do, la respuesta
  { bass: 43, chord: [62, 67, 71], melody: [83, 79, 74, null, 79, 83, null, 86] },   // Sol
  { bass: 45, chord: [64, 69, 72], melody: [81, 76, 72, null, 76, 81, null, 84] },   // Lam
  { bass: 41, chord: [65, 69, 72], melody: [77, 74, 72, null, 74, 77, 79, null] },   // Fa
];

const BAR_SECONDS = STEPS_PER_BAR * STEP;

// Volumen de la música. Si molesta, este es el número a bajar y no hay otro.
const MUSIC_LEVEL = 0.72;

export class Music {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.running = false;
    this.timer = null;
    this.step = 0;
    this.nextStepAt = 0;
    this.tickNoise = null;
  }

  /** Debe llamarse desde un gesto del usuario (clic, toque o tecla). */
  start() {
    if (this.running || !this.enabled) return;

    if (this.ctx === null) {
      this.ctx = ensureContext();
      if (this.ctx === null) return; // navegador sin Web Audio: el juego sigue, mudo

      this.master = this.ctx.createGain();
      this.master.gain.value = 0.0001;

      // Techo suave: sin esto, la melodía cayendo encima del colchón satura.
      // El umbral es alto a propósito — solo debe actuar en los picos, no
      // aplastar la pieza entera y dejarla sin relieve.
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.ratio.value = 4;

      this.master.connect(limiter);
      limiter.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') this.ctx.resume();

    this.running = true;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
    this.master.gain.exponentialRampToValueAtTime(MUSIC_LEVEL, now + 1.6);

    // Arranca al principio de la frase: entrar por la mitad suena a error.
    this.step = 0;
    this.nextStepAt = now + 0.12;
    this.timer = setInterval(() => this._schedule(), 90);
    this._schedule();
  }

  stop() {
    if (!this.running || this.ctx === null) return;
    this.running = false;
    clearInterval(this.timer);
    this.timer = null;

    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
    this.master.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
  }

  setEnabled(on) {
    this.enabled = on;
    if (on) this.start();
    else this.stop();
  }

  /** Para cuando la pestaña se va a segundo plano. */
  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
  }

  resume() {
    if (this.enabled && this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  /**
   * Programa por adelantado todo lo que empieza en los próximos 400 ms.
   *
   * El reloj de JavaScript no sirve para música: un setInterval se desvía y con
   * una melodía rítmica eso se oye como si el tema cojeara. Se usa el reloj del
   * audio, que es exacto, y este bucle solo corre por delante dejando eventos
   * agendados.
   */
  _schedule() {
    if (!this.running) return;
    const now = this.ctx.currentTime;

    while (this.nextStepAt < now + LOOKAHEAD) {
      const bar = BARS[Math.floor(this.step / STEPS_PER_BAR) % BARS.length];
      const s = this.step % STEPS_PER_BAR;
      const at = this.nextStepAt;

      if (s === 0) {
        this._playPad(bar.chord, at);
        this._playBass(bar.bass, at, 0.075);
      }
      // La quinta a mitad de compás: es lo que le da rebote en vez de peso muerto.
      if (s === 4) this._playBass(bar.bass + 7, at, 0.055);

      // Contratiempo muy suave. No es una batería: es lo mínimo para que el
      // tema camine en vez de flotar.
      if (s === 2 || s === 6) this._playTick(at);

      const note = bar.melody[s];
      if (note !== null && note !== undefined) this._playLead(note, at);

      this.step++;
      this.nextStepAt += STEP;
    }
  }

  _playPad(chord, at) {
    const dur = BAR_SECONDS + 0.5;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1400;
    filter.connect(this.master);

    for (const note of chord) {
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.038, at + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      gain.connect(filter);

      // Dos osciladores levemente desafinados: un tono puro suena a pitido de
      // electrodoméstico, y el batido entre ambos lo vuelve cálido.
      for (const cents of [-5, 5]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = midiToFreq(note);
        osc.detune.value = cents;
        osc.connect(gain);
        osc.start(at);
        osc.stop(at + dur + 0.1);
      }
    }
  }

  /** La melodía. Ataque corto y brillo que se apaga: suena a campanita, no a órgano. */
  _playLead(note, at) {
    const dur = 0.65;
    const freq = midiToFreq(note);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.085, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(4200, at);
    filter.frequency.exponentialRampToValueAtTime(1200, at + dur);

    gain.connect(filter);
    filter.connect(this.master);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    osc.connect(gain);
    osc.start(at);
    osc.stop(at + dur + 0.05);

    // Una octava arriba, muy floja: le da el brillo que hace que se distinga
    // del colchón sin tener que subirle el volumen.
    const shimmerGain = this.ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.0001, at);
    shimmerGain.gain.exponentialRampToValueAtTime(0.022, at + 0.01);
    shimmerGain.gain.exponentialRampToValueAtTime(0.0001, at + dur * 0.55);
    shimmerGain.connect(this.master);

    const shimmer = this.ctx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.value = freq * 2;
    shimmer.connect(shimmerGain);
    shimmer.start(at);
    shimmer.stop(at + dur);
  }

  _playBass(note, at, level) {
    const dur = 0.55;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;

    gain.connect(filter);
    filter.connect(this.master);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = midiToFreq(note);
    osc.connect(gain);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  _playTick(at) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._tickBuffer();

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 5200;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.02, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(at);
    src.stop(at + 0.09);
  }

  _tickBuffer() {
    if (this.tickNoise !== null) return this.tickNoise;
    const len = Math.floor(this.ctx.sampleRate * 0.09);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.tickNoise = buf;
    return buf;
  }
}
