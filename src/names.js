// Nombres para los bots. Mezcla deliberada de estilos y de idiomas: una lista
// demasiado uniforme delata al instante que no hay nadie del otro lado.
export const BOT_NAMES = [
  'viborita', 'Kenji', 'ana_', 'NoMeMires', 'Slyther', 'Pipo', 'xX_dark_Xx',
  'Milagros', 'tuMamá', 'Reptar', 'ghost', 'Cami', 'ElPatrón', 'nagi_fan',
  'Sombra', 'kev1n', 'la roja', 'Tomate', 'Zzz', 'anaconda', 'Bruno',
  'no_soy_bot', 'Lucía', 'Kraken', 'chiquitin', 'Neo', 'Valentina', 'Rayo',
  'gusanito', 'Mendoza', 'Kobra', 'sofi', 'Tren', 'Pixel', 'Marisol',
  'destructor', 'Yuki', 'Chavo', 'nube', 'Tito', 'Serpentina', 'Rocío',
  'byte', 'Manuel', 'víbora', 'Alexa', 'Duende', 'josé', 'Quantum', 'Perla',
];

export function pickNames(count) {
  const pool = BOT_NAMES.slice();
  const out = [];
  for (let i = 0; i < count; i++) {
    if (pool.length === 0) {
      out.push('jugador' + Math.floor(Math.random() * 900 + 100));
      continue;
    }
    const idx = Math.floor(Math.random() * pool.length);
    out.push(pool.splice(idx, 1)[0]);
  }
  return out;
}
