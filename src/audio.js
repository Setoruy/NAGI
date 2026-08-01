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
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return; // navegador sin Web Audio: el juego sigue, mudo
      try {
        this.ctx = new Ctx();
      } catch (_) {
        return;
      }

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
