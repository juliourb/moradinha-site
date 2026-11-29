// Zoom no eixo vertical (pop-up "Detalhes", pedido de Julio, 28/11): contas puras
// sobre o intervalo [mínimo, máximo] que o eixo mostra.

/** Menor intervalo permitido, como parte do intervalo inteiro. */
export const MENOR_PARTE = 1 / 200;

/** Mantém o intervalo dentro dos limites, sem mudar o tamanho (a não ser que não caiba). */
export function prender([a, b], [min, max]) {
  const total = max - min;
  const tamanho = Math.min(total, Math.max(total * MENOR_PARTE, b - a));
  let ini = (a + b) / 2 - tamanho / 2;
  ini = Math.max(min, Math.min(max - tamanho, ini));
  return [ini, ini + tamanho];
}

/**
 * Aproxima (fator < 1) ou afasta (fator > 1) em torno de `centro`, que fica na mesma
 * posição relativa; um centro fora da vista vai para o meio.
 */
export function aproximar([a, b], fator, centro, limites) {
  const dentro = centro != null && centro >= a && centro <= b;
  const c = centro ?? (a + b) / 2;
  const posicao = dentro ? (c - a) / (b - a) : 0.5;
  const tamanho = (b - a) * fator;
  return prender([c - posicao * tamanho, c + (1 - posicao) * tamanho], limites);
}

/** Desloca o intervalo em `passo` (nas unidades do eixo). */
export function mover([a, b], passo, limites) {
  return prender([a + passo, b + passo], limites);
}

/** Intervalo que enquadra uma faixa de 95% (ou um valor sem faixa), com 15% de folga. */
export function enquadrar({ v, lo, hi }, limites) {
  const [min, max] = limites;
  if (lo == null || hi == null || hi <= lo) {
    const meia = (max - min) / 20;
    return prender([v - meia, v + meia], limites);
  }
  const folga = (hi - lo) * 0.15;
  return prender([lo - folga, hi + folga], limites);
}

/** Verdadeiro quando a vista é menor que o intervalo inteiro. */
export function temZoom([a, b], [min, max]) {
  return b - a < (max - min) * (1 - 1e-9);
}
