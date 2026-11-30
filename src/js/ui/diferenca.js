// Tema "Diferença CadÚnico" e a tabela de três colunas (hexágono, AP e
// domínio) do painel de clique. Pacote 1.3.
import { formatar } from "../util/formato.js";
import { escapar } from "../util/escapar.js";
import { attr } from "./ajuda.js";
import { COR_DIFERENCA, classeDiferenca, nomeClasseDiferenca } from "../dados/diferenca.js";

const CLAB = { coabitacao: "Coabitação", onus: "Ônus", precariedade: "Precariedade" };
/** Ordem e nome curto de cada comparação. */
export const ASSUNTO = { onus: "Aluguel", coabitacao: "Dormitório", precariedade: "Parede" };
const ORDEM = ["onus", "coabitacao", "precariedade"];
export const NOME_DOMINIO = { al_rm_maceio: "Grande Maceió", sp_capital: "São Paulo" };

export const nomeDominio = (manifesto) => NOME_DOMINIO[manifesto.conjunto_id] ?? "Domínio";

const rotuloDo = (manifesto, id) => manifesto.periodos.find((p) => p.id === id)?.rotulo ?? id;

/** Diferença com sinal: "−7,5", "+2,3", "0,0". */
export function textoDelta(v) {
  if (v == null) return "—";
  const a = Math.abs(v);
  if (a < 0.05) return formatar(0, 1);
  return `${v < 0 ? "−" : "+"}${formatar(a, 1)}`;
}

/**
 * Tabela moradinha × Cadastro Único: hexágono, AP e domínio.
 * @param {{analises, linhas: Map, linha: object, apMap: Map, manifesto: object, componente?: string, endereco?: string}} p
 */
export function blocoDiferenca({ analises, linhas, linha, apMap, manifesto, componente, endereco }) {
  const dif = analises?.diferenca;
  if (!dif) return "";
  const ano = rotuloDo(manifesto, dif.periodo);
  const apNome = apMap.get(linha.apCod)?.ap_nome ?? linha.apCod;
  const dominio = nomeDominio(manifesto);
  const colunas = (c) => [dif.hexagono(linha, c), dif.area(linhas, "ap", linha.apCod, c), dif.area(linhas, "dominio", null, c)];
  const presentes = ORDEM.filter((c) => dif.componentes.includes(c));
  const tr = (rotulo, valores, classe = "") => `<tr${classe ? ` class="${classe}"` : ""}><th scope="row">${rotulo}</th>${valores.map((v) => `<td class="num">${v}</td>`).join("")}</tr>`;
  let escondido = false;
  const base = colunas(presentes[0]);
  const totais = `<tbody class="totais">${tr(`Total moradinha (${ano})`, base.map((c) => formatar(c.domMoradinha, 0)))}${tr("Total IBGE (2022)", base.map((c) => formatar(c.domIbge, 0)))}</tbody>`;
  const blocos = presentes
    .map((c) => {
      const v = colunas(c);
      if (v.some((x) => x.familias == null)) escondido = true;
      const ind = dif.indicador(c);
      return `<tbody data-componente="${c}"${componente === c ? ' class="atual"' : ""}>
      <tr class="assunto"><th scope="rowgroup" colspan="4">${ASSUNTO[c]} <span title="${attr(ind?.rotulo ?? "")}">· comparado com ${CLAB[c].toLowerCase()}</span></th></tr>
      ${tr("Domicílios moradinha", v.map((x) => formatar(x.deficit, 0)))}
      ${tr("Famílias MDS", v.map((x) => formatar(x.familias, 0)))}
      ${tr("Taxa moradinha", v.map((x) => formatar(x.taxaMoradinha, 1)))}
      ${tr("Taxa MDS", v.map((x) => formatar(x.taxaMds, 1)))}
      ${tr("Delta moradinha − MDS", v.map((x) => textoDelta(x.delta)), "delta")}
      </tbody>`;
    })
    .join("");
  return `<div class="bloco bloco-diferenca"><div class="sub titulo-bloco">Moradinha × Cadastro Único (${ano})</div>
    <table class="tabela-dif"><colgroup><col class="rotulo"><col class="valor"><col class="valor"><col class="valor"></colgroup><thead><tr><td></td><th scope="col">Hexágono</th><th scope="col">${escapar(apNome)}</th><th scope="col">${escapar(dominio)}</th></tr></thead>${totais}${blocos}</table>
    <div class="note">Taxas por 100 domicílios. Delta negativo: a taxa do MDS (Ministério do Desenvolvimento e Assistência Social) é maior. Total IBGE (Instituto Brasileiro de Geografia e Estatística): domicílios ocupados no Censo 2022.${
      escondido ? ` “—”: menos de ${formatar(dif.minimo, 0)} famílias ou sem valor.` : ""
    }${endereco ? ` <a href="${attr(endereco)}">Como ler esta comparação</a>` : ""}</div></div>`;
}

/** Painel de resposta (à direita do mapa) no tema Diferença CadÚnico. */
export function renderizarRespostaDiferenca(elementos, estado, analises, manifesto, aoClicarCartao, endereco) {
  const dif = analises?.diferenca;
  const r = dif?.resumo(estado.componente);
  elementos.lab.textContent = `Diferença CadÚnico · ${ASSUNTO[estado.componente] ?? ""} · ${dif ? rotuloDo(manifesto, dif.periodo) : ""}`;
  elementos.pills.innerHTML = "";
  if (!r) {
    elementos.big.textContent = analises ? "—" : "carregando…";
    elementos.range.innerHTML = "";
    elementos.cards.innerHTML = "";
    return;
  }
  elementos.big.textContent = `${textoDelta(r.delta)} pontos`;
  const frases = [`<b>${escapar(nomeDominio(manifesto))}</b>: moradinha ${formatar(r.taxa_moradinha, 1)} e MDS ${formatar(r.taxa_mds, 1)} por 100 domicílios.`];
  if (r.n_ap) {
    frases.push(`Em metade das ${formatar(r.n_ap, 0)} áreas de ponderação (AP), as duas taxas diferem em até <b>${formatar(r.mediana_abs, 1)} pontos</b>.`);
    frases.push(`MDS maior em ${formatar(100 * r.frac_mds_maior, 0)} de cada 100 AP. Parecidas (até ${formatar(dif.faixa, 0)} pontos): ${formatar(100 * r.frac_parecidos, 0)} de cada 100.`);
  }
  if (endereco) frases.push(`<a href="${attr(endereco)}">Como ler esta comparação</a>`);
  elementos.range.innerHTML = frases.join("<br>");
  elementos.cards.innerHTML = ORDEM.filter((c) => dif.componentes.includes(c))
    .map((c) => {
      const x = dif.resumo(c);
      return `<button type="button" class="card" data-c="${c}" aria-pressed="${estado.componente === c}"><div class="k">${ASSUNTO[c]}</div><div class="v num">${textoDelta(x.delta)}</div><div class="k">${CLAB[c].toLowerCase()}</div></button>`;
    })
    .join("");
  elementos.cards.querySelectorAll(".card").forEach((b) => {
    b.onclick = () => aoClicarCartao(b.dataset.c);
  });
}

/** Painel de clique no tema Diferença CadÚnico. */
export function renderizarPainelDiferenca(el, estado, { analises, linhas, apMap, manifesto, comunidades, blocoComunidade, endereco }) {
  const linha = estado.selecionado ? linhas.get(estado.selecionado) : null;
  if (!analises) {
    el.innerHTML = `<h2>Hexágono</h2><p class="empty">Carregando o Cadastro Único…</p>`;
    return;
  }
  if (!linha) {
    el.innerHTML = `<h2>Hexágono</h2><p class="empty">Clique num hexágono do mapa para comparar o moradinha com o Cadastro Único no hexágono, na área de ponderação (AP) e no domínio.</p>`;
    return;
  }
  const dif = analises.diferenca;
  const h = dif.hexagono(linha, estado.componente);
  const classe = classeDiferenca(h.delta, dif.faixa);
  el.innerHTML = `<h2>Hexágono <span class="num" style="font-family:var(--body);font-size:12px;color:var(--muted)">${linha.h3}</span></h2>
    <div class="pills"><span class="pill classe-hex"><span class="sw" style="background:${COR_DIFERENCA[classe]};border-color:${COR_DIFERENCA[classe]}"></span> ${ASSUNTO[estado.componente]}: ${textoClasseHex(h, classe, dif)}</span></div>
    <div class="note">${escapar(apMap.get(linha.apCod)?.ap_nome ?? linha.apCod)} · ${escapar(linha.municipioNome)}</div>
    ${blocoDiferenca({ analises, linhas, linha, apMap, manifesto, componente: estado.componente, endereco })}
    ${blocoComunidade(comunidades, [linha.h3], "este hexágono")}`;
}

/** Texto da classe de um hexágono (o cinza tem mais de um motivo). */
export function textoClasseHex(h, classe, dif) {
  if (classe !== "sem_comparacao") return nomeClasseDiferenca(classe, formatar(dif.minimo, 0));
  return h.familiasBase < dif.minimo ? nomeClasseDiferenca(classe, formatar(dif.minimo, 0)) : "sem domicílios para comparar";
}
