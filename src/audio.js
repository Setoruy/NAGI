/**
 * Música de fondo, sintetizada en vivo.
 *
 * No hay archivo de audio: un MP3 decente son cientos de kilobytes, más que
 * todo el juego junto, y este proyecto se sostiene sobre cargar rápido. En vez
 * de eso, unos osciladores tocan una progresión lenta que no se repite igual
 * dos veces, porque el arpegio elige notas al azar dentro del acorde.
 *
 * Se construye recién con el primer gesto del jugador: los navegadores no dejan
 * sonar nada antes, y con razón.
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

// La menor, lento y sin tensión. La música de un juego que dura horas tiene que
// poder ignorarse: cualquier melodía con carácter cansa a la tercera vuelta.
const PROGRESSION = [
  { bass: 45, chord: [57, 60, 64, 67], arp: [69, 72, 76, 79, 84] }, // Am7
  { bass: 41, chord: [53, 57, 60, 64], arp: [65, 69, 72, 76, 81] }, // Fmaj7
  { bass: 48, chord: [55, 60, 64, 67], arp: [67, 72, 76, 79, 84] }, // Cmaj7
  { bass: 43, chord: [55, 59, 62, 67], arp: [67, 71, 74, 79, 83] }, // G6
];

const CHORD_SECONDS = 6;
const ARP_SECONDS = 0.75;
const LOOKAHEAD = 0.5;

export class Music {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.running = false;
    this.timer = null;
    this.chordIndex = 0;
    this.nextChordAt = 0;
    this.nextArpAt = 0;
  }

  /** Debe llamarse desde un gesto del usuario (clic, toque o tecla). */
  start() {
    if (this.running || !this.enabled) return;

    if (this.ctx === null) {
      this.ctx = ensureContext();
      if (this.ctx === null) return; // navegador sin Web Audio: el juego sigue, mudo

      this.master = this.ctx.createGain();
      this.master.gain.value = 0.0001;

      // Techo suave: sin esto, un arpegio que cae encima del pad puede saturar.
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.ratio.value = 6;

      this.master.connect(limiter);
      limiter.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') this.ctx.resume();

    this.running = true;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
    this.master.gain.exponentialRampToValueAtTime(0.5, now + 2.5);

    this.nextChordAt = now + 0.1;
    this.nextArpAt = now + 1.2;
    this.timer = setInterval(() => this._schedule(), 120);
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
    this.master.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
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
   * Programa por adelantado todo lo que empieza en el próximo medio segundo.
   *
   * El reloj de JavaScript no sirve para música: un setInterval se desvía y se
   * oye. Se usa el reloj del audio, que es exacto, y este bucle solo corre por
   * delante dejando eventos agendados.
   */
  _schedule() {
    if (!this.running) return;
    const now = this.ctx.currentTime;

    while (this.nextChordAt < now + LOOKAHEAD) {
      const step = PROGRESSION[this.chordIndex % PROGRESSION.length];
      this._playPad(step, this.nextChordAt);
      this._playBass(step, this.nextChordAt);
      this.chordIndex++;
      this.nextChordAt += CHORD_SECONDS;
    }

    while (this.nextArpAt < now + LOOKAHEAD) {
      // No en todos los tiempos: los silencios son lo que la vuelve ambiente
      // en vez de una melodía que exige atención.
      if (Math.random() < 0.55) {
        const step = PROGRESSION[(this.chordIndex + 3) % PROGRESSION.length];
        const note = step.arp[Math.floor(Math.random() * step.arp.length)];
        this._playPluck(midiToFreq(note), this.nextArpAt);
      }
      this.nextArpAt += ARP_SECONDS;
    }
  }

  _playPad(step, at) {
    const dur = CHORD_SECONDS + 1.5;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.connect(this.master);

    for (const note of step.chord) {
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.055, at + 2);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      gain.connect(filter);

      // Dos osciladores levemente desafinados por nota: un tono puro suena a
      // pitido de electrodoméstico, y el batido entre ambos lo vuelve cálido.
      for (const cents of [-4, 4]) {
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

  _playBass(step, at) {
    const dur = CHORD_SECONDS + 0.5;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.07, at + 1);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    gain.connect(this.master);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = midiToFreq(step.bass);
    osc.connect(gain);
    osc.start(at);
    osc.stop(at + dur + 0.1);
  }

  _playPluck(freq, at) {
    const dur = 1.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.05, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2600, at);
    filter.frequency.exponentialRampToValueAtTime(700, at + dur);

    gain.connect(filter);
    filter.connect(this.master);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    osc.connect(gain);
    osc.start(at);
    osc.stop(at + dur + 0.1);
  }
}
