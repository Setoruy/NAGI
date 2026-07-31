/**
 * El rastro que deja la cabeza al avanzar. El cuerpo no se guarda: se *muestrea*
 * de este rastro cada cuadro, tomando un punto cada cierta distancia.
 *
 * Es un buffer circular sobre Float32Array a propósito. Un array normal con
 * unshift/pop copiaría cientos de elementos por serpiente por cuadro y generaría
 * basura constante para el recolector, que es lo que produce los tirones.
 */
export class Trail {
  constructor(capacity) {
    this.cap = capacity;
    this.px = new Float32Array(capacity);
    this.py = new Float32Array(capacity);
    this.count = 0;
    this.head = 0;
  }

  /** Arranca el rastro como una línea recta hacia atrás, para que la serpiente
   *  nazca con cuerpo en vez de aparecer como un punto y estirarse. */
  resetLine(x, y, angle, length, step) {
    this.count = 0;
    this.head = 0;
    const dx = -Math.cos(angle) * step;
    const dy = -Math.sin(angle) * step;
    const points = Math.min(this.cap, Math.ceil(length / step) + 2);
    for (let i = points - 1; i >= 0; i--) {
      this.push(x + dx * i, y + dy * i);
    }
  }

  push(x, y) {
    if (this.count > 0) this.head = (this.head + 1) % this.cap;
    this.px[this.head] = x;
    this.py[this.head] = y;
    if (this.count < this.cap) this.count++;
  }

  /** i = 0 es el punto más nuevo. */
  xAt(i) {
    return this.px[(this.head - i + this.cap) % this.cap];
  }

  yAt(i) {
    return this.py[(this.head - i + this.cap) % this.cap];
  }

  /**
   * Recorre el rastro desde (headX, headY) hacia la cola y escribe en `out` una
   * posición cada `spacing` unidades, hasta agotar `maxLength`.
   *
   * Empieza en la cabeza real y no en el último punto guardado, porque entre uno
   * y otro hay hasta una separación de rastro de diferencia y se vería un hueco
   * entre la cabeza y el cuerpo.
   *
   * Reutiliza los objetos que ya estén en `out` en vez de crear nuevos, y
   * devuelve cuántos escribió. El llamador debe usar ese número, no `out.length`.
   */
  sampleInto(out, spacing, maxLength, headX, headY) {
    let n = 0;
    const emit = (x, y) => {
      let p = out[n];
      if (p === undefined) {
        p = { x: 0, y: 0 };
        out[n] = p;
      }
      p.x = x;
      p.y = y;
      n++;
    };

    if (this.count === 0 || spacing <= 0) return 0;

    let ax = headX;
    let ay = headY;
    emit(ax, ay);

    let traveled = 0;
    let nextMark = spacing;

    for (let i = 0; i < this.count && nextMark <= maxLength; i++) {
      const bx = this.xAt(i);
      const by = this.yAt(i);
      const dx = bx - ax;
      const dy = by - ay;
      const segLen = Math.sqrt(dx * dx + dy * dy);

      if (segLen > 1e-6) {
        while (nextMark <= traveled + segLen && nextMark <= maxLength) {
          const t = (nextMark - traveled) / segLen;
          emit(ax + dx * t, ay + dy * t);
          nextMark += spacing;
        }
        traveled += segLen;
        ax = bx;
        ay = by;
      }
    }

    return n;
  }
}
