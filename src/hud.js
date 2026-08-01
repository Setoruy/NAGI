import { formatScore } from './utils.js';

const BOARD_ROWS = 10;

/**
 * Marcador, tabla de posiciones y avisos.
 *
 * Es DOM y no canvas a propósito: el texto queda nítido en cualquier pantalla y
 * lo maneja el navegador. Se refresca 6 veces por segundo, no 60 — nadie lee un
 * número que cambia 60 veces por segundo, y tocar el DOM cada cuadro cuesta.
 */
export class Hud {
  constructor(root) {
    this.root = root;
    this.scoreEl = root.querySelector('#hud-score');
    this.bestEl = root.querySelector('#hud-best');
    this.killsEl = root.querySelector('#hud-kills');
    this.rankEl = root.querySelector('#hud-rank');
    this.boardEl = root.querySelector('#hud-board');
    this.feedEl = root.querySelector('#hud-feed');

    this.rows = [];
    for (let i = 0; i < BOARD_ROWS; i++) {
      const row = document.createElement('li');
      row.className = 'board-row';
      row.innerHTML =
        '<span class="board-pos"></span><span class="board-name"></span><span class="board-score"></span>';
      this.boardEl.appendChild(row);
      this.rows.push({
        el: row,
        pos: row.querySelector('.board-pos'),
        name: row.querySelector('.board-name'),
        score: row.querySelector('.board-score'),
        cache: '',
      });
    }

    this._accum = 0;
    this._lastScore = -1;
    this._lastKills = -1;
  }

  setBest(best) {
    this.bestEl.textContent = formatScore(best);
  }

  update(world, dt) {
    this._accum += dt;
    if (this._accum < 1 / 6) return;
    this._accum = 0;

    const player = world.player;
    // En línea puede no haber jugador todavía: el roster llega un instante
    // después de conectar, y el primer cuadro se dibuja antes que él.
    if (!player) return;
    const score = player.alive ? player.mass : this._lastScore;

    if (score !== this._lastScore) {
      this._lastScore = score;
      this.scoreEl.textContent = formatScore(score);
    }

    if (player.kills !== this._lastKills) {
      this._lastKills = player.kills;
      this.killsEl.textContent = player.kills;
    }

    this.rankEl.textContent = world.playerRank > 0 ? '#' + world.playerRank : '—';

    const board = world.leaderboard;
    for (let i = 0; i < BOARD_ROWS; i++) {
      const row = this.rows[i];
      const s = board[i];

      if (s === undefined) {
        if (row.cache !== '') {
          row.cache = '';
          row.el.style.display = 'none';
        }
        continue;
      }

      const key = `${s.id}|${Math.floor(s.mass)}`;
      if (key === row.cache) continue;
      row.cache = key;

      row.el.style.display = '';
      row.el.classList.toggle('is-player', s.isPlayer);
      row.pos.textContent = i + 1;
      row.name.textContent = s.name;
      row.score.textContent = formatScore(s.mass);
    }
  }

  /** Aviso breve arriba al centro. Se usa para matar y ser matado. */
  notify(text, tone) {
    const el = document.createElement('div');
    el.className = 'feed-item' + (tone ? ' feed-' + tone : '');
    el.textContent = text;
    this.feedEl.appendChild(el);

    setTimeout(() => el.classList.add('is-out'), 1600);
    setTimeout(() => el.remove(), 2200);

    while (this.feedEl.children.length > 4) {
      this.feedEl.firstChild.remove();
    }
  }

  reset() {
    // Alto a propósito: fuerza que el primer refresco ocurra en el cuadro
    // siguiente en vez de dejar el marcador en cero durante un sexto de segundo.
    this._accum = 999;
    this._lastScore = -1;
    this._lastKills = -1;
    this.scoreEl.textContent = '0';
    this.killsEl.textContent = '0';
    this.rankEl.textContent = '—';
    this.feedEl.innerHTML = '';
    for (const row of this.rows) row.cache = '';
  }
}
