/**
 * Rejilla espacial para colisiones.
 *
 * Comparar cada cabeza contra cada segmento de cada serpiente son decenas de miles
 * de comparaciones por cuadro. La rejilla parte el mundo en celdas y solo compara
 * contra las celdas vecinas: baja a unas pocas decenas. Es la diferencia entre
 * 60 fps y una presentación de diapositivas.
 *
 * Guarda índices hacia arrays planos, no objetos, y reutiliza los arrays de cada
 * celda entre cuadros para no generar basura.
 */
export class SpatialGrid {
  constructor(cellSize) {
    this.cellSize = cellSize;
    this.cells = new Map();
    this.used = [];
  }

  /** Vacía las celdas conservando sus arrays, que se reutilizan el próximo cuadro. */
  clear() {
    for (let i = 0; i < this.used.length; i++) this.used[i].length = 0;
    this.used.length = 0;
  }

  _key(cx, cy) {
    // El mundo cabe de sobra en +-32768 celdas, así que una sola clave numérica
    // es única y evita el costo de construir strings.
    return (cx + 32768) * 65536 + (cy + 32768);
  }

  insert(x, y, index) {
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    const k = this._key(cx, cy);
    let bucket = this.cells.get(k);
    if (bucket === undefined) {
      bucket = [];
      this.cells.set(k, bucket);
    }
    if (bucket.length === 0) this.used.push(bucket);
    bucket.push(index);
  }

  /** Llama a `fn(index)` por cada elemento en las celdas que toca el círculo dado. */
  query(x, y, radius, fn) {
    const cs = this.cellSize;
    const minX = Math.floor((x - radius) / cs);
    const maxX = Math.floor((x + radius) / cs);
    const minY = Math.floor((y - radius) / cs);
    const maxY = Math.floor((y + radius) / cs);

    for (let cx = minX; cx <= maxX; cx++) {
      for (let cy = minY; cy <= maxY; cy++) {
        const bucket = this.cells.get(this._key(cx, cy));
        if (bucket === undefined) continue;
        for (let i = 0; i < bucket.length; i++) fn(bucket[i]);
      }
    }
  }
}
