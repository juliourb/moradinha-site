// Ajuste da área de ponderação (AP), no painel do hexágono: a conta de 2022 que
// leva a previsão do modelo ao número do mapa, para a área inteira.
//   modelo × ajuste da área = amostra do Censo
//   amostra × parte com ônus (só no ônus) × ajuste ao total = mapa
// Pacotes anteriores ao 1.4 não trazem a previsão do modelo nem o ajuste.
import { formatar } from "../util/formato.js";
import { attr } from "./ajuda.js";

const COMPONENTES = [
  ["coabitacao", "Coabitação"],
  ["onus", "Ônus"],
  ["precariedade", "Precariedade"],
];

/**
 * Os passos da conta para um componente de uma área. Campo que o pacote não
 * traz (ou que não pode ser mostrado) volta nulo, nunca zero.
 * @param {object|undefined} c linha de ap.parquet (área × componente)
 * @param {string} componente
 */
export function contaDaArea(c, componente) {
  if (!c) return null;
  const amostra = c.sem_direta ? null : c.direta;
  const fatorTotal =
    c.fator_total ?? (amostra > 0 && c.motor_2022 != null ? c.motor_2022 / amostra : null);
  let noMapa = null;
  if (amostra != null) {
    if (componente !== "onus") noMapa = c.motor_2022;
    else if (c.taxa_onus != null && fatorTotal != null) noMapa = amostra * c.taxa_onus * fatorTotal;
    else if (amostra === 0) noMapa = 0;
  }
  return {
    modelo: c.modelo_2022 ?? null,
    fatorArea: c.sem_direta ? null : (c.fator_ap ?? null),
    amostra,
    parteOnus: componente === "onus" ? (c.taxa_onus ?? null) : null,
    fatorTotal: amostra == null ? null : fatorTotal,
    noMapa,
    cv: c.sem_direta ? null : (c.direta_cv ?? null),
    ressalva: Boolean(c.ressalva),
  };
}

const casas = (v) => (Math.abs(v) < 10 && v !== 0 ? 1 : 0);
const domicilios = (v) => (v == null ? "—" : formatar(v, casas(v)));
const vezes = (v) => (v == null ? "—" : `× ${formatar(v, 2)}`);

/**
 * @param {{componentes: object, ap_nome?: string}|undefined} ap
 * @param {string} nome nome curto da área
 */
export function blocoAjusteArea(ap, nome) {
  const contas = COMPONENTES.map(([id, rotulo]) => ({ id, rotulo, conta: contaDaArea(ap?.componentes?.[id], id) }));
  if (contas.every((c) => !c.conta)) return "";
  const temModelo = contas.some((c) => c.conta?.modelo != null);
  const linha = (rotulo, celula, classe = "") =>
    `<tr${classe ? ` class="${classe}"` : ""}><th scope="row">${rotulo}</th>${contas
      .map((c) => `<td data-comp="${c.id}">${c.conta ? celula(c.conta, c.id) : "—"}</td>`)
      .join("")}</tr>`;

  const linhas = [
    temModelo ? linha("Modelo previu", (c) => domicilios(c.modelo)) : "",
    temModelo ? linha("Ajuste da área", (c) => vezes(c.fatorArea), "ajuste") : "",
    linha("Amostra do Censo mediu", (c) => domicilios(c.amostra)),
    temModelo
      ? linha("Parte que tem ônus", (c, id) => (id === "onus" && c.parteOnus != null ? `× ${formatar(100 * c.parteOnus, 0)}%` : "—"))
      : "",
    linha("Ajuste ao total de 2022", (c) => vezes(c.fatorTotal)),
    linha("No mapa (área inteira)", (c) => domicilios(c.noMapa), "resultado"),
    linha("Imprecisão da amostra (CV)", (c) =>
      c.cv == null
        ? "—"
        : `${formatar(c.cv, 0)}%${c.ressalva ? ` <span class="alerta" title="${attr("área com ressalva: CV acima de 30%")}" aria-label="com ressalva">⚠</span>` : ""}`
    ),
  ].join("");

  const semAmostra = contas.filter((c) => c.conta && c.conta.amostra == null).map((c) => c.rotulo.toLowerCase());
  const zerados = contas.filter((c) => c.conta?.amostra === 0).map((c) => c.rotulo.toLowerCase());
  const notas = [];
  if (temModelo) {
    notas.push(
      "<b>Ajuste da área</b> = amostra ÷ modelo. Acima de 1, os hexágonos da área sobem na mesma proporção; abaixo de 1, descem. Ele se repete nos anos seguintes."
    );
  } else {
    notas.push("Esta edição ainda não traz a previsão do modelo nem o ajuste da área; eles entram na próxima publicação.");
  }
  if (contas.find((c) => c.id === "onus")?.conta) {
    notas.push(
      `No <b>ônus</b>, ${temModelo ? "modelo e amostra contam" : "a amostra conta"} os domicílios que <i>podem</i> ter ônus (urbanos, alugados, renda de até 3 salários mínimos, sem outro déficit). Só uma parte deles gasta mais de 30% da renda com aluguel; ela vem da PNADc (pesquisa por amostra do IBGE).`
    );
  }
  if (temModelo) notas.push("Na <b>precariedade</b> não há modelo: parte-se da mesma taxa para todos os domicílios.");
  if (zerados.length) notas.push(`A amostra não encontrou nenhum caso de ${zerados.join(" e ")}: a área fica com zero.`);
  if (semAmostra.length) notas.push(`Sem número da amostra para ${semAmostra.join(", ")} nesta área.`);
  if (contas.some((c) => c.conta?.ressalva && c.conta.cv != null)) notas.push("⚠ CV (coeficiente de variação) acima de 30%: a amostra desta área é imprecisa.");

  return `<section class="ajuste-area" data-bloco="ajuste-area">
    <header class="graf-cab" style="margin-top:12px"><span class="sub">A conta da ${nome} em 2022 (domicílios)</span></header>
    <div class="nota-conta">Vale para a área de ponderação inteira, não só para este hexágono. Leia de cima para baixo.</div>
    <table class="conta-area num">
      <thead><tr><td></td>${contas.map((c) => `<th scope="col">${c.rotulo}</th>`).join("")}</tr></thead>
      <tbody>${linhas}</tbody>
    </table>
    ${notas.map((n) => `<div class="nota-conta">${n}</div>`).join("")}
  </section>`;
}
