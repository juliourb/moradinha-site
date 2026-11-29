// Nomes das Favelas e Comunidades Urbanas (FCU) a partir do contorno do pacote
// (contornos/fcu.geojson, simplificado). Só geometria: qual comunidade está sob
// o ponteiro e quais tocam um hexágono.
import { cellToBoundary, cellToLatLng } from "h3-js";

function aneis(geometria) {
  if (!geometria) return [];
  if (geometria.type === "Polygon") return [geometria.coordinates];
  if (geometria.type === "MultiPolygon") return geometria.coordinates;
  return [];
}

function dentroDoAnel([x, y], anel) {
  let dentro = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i];
    const [xj, yj] = anel[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

function dentroDoPoligono(ponto, poligono) {
  return dentroDoAnel(ponto, poligono[0]) && !poligono.slice(1).some((furo) => dentroDoAnel(ponto, furo));
}

function cruzam(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

/** Índice com a caixa de cada comunidade, para descartar rápido o que está longe. */
export function indexarComunidades(geojson) {
  const itens = [];
  for (const f of geojson?.features ?? []) {
    const poligonos = aneis(f.geometry);
    if (!poligonos.length) continue;
    const caixa = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of poligonos) {
      for (const [x, y] of p[0]) {
        caixa[0] = Math.min(caixa[0], x);
        caixa[1] = Math.min(caixa[1], y);
        caixa[2] = Math.max(caixa[2], x);
        caixa[3] = Math.max(caixa[3], y);
      }
    }
    itens.push({ cod: f.properties?.cod, nome: f.properties?.nome, poligonos, caixa });
  }
  const naCaixa = (i, c) => !(c[2] < i.caixa[0] || c[0] > i.caixa[2] || c[3] < i.caixa[1] || c[1] > i.caixa[3]);
  const nomes = (lista) => [...new Set(lista.map((i) => i.nome))].sort((a, b) => String(a).localeCompare(String(b), "pt-BR"));
  const cache = new Map();
  return {
    total: itens.length,
    /** Nomes das comunidades que contêm o ponto [longitude, latitude]. */
    noPonto(ponto) {
      if (!ponto) return [];
      const c = [ponto[0], ponto[1], ponto[0], ponto[1]];
      return nomes(itens.filter((i) => naCaixa(i, c) && i.poligonos.some((p) => dentroDoPoligono(ponto, p))));
    },
    /** Nomes das comunidades que tocam o hexágono. */
    noHexagono(h3) {
      if (cache.has(h3)) return cache.get(h3);
      const hex = cellToBoundary(h3, true); // [lng, lat], anel fechado
      const centro = cellToLatLng(h3).reverse();
      const xs = hex.map((p) => p[0]);
      const ys = hex.map((p) => p[1]);
      const c = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      const toca = (i) =>
        i.poligonos.some(
          (p) =>
            dentroDoPoligono(centro, p) ||
            hex.some((v) => dentroDoPoligono(v, p)) ||
            p[0].some((v, k) => dentroDoAnel(v, hex) || (k > 0 && hex.some((h, n) => n > 0 && cruzam(p[0][k - 1], v, hex[n - 1], h))))
        );
      const r = nomes(itens.filter((i) => naCaixa(i, c) && toca(i)));
      cache.set(h3, r);
      return r;
    },
  };
}
