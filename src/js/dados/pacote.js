// Carrega o pacote de publicação: manifesto e JSON por fetch; Parquet lido
// direto do DuckDB-WASM via read_parquet(url) (httpfs embutido, mesma origem
// do site — sem CORS). Nenhuma lógica de mapa ou gráfico entra aqui
// (SPEC_00 §2); este módulo só busca e monta os dados.
import * as duckdb from "@duckdb/duckdb-wasm";
import { dominiosPublicos } from "./catalogo.js";
import { montarAnalises } from "./analises.js";
import { nomeAP } from "../util/ap.js";
import { lerEndereco } from "../util/endereco.js";

// Bundles auto-hospedados (SPEC_00 §3: nada de CDN em produção).
// Os arquivos .wasm/.worker.js são copiados para assets/js/duckdb/ pelo esbuild
// (ferramentas/esbuild.mjs). URLs absolutas: o worker do DuckDB resolve
// caminhos relativos contra a própria URL dele (um blob), não a da página.
function urlAbsoluta(caminho) {
  return new URL(caminho, document.baseURI).href;
}
function bundles() {
  return {
    mvp: {
      mainModule: urlAbsoluta("assets/js/duckdb/duckdb-mvp.wasm"),
      mainWorker: urlAbsoluta("assets/js/duckdb/duckdb-browser-mvp.worker.js"),
    },
    eh: {
      mainModule: urlAbsoluta("assets/js/duckdb/duckdb-eh.wasm"),
      mainWorker: urlAbsoluta("assets/js/duckdb/duckdb-browser-eh.worker.js"),
    },
  };
}

let conexaoPromessa = null;

function conexao() {
  if (!conexaoPromessa) {
    conexaoPromessa = (async () => {
      const bundle = await duckdb.selectBundle(bundles());
      const worker = await duckdb.createWorker(bundle.mainWorker);
      const logger = new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING);
      const db = new duckdb.AsyncDuckDB(logger, worker);
      await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
      return db.connect();
    })();
  }
  return conexaoPromessa;
}

/**
 * Escolhe o domínio e a edição do catálogo: `?dominio=<conjunto_id>` e
 * `?edicao=<edicao>` na URL, se existirem e forem conhecidos (quem quiser abrir
 * uma edição específica, como os testes), ou o endereço da página
 * (`d/<conjunto>/<edicao>/`, via <meta>; S1-2); sem nada disso, usa o primeiro
 * domínio público do catálogo e a edição marcada `padrao`.
 */
export function escolherDominioEEdicao(catalogo) {
  const params = new URLSearchParams(window.location.search);
  const endereco = lerEndereco();
  const pedidoDominio = params.get("dominio") ?? endereco.dominio;
  const pedidoEdicao = params.get("edicao") ?? endereco.edicao;
  const dominio = catalogo.dominios.find((d) => d.conjunto_id === pedidoDominio) ?? dominiosPublicos(catalogo)[0] ?? catalogo.dominios[0];
  const edicao = dominio.edicoes.find((e) => e.edicao === pedidoEdicao) ?? dominio.edicoes.find((e) => e.padrao) ?? dominio.edicoes[0];
  return { dominio, edicao };
}

/** Roda uma consulta SQL e devolve um array de objetos simples. */
export async function consultar(sql) {
  const conn = await conexao();
  const tabela = await conn.query(sql);
  return tabela.toArray().map((linha) => linha.toJSON());
}

/** URL absoluta do Parquet dentro do pacote, pronta para `read_parquet('...')`. */
export function urlParquet(origem, arquivo) {
  return urlAbsoluta(`${origem}/${arquivo}`).replace(/'/g, "''");
}

/** @param {string} origem pasta ou URL do pacote (catalogo.json) */
export async function carregarManifesto(origem) {
  return carregarJSON(origem, "manifesto.json");
}

/** @param {string} origem @param {string} arquivo nome do JSON dentro do pacote */
export async function carregarJSON(origem, arquivo) {
  const resposta = await fetch(`${origem}/${arquivo}`);
  if (!resposta.ok) throw new Error(`${arquivo}: HTTP ${resposta.status}`);
  return resposta.json();
}

/** Bytes crus de um arquivo do pacote — usado no rastreio da F4 para conferir o sha256 contra o manifesto. */
export async function carregarBinario(origem, arquivo) {
  const resposta = await fetch(`${origem}/${arquivo}`);
  if (!resposta.ok) throw new Error(`${arquivo}: HTTP ${resposta.status}`);
  return resposta.arrayBuffer();
}

/** Texto cru de um arquivo do próprio site (não do pacote) — usado para `grupos_pipeline.yml` (SPEC_F6 B4). */
export async function carregarTexto(caminho) {
  const resposta = await fetch(caminho);
  if (!resposta.ok) throw new Error(`${caminho}: HTTP ${resposta.status}`);
  return resposta.text();
}

export function dividirCodigos(campo) {
  return campo ? String(campo).split(";").filter(Boolean) : [];
}

/**
 * Monta a estrutura por hexágono (join de hex, hex_base, hex_qualidade,
 * hex_atributos) e por AP a partir de linhas já lidas dos Parquet — função
 * pura, sem depender de como as linhas foram obtidas (DuckDB-WASM no
 * navegador, ou @duckdb/node-api nos testes/ferramentas).
 */
export function montarEstrutura({ hexRows, baseRows, qualRows, atrRows, apRows }) {
  const linhas = new Map();
  for (const a of atrRows) {
    linhas.set(a.h3, {
      h3: a.h3,
      municipioCod: a.municipio_cod,
      municipioNome: a.municipio_nome,
      // n_municipios/n_aps são BIGINT no Parquet (DuckDB devolve BigInt); convertidos
      // aqui para Number — são contagens pequenas e o resto do código faz aritmética
      // comum (ex.: "- 1" na dica do hexágono), que quebra ao misturar BigInt e Number.
      nMunicipios: Number(a.n_municipios),
      apCod: a.ap_cod,
      nAps: Number(a.n_aps),
      fcuFracao: a.fcu_fracao,
      recortes: dividirCodigos(a.recortes),
      dom: {},
      qualidadeBase: {},
      hex: {},
      qualidade: {},
    });
  }
  for (const b of baseRows) {
    const l = linhas.get(b.h3);
    if (!l) continue;
    l.dom[b.periodo] = b.domicilios ?? null;
    l.qualidadeBase[b.periodo] = b.qualidade;
  }
  for (const q of qualRows) {
    const l = linhas.get(q.h3);
    if (!l) continue;
    l.qualidade[q.periodo] = {
      fracaoImputada: q.fracao_imputada ?? null,
      fracaoSigilo: q.fracao_sigilo ?? null,
      nSetores: q.n_setores == null ? null : Number(q.n_setores),
      fonteEstoque: q.fonte_estoque,
      // Razão sem número finito (base de 2022 igual a zero) é "sem razão": entraria
      // nos gráficos e no mapa como infinito e esvaziava o histograma.
      gEstoque: Number.isFinite(q.g_estoque) ? q.g_estoque : null,
      hexNovo: q.hex_novo,
      enderecosCnefe: q.enderecos_cnefe ?? null,
    };
  }
  for (const h of hexRows) {
    const l = linhas.get(h.h3);
    if (!l) continue;
    if (!l.hex[h.periodo]) l.hex[h.periodo] = {};
    l.hex[h.periodo][h.componente] = {
      absoluto: h.absoluto ?? null,
      minimo: h.minimo ?? null,
      maximo: h.maximo ?? null,
      relativo: h.relativo ?? null,
      marcas: dividirCodigos(h.marcas),
    };
  }

  const ap = new Map();
  for (const r of apRows) {
    if (!ap.has(r.ap_cod)) {
      ap.set(r.ap_cod, {
        ap_cod: r.ap_cod,
        ap_nome: nomeAP(r.ap_nome, r.ap_cod),
        municipio_cod: r.municipio_cod,
        tipo: r.tipo,
        componentes: {},
      });
    }
    ap.get(r.ap_cod).componentes[r.componente] = {
      direta: r.direta ?? null,
      direta_cv: r.direta_cv ?? null,
      direta_ic_inf: r.direta_ic_inf ?? null,
      direta_ic_sup: r.direta_ic_sup ?? null,
      motor_2022: r.motor_2022 ?? null,
      // conta do ajuste da área (contrato 1.4; ausentes nos anteriores)
      modelo_2022: r.modelo_2022 ?? null,
      fator_ap: r.fator_ap ?? null,
      taxa_onus: r.taxa_onus ?? null,
      fator_total: r.fator_total ?? null,
      ressalva: r.ressalva,
      sem_direta: r.sem_direta,
    };
  }

  return { linhas, ap };
}

/**
 * Carrega manifesto, totais e os Parquet do pacote, montando uma estrutura
 * por hexágono e por AP, pronta para o mapa e os gráficos (SPEC_F1).
 * @param {string} origem
 */
export async function carregarPacoteCompleto(origem) {
  const [manifesto, totais, qualidade] = await Promise.all([
    carregarManifesto(origem),
    carregarJSON(origem, "totais.json"),
    carregarJSON(origem, "qualidade.json").catch(() => null),
  ]);

  const [hexRows, baseRows, qualRows, atrRows, apRows] = await Promise.all([
    consultar(`SELECT * FROM read_parquet('${urlParquet(origem, "hex.parquet")}')`),
    consultar(`SELECT * FROM read_parquet('${urlParquet(origem, "hex_base.parquet")}')`),
    consultar(`SELECT * FROM read_parquet('${urlParquet(origem, "hex_qualidade.parquet")}')`),
    consultar(`SELECT * FROM read_parquet('${urlParquet(origem, "hex_atributos.parquet")}')`),
    consultar(`SELECT * FROM read_parquet('${urlParquet(origem, "ap.parquet")}')`),
  ]);

  const { linhas, ap } = montarEstrutura({ hexRows, baseRows, qualRows, atrRows, apRows });

  // Só busca um arquivo opcional se o manifesto o declarar (manifesto.arquivos):
  // pedir um arquivo que não existe no pacote loga erro 404 no console do
  // navegador mesmo com o fetch tratado, e isso quebraria o F2-5 (sem erro no console).
  const temArquivo = (nome) => nome in (manifesto.arquivos ?? {});
  const [contornosAp, contornosMunicipios, contornosFcu, contornosRecortes] = await Promise.all([
    temArquivo("contornos/ap.geojson") ? carregarJSON(origem, "contornos/ap.geojson").catch(() => null) : null,
    temArquivo("contornos/municipios.geojson") ? carregarJSON(origem, "contornos/municipios.geojson").catch(() => null) : null,
    temArquivo("contornos/fcu.geojson") ? carregarJSON(origem, "contornos/fcu.geojson").catch(() => null) : null,
    temArquivo("contornos/recortes.geojson") ? carregarJSON(origem, "contornos/recortes.geojson").catch(() => null) : null,
  ]);

  return { manifesto, totais, qualidade, linhas, ap, contornosAp, contornosMunicipios, contornosFcu, contornosRecortes };
}

/** O contrato do pacote é ao menos `minimo` ("1.4" ≥ "1.3"; compara número a número)? */
export function contratoAoMenos(manifesto, minimo) {
  const a = String(manifesto?.contrato ?? "0").split(".").map(Number);
  const b = String(minimo).split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return true;
}

/** O pacote traz agrupamentos e Cadastro Único (contrato 1.2)? */
export function temAnalises(manifesto) {
  const arquivos = manifesto?.arquivos ?? {};
  return "lisa.json" in arquivos && "cadunico.json" in arquivos;
}

/** O pacote traz a diferença moradinha − Cadastro Único (contrato 1.3)? */
export function temDiferenca(manifesto) {
  return temAnalises(manifesto) && "cadunico_areas.parquet" in (manifesto?.arquivos ?? {});
}

/**
 * Agrupamentos e Cadastro Único do pacote, ou null se ele não os traz. É lido
 * depois do mapa principal, para não atrasar a primeira tela.
 * @param {string} origem @param {object} manifesto
 */
export async function carregarAnalises(origem, manifesto) {
  if (!temAnalises(manifesto)) return null;
  const ler = (arquivo) => consultar(`SELECT * FROM read_parquet('${urlParquet(origem, arquivo)}')`);
  const [lisa, cadunico, lisaHexRows, grupoRows, cadHexRows, cadGrupoRows, cadAreaRows] = await Promise.all([
    carregarJSON(origem, "lisa.json"),
    carregarJSON(origem, "cadunico.json"),
    ler("lisa_hex.parquet"),
    ler("lisa_grupos.parquet"),
    ler("cadunico_hex.parquet"),
    ler("cadunico_grupos.parquet"),
    temDiferenca(manifesto) ? ler("cadunico_areas.parquet") : null,
  ]);
  return montarAnalises({ lisa, lisaHexRows, grupoRows, cadunico, cadHexRows, cadGrupoRows, cadAreaRows });
}
