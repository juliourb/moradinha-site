// Ficha do hexágono (contrato 1.6): a conta de 2022 do modelo ao mapa, quanto
// cada variável somou na taxa, o perfil do hexágono e os setores do Censo.
// Funções puras sobre as linhas dos quatro Parquet da ficha (sem DOM, sem rede).
import { contratoAoMenos } from "./pacote.js";

export const ARQUIVOS_FICHA = Object.freeze([
  "ficha_conta.parquet", "ficha_setores.parquet", "ficha_perfil.parquet", "ficha_contrib.parquet",
]);
export const COMPONENTES_FICHA = Object.freeze(["coabitacao", "onus", "precariedade"]);
const QUASE_ZERO = 1e-9;
const num = (v) => (v == null ? null : Number(v));

/** O pacote traz a ficha? (contrato 1.6 e os quatro arquivos no manifesto) */
export function temFicha(manifesto) {
  return contratoAoMenos(manifesto, "1.6") && ARQUIVOS_FICHA.every((a) => a in (manifesto?.arquivos ?? {}));
}

/** Variável do Censo (bloco da ponte: d0xxx) ou do território. */
export const ehDoCenso = (variavel) => /^d\d{4}$/.test(String(variavel));

/**
 * Indexa as linhas dos quatro arquivos por hexágono e calcula, uma vez, a média
 * do domínio de cada linha do perfil (ponderada pelos domicílios dos hexágonos
 * que têm a linha).
 */
export function indexarFicha({ conta, setores, perfil, contrib }) {
  const porHex = new Map();
  const doHex = (h3) => {
    if (!porHex.has(h3)) porHex.set(h3, { conta: {}, setores: [], perfil: [], contrib: {} });
    return porHex.get(h3);
  };
  const domHex = new Map();
  for (const l of conta) {
    const comp = String(l.componente);
    doHex(l.h3).conta[comp] = {
      domicilios: num(l.domicilios), modelo: num(l.modelo), corte: num(l.corte),
      aposAjusteArea: num(l.apos_ajuste_area), aposParteOnus: num(l.apos_parte_onus),
      teto: num(l.teto), fatorTotal: num(l.fator_total), mapa: num(l.mapa), oculto: Boolean(l.oculto),
    };
    if (l.domicilios != null) domHex.set(l.h3, Number(l.domicilios));
  }
  for (const l of setores) {
    doHex(l.h3).setores.push({ setor: String(l.cd_setor), ap: String(l.cd_ap), sigilo: Boolean(l.sigilo), domicilios: num(l.domicilios) });
  }
  const somaMedia = new Map();
  for (const l of perfil) {
    const linha = { variavel: String(l.variavel), rotulo: String(l.rotulo), valor: Number(l.valor) };
    doHex(l.h3).perfil.push(linha);
    const d = domHex.get(l.h3);
    if (!(d > 0)) continue;
    const chave = ehDoCenso(linha.variavel) ? `${linha.variavel}\u0000${linha.rotulo}` : linha.variavel;
    const s = somaMedia.get(chave) ?? { num: 0, den: 0 };
    s.num += d * linha.valor;
    s.den += d;
    somaMedia.set(chave, s);
  }
  for (const l of contrib) {
    const h = doHex(l.h3);
    (h.contrib[String(l.componente)] ??= []).push({ variavel: String(l.variavel), pontos: num(l.pontos) });
  }
  const mediaDominio = new Map([...somaMedia].map(([k, s]) => [k, s.den > 0 ? s.num / s.den : null]));
  return { porHex, mediaDominio };
}

/** Etapas da conta de um componente, do modelo ao número do mapa. */
export function etapasDaConta(c, componente) {
  if (!c) return [];
  const D = c.domicilios;
  const por100 = (v) => (v != null && D > 0 ? (100 * v) / D : null);
  const etapas = [{ id: "domicilios", valor: D, por100: null }];
  if (c.modelo == null) return [...etapas, { id: "mapa", valor: c.mapa, por100: por100(c.mapa) }];
  // Taxa acima de 100% ou abaixo de 0 em algum setor: primeiro o valor sem o limite, depois com ele.
  if (c.corte != null && Math.abs(c.corte) > QUASE_ZERO) etapas.push({ id: "sem_limite", valor: c.modelo - c.corte, por100: por100(c.modelo - c.corte) });
  etapas.push({ id: componente === "precariedade" ? "taxa_unica" : "modelo", valor: c.modelo, por100: por100(c.modelo) });
  etapas.push({ id: "ajuste_area", valor: c.aposAjusteArea, por100: por100(c.aposAjusteArea) });
  if (componente === "onus") etapas.push({ id: "parte_onus", valor: c.aposParteOnus, por100: por100(c.aposParteOnus) });
  if (c.teto != null && Math.abs(c.teto) > QUASE_ZERO) etapas.push({ id: "teto", valor: c.teto, por100: null, soma: c.aposParteOnus + c.teto });
  etapas.push({ id: "ajuste_total", valor: c.fatorTotal, por100: null });
  etapas.push({ id: "mapa", valor: c.mapa, por100: por100(c.mapa) });
  return etapas;
}

/**
 * Contribuições de um componente: o ponto de partida e as variáveis, da que
 * mais pesou (em módulo) para a que menos pesou. A soma é a taxa do modelo sem
 * o limite de 0 a 100%, em pontos por 100 domicílios.
 */
export function contribuicoes(h, componente) {
  const linhas = h?.contrib?.[componente] ?? [];
  const partida = linhas.find((l) => l.variavel === "ponto_de_partida")?.pontos ?? null;
  const variaveis = linhas
    .filter((l) => l.variavel !== "ponto_de_partida" && l.pontos != null)
    .sort((a, b) => Math.abs(b.pontos) - Math.abs(a.pontos) || a.variavel.localeCompare(b.variavel));
  const soma = partida == null ? null : partida + variaveis.reduce((s, l) => s + l.pontos, 0);
  return { partida, variaveis, soma };
}

/**
 * Perfil de uma variável no hexágono: categorias do Censo (fração aqui e média
 * do domínio) ou o valor do território. `oculta` = a variável existe no modelo
 * e o pacote não trouxe o perfil dela neste hexágono (categoria com pouca
 * amostra; regra de ocultação do contrato 1.6).
 */
export function perfilDaVariavel(indice, h3, variavel) {
  const h = indice.porHex.get(h3);
  const linhas = (h?.perfil ?? []).filter((l) => l.variavel === variavel);
  const media = (l) => indice.mediaDominio.get(ehDoCenso(variavel) ? `${variavel}\u0000${l.rotulo}` : variavel) ?? null;
  return {
    oculta: linhas.length === 0,
    linhas: linhas.map((l) => ({ rotulo: l.rotulo, valor: l.valor, media: media(l) })),
  };
}

/** Nome legível da variável, pelo modelo.json (importância). */
export function nomeVariavel(modelo, variavel) {
  for (const m of Object.values(modelo ?? {})) {
    const r = (m?.importancia ?? []).find((i) => i.variavel === variavel)?.rotulo;
    if (r) return r;
  }
  return variavel;
}
