#!/usr/bin/env node
// Validador do pacote de publicação (contrato v1). SPEC_00 §5.4.
// Uso: node ferramentas/validar.mjs <pasta do pacote>
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import { DuckDBInstance } from "@duckdb/node-api";
import { isValidCell, getResolution } from "h3-js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const RAIZ_CONTRATOS = join(__dirname, "..", "contrato");

/** Pasta do contrato pelo campo manifesto.contrato ("1.0" → v1; "1.1" → v1.1; "1.2" → v1.2; "1.3" → v1.3; "1.4" → v1.4; "1.5" → v1.5; "1.6" → v1.6). */
function pastaContrato(versaoContrato) {
  const pasta = { "1.1": "v1.1", "1.2": "v1.2", "1.3": "v1.3", "1.4": "v1.4", "1.5": "v1.5", "1.6": "v1.6" }[versaoContrato] ?? "v1";
  return join(RAIZ_CONTRATOS, pasta);
}

const MARCAS_VALIDAS = new Set([
  "total_fragil",
  "mudanca_no_ruido",
  "fonte_estoque_diferente",
  "media_inclui_fonte_diferente",
  "precariedade_provisoria_sem_faixa",
  "ap_ressalva",
  "parcial_sigilo",
  "sem_dado",
]);

const COLUNAS_PROIBIDAS = new Set([
  "domicilio_id", "pessoa", "pessoa_id", "v0001", "v0002", "v0003", "v0004",
  "v1008", "v2005", "v2007", "v2009", "v2010", "uf", "upa", "estrato",
  "peso_pessoa", "peso_domicilio", "n_amostra",
].map((c) => c.toLowerCase()));

const JSON_SCHEMAS = {
  "manifesto.json": "manifesto.schema.json",
  "totais.json": "totais.schema.json",
  "modelo.json": "modelo.schema.json",
  "consistencia.json": "consistencia.schema.json",
  "qualidade.json": "qualidade.schema.json",
  "referencia_fjp.json": "referencia_fjp.schema.json",
  "achados.json": "achados.schema.json",
  "pipeline.json": "pipeline.schema.json",
};

// Contratos 1.2 e 1.3: agrupamentos (LISA) e Cadastro Único; os Parquet novos
// entram pelo parquet.schema.json da pasta do contrato.
const JSON_SCHEMAS_1_2 = {
  "lisa.json": "lisa.schema.json",
  "cadunico.json": "cadunico.schema.json",
};

const COM_ANALISES = new Set(["1.2", "1.3", "1.4", "1.5", "1.6"]);
const COM_TAXA = new Set(["1.3", "1.4", "1.5", "1.6"]);
const COM_AJUSTE = new Set(["1.4", "1.5", "1.6"]);
// Contrato 1.5: nome de cada categoria das curvas do modelo.
const COM_CATEGORIAS = new Set(["1.5", "1.6"]);
// Contrato 1.6: ficha do hexágono (quatro Parquet).
const COM_FICHA = new Set(["1.6"]);
const JSON_SCHEMAS_1_5 = { "categorias.json": "categorias.schema.json" };

const CLASSES_LISA = ["alto_alto", "baixo_baixo", "alto_baixo", "baixo_alto", "sem_marca", "fora"];
const CLASSES_DE_GRUPO = ["alto_alto", "baixo_baixo"];

const ARQUIVOS_OBRIGATORIOS = [
  "manifesto.json", "totais.json", "modelo.json", "consistencia.json",
  "qualidade.json", "referencia_fjp.json", "achados.json", "pipeline.json",
  "hex.parquet", "hex_base.parquet", "hex_qualidade.parquet", "hex_atributos.parquet",
  "ap.parquet",
  "contornos/ap.geojson", "contornos/municipios.geojson", "contornos/fcu.geojson",
];

class Relatorio {
  constructor() {
    this.falhas = []; // { regra, arquivo, mensagem, exemplos }
  }
  falha(regra, arquivo, mensagem, exemplos = []) {
    this.falhas.push({ regra, arquivo, mensagem, exemplos: exemplos.slice(0, 5) });
  }
  ok() {
    return this.falhas.length === 0;
  }
  imprimir() {
    if (this.ok()) {
      console.log("OK: todas as regras passaram.");
      return;
    }
    console.error(`FALHOU: ${this.falhas.length} problema(s).\n`);
    for (const f of this.falhas) {
      console.error(`[${f.regra}] ${f.arquivo}: ${f.mensagem}`);
      for (const ex of f.exemplos) {
        console.error(`    exemplo: ${JSON.stringify(ex)}`);
      }
    }
  }
}

function sha256(caminho) {
  return createHash("sha256").update(readFileSync(caminho)).digest("hex");
}

function lerJSON(caminho) {
  return JSON.parse(readFileSync(caminho, "utf8"));
}

function ajvInstancia() {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  return ajv;
}

async function validarEsquemasJSON(pasta, rel) {
  const ajv = ajvInstancia();
  const dados = {};

  // Espia manifesto.contrato antes de validar, para escolher a pasta do
  // contrato certa (contrato/v1 ou contrato/v1.1); se a leitura falhar aqui,
  // o loop abaixo relata o erro normalmente (V1) com a pasta v1 por padrão.
  let versaoContrato = "1.0";
  try {
    versaoContrato = lerJSON(join(pasta, "manifesto.json")).contrato ?? "1.0";
  } catch {
    // relatado como falha de V1 no loop abaixo.
  }
  const dirContrato = pastaContrato(versaoContrato);

  const esquemas = {
    ...JSON_SCHEMAS,
    ...(COM_ANALISES.has(versaoContrato) ? JSON_SCHEMAS_1_2 : {}),
    ...(COM_CATEGORIAS.has(versaoContrato) ? JSON_SCHEMAS_1_5 : {}),
  };
  for (const [arquivo, esquema] of Object.entries(esquemas)) {
    const caminho = join(pasta, arquivo);
    if (!existsSync(caminho)) {
      rel.falha("V1", arquivo, "arquivo obrigatório não existe");
      continue;
    }
    let conteudo;
    try {
      conteudo = lerJSON(caminho);
    } catch (e) {
      rel.falha("V1", arquivo, `JSON inválido: ${e.message}`);
      continue;
    }
    dados[arquivo] = conteudo;
    const schema = lerJSON(join(dirContrato, esquema));
    const validate = ajv.compile(schema);
    if (!validate(conteudo)) {
      rel.falha(
        "V1",
        arquivo,
        "não passa no esquema JSON",
        validate.errors.map((e) => `${e.instancePath} ${e.message}`)
      );
    }
  }
  for (const nome of ["contornos/ap.geojson", "contornos/municipios.geojson", "contornos/fcu.geojson"]) {
    const caminho = join(pasta, nome);
    if (!existsSync(caminho)) {
      rel.falha("V1", nome, "arquivo obrigatório não existe");
      continue;
    }
    let gj;
    try {
      gj = lerJSON(caminho);
    } catch (e) {
      rel.falha("V1", nome, `JSON inválido: ${e.message}`);
      continue;
    }
    if (gj.type !== "FeatureCollection" || !Array.isArray(gj.features)) {
      rel.falha("V1", nome, "não é um FeatureCollection GeoJSON válido");
      continue;
    }
    const semProps = gj.features.filter(
      (f) => !f.properties || f.properties.cod == null || f.properties.nome == null
    );
    if (semProps.length) {
      rel.falha("V1", nome, "feição sem propriedades cod/nome", semProps.slice(0, 5));
    }
  }
  dados._dirContrato = dirContrato;
  return dados;
}

async function conectarDuckDB() {
  const instancia = await DuckDBInstance.create(":memory:");
  return instancia.connect();
}

async function consultar(conn, sql) {
  const resultado = await conn.run(sql);
  return resultado.getRowObjects();
}

async function descreverParquet(conn, caminho) {
  const sqlPath = caminho.replace(/\\/g, "/").replace(/'/g, "''");
  const linhas = await consultar(conn, `DESCRIBE SELECT * FROM read_parquet('${sqlPath}')`);
  return linhas.map((l) => ({ nome: String(l.column_name), tipo: String(l.column_type) }));
}

const TIPO_EQUIV = {
  VARCHAR: new Set(["VARCHAR", "VARCHAR(255)"]),
  DOUBLE: new Set(["DOUBLE", "FLOAT", "DECIMAL"]),
  BOOLEAN: new Set(["BOOLEAN"]),
  INTEGER: new Set(["INTEGER", "BIGINT", "SMALLINT", "TINYINT", "UINTEGER", "UBIGINT"]),
};

function tipoCompativel(esperado, real) {
  const realBase = real.split("(")[0];
  if (TIPO_EQUIV[esperado]) return TIPO_EQUIV[esperado].has(realBase) || TIPO_EQUIV[esperado].has(real);
  return esperado === real;
}

async function validarEsquemaParquet(conn, pasta, rel, dirContrato) {
  const esquemaParquet = lerJSON(join(dirContrato, "parquet.schema.json"));
  const colunasPorArquivo = {};
  for (const [arquivo, def] of Object.entries(esquemaParquet.arquivos)) {
    const caminho = join(pasta, arquivo);
    if (!existsSync(caminho)) {
      if (!def.opcional) rel.falha("V1", arquivo, "arquivo obrigatório não existe");
      continue;
    }
    const colunasReais = await descreverParquet(conn, caminho);
    colunasPorArquivo[arquivo] = colunasReais;
    const porNome = new Map(colunasReais.map((c) => [c.nome, c.tipo]));
    for (const col of def.colunas) {
      const tipoReal = porNome.get(col.nome);
      if (tipoReal === undefined) {
        rel.falha("V1", arquivo, `coluna obrigatória ausente: ${col.nome}`);
        continue;
      }
      if (!tipoCompativel(col.tipo, tipoReal)) {
        rel.falha("V1", arquivo, `coluna ${col.nome}: tipo esperado ${col.tipo}, real ${tipoReal}`);
      }
    }
  }
  return colunasPorArquivo;
}

function validarV2(pasta, manifesto, rel) {
  if (!manifesto?.arquivos) return;
  for (const [relCaminho, hashEsperado] of Object.entries(manifesto.arquivos)) {
    const caminho = join(pasta, relCaminho);
    if (!existsSync(caminho)) {
      rel.falha("V2", relCaminho, "listado em manifesto.arquivos mas não existe");
      continue;
    }
    const real = sha256(caminho);
    if (real !== hashEsperado) {
      rel.falha("V2", relCaminho, `sha256 não confere (esperado ${hashEsperado}, real ${real})`);
    }
  }
}

async function validarV3(conn, pasta, manifesto, rel) {
  const caminho = join(pasta, "hex_atributos.parquet");
  if (!existsSync(caminho)) return;
  const linhas = await consultar(conn, `SELECT h3 FROM read_parquet('${caminho.replace(/\\/g, "/")}')`);
  const vistos = new Set();
  const invalidos = [];
  const resErrado = [];
  const repetidos = [];
  for (const { h3 } of linhas) {
    if (!isValidCell(h3)) invalidos.push(h3);
    else if (getResolution(h3) !== manifesto.h3_resolucao) resErrado.push(h3);
    if (vistos.has(h3)) repetidos.push(h3);
    vistos.add(h3);
  }
  if (invalidos.length) rel.falha("V3", "hex_atributos.parquet", "h3 inválido", invalidos);
  if (resErrado.length) rel.falha("V3", "hex_atributos.parquet", `h3 fora da resolução ${manifesto.h3_resolucao}`, resErrado);
  if (repetidos.length) rel.falha("V3", "hex_atributos.parquet", "h3 repetido", repetidos);
}

async function validarV4(conn, pasta, manifesto, rel) {
  const pHex = join(pasta, "hex.parquet").replace(/\\/g, "/");
  const pBase = join(pasta, "hex_base.parquet").replace(/\\/g, "/");
  const pQual = join(pasta, "hex_qualidade.parquet").replace(/\\/g, "/");
  const pAtr = join(pasta, "hex_atributos.parquet").replace(/\\/g, "/");
  if (![pHex, pBase, pQual, pAtr].every(existsSync)) return;

  const [{ n }] = await consultar(conn, `SELECT COUNT(*)::BIGINT AS n FROM read_parquet('${pAtr}')`);
  const nHex = Number(n);
  const nPeriodos = manifesto.periodos.length;
  const nComponentes = manifesto.componentes.length;

  const [{ n: nHexRows }] = await consultar(conn, `SELECT COUNT(*)::BIGINT AS n FROM read_parquet('${pHex}')`);
  const esperadoHex = nHex * nPeriodos * nComponentes;
  if (Number(nHexRows) !== esperadoHex) {
    rel.falha("V4", "hex.parquet", `esperado ${esperadoHex} linhas (n_hex×n_periodos×n_componentes), real ${nHexRows}`);
  }

  for (const [nome, caminho] of [["hex_base.parquet", pBase], ["hex_qualidade.parquet", pQual]]) {
    const [{ n: nLinhas }] = await consultar(conn, `SELECT COUNT(*)::BIGINT AS n FROM read_parquet('${caminho}')`);
    const esperado = nHex * nPeriodos;
    if (Number(nLinhas) !== esperado) {
      rel.falha("V4", nome, `esperado ${esperado} linhas (n_hex×n_periodos), real ${nLinhas}`);
    }
  }

  const foraFaixa = await consultar(
    conn,
    `SELECT h3, periodo, fracao_imputada, fracao_sigilo FROM read_parquet('${pQual}')
     WHERE (fracao_imputada IS NOT NULL AND (fracao_imputada < 0 OR fracao_imputada > 1))
        OR (fracao_sigilo IS NOT NULL AND (fracao_sigilo < 0 OR fracao_sigilo > 1))`
  );
  if (foraFaixa.length) rel.falha("V4", "hex_qualidade.parquet", "fração fora de [0,1]", foraFaixa);

  const periodo2022 = manifesto.periodos.find((p) => p.anos?.length === 1 && p.anos[0] === 2022);
  if (periodo2022) {
    const gErrado = await consultar(
      conn,
      `SELECT h3, g_estoque FROM read_parquet('${pQual}') WHERE periodo = '${periodo2022.id}' AND (g_estoque IS NULL OR g_estoque != 1)`
    );
    if (gErrado.length) rel.falha("V4", "hex_qualidade.parquet", "g_estoque deveria ser 1 em 2022", gErrado);
  }
}

function linhasNoMapa(totais, componente, periodoId) {
  return totais.totais.filter((t) => t.componente === componente && t.periodo === periodoId && t.no_mapa === true);
}

async function validarV5(conn, pasta, manifesto, totais, rel) {
  // Exatamente uma linha com no_mapa=true por componente × período.
  const combinacoes = new Set(totais.totais.map((t) => `${t.componente} ${t.periodo}`));
  for (const chave of combinacoes) {
    const [componente, periodo] = chave.split(" ");
    const linhas = linhasNoMapa(totais, componente, periodo);
    if (linhas.length !== 1) {
      rel.falha(
        "V5",
        "totais.json",
        `componente ${componente}, período ${periodo}: esperada 1 linha com no_mapa=true, encontradas ${linhas.length}`
      );
    }
  }

  const pHex = join(pasta, "hex.parquet").replace(/\\/g, "/");
  if (!existsSync(join(pasta, "hex.parquet"))) return;
  const somas = await consultar(
    conn,
    `SELECT periodo, componente, SUM(absoluto) AS soma FROM read_parquet('${pHex}') GROUP BY periodo, componente`
  );
  for (const { periodo, componente, soma } of somas) {
    const [t] = linhasNoMapa(totais, componente, periodo);
    if (!t) continue;
    const erro = Math.abs(Number(soma) - t.total) / Math.max(Math.abs(t.total), 1e-9);
    if (erro > 1e-6) {
      rel.falha("V5", "hex.parquet / totais.json", `componente ${componente}, período ${periodo}: soma ${soma} vs totais (no_mapa) ${t.total}`);
    }
  }
}

async function validarV6(conn, pasta, totais, rel) {
  const pBase = join(pasta, "hex_base.parquet").replace(/\\/g, "/");
  if (!existsSync(join(pasta, "hex_base.parquet"))) return;
  const somas = await consultar(
    conn,
    `SELECT periodo, SUM(domicilios) AS soma FROM read_parquet('${pBase}') GROUP BY periodo`
  );
  for (const { periodo, soma } of somas) {
    const d = totais.domicilios.find((x) => x.periodo === periodo);
    if (!d) continue;
    const erro = Math.abs(Number(soma) - d.total) / Math.max(Math.abs(d.total), 1e-9);
    if (erro > 1e-6) {
      rel.falha("V6", "hex_base.parquet / totais.json", `período ${periodo}: soma domicílios ${soma} vs totais ${d.total}`);
    }
  }
}

async function validarV7(conn, pasta, rel) {
  const pHex = join(pasta, "hex.parquet").replace(/\\/g, "/");
  if (!existsSync(join(pasta, "hex.parquet"))) return;
  const violacoes = await consultar(
    conn,
    `SELECT h3, periodo, componente, absoluto, minimo, maximo FROM read_parquet('${pHex}')
     WHERE (minimo IS NOT NULL AND absoluto IS NOT NULL AND minimo > absoluto)
        OR (maximo IS NOT NULL AND absoluto IS NOT NULL AND maximo < absoluto)
        OR (absoluto IS NULL AND (minimo IS NOT NULL OR maximo IS NOT NULL))`
  );
  if (violacoes.length) rel.falha("V7", "hex.parquet", "minimo <= absoluto <= maximo violado, ou faixa não nula com absoluto nulo", violacoes);
}

async function validarV8(conn, pasta, rel) {
  const pHex = join(pasta, "hex.parquet").replace(/\\/g, "/");
  const pBase = join(pasta, "hex_base.parquet").replace(/\\/g, "/");
  if (!existsSync(join(pasta, "hex.parquet")) || !existsSync(join(pasta, "hex_base.parquet"))) return;
  const linhas = await consultar(
    conn,
    `SELECT h.h3, h.periodo, h.componente, h.absoluto, h.relativo, b.domicilios
     FROM read_parquet('${pHex}') h
     JOIN read_parquet('${pBase}') b ON h.h3 = b.h3 AND h.periodo = b.periodo`
  );
  const erros = [];
  for (const l of linhas) {
    const dom = l.domicilios == null ? null : Number(l.domicilios);
    if (dom == null) {
      if (l.relativo != null) erros.push(l);
      continue;
    }
    if (dom <= 0) continue;
    const esperado = l.absoluto == null ? null : 100 * Number(l.absoluto) / dom;
    if (esperado == null) {
      if (l.relativo != null) erros.push(l);
      continue;
    }
    if (l.relativo == null || Math.abs(Number(l.relativo) - esperado) > 1e-9) erros.push(l);
  }
  if (erros.length) rel.falha("V8", "hex.parquet", "relativo != 100×absoluto÷domicilios (tolerância 1e-9)", erros);
}

async function colunasDeTodosParquet(conn, pasta, rel) {
  const arquivos = [
    "hex.parquet", "hex_base.parquet", "hex_qualidade.parquet",
    "hex_atributos.parquet", "contexto.parquet", "ap.parquet",
    "lisa_hex.parquet", "lisa_grupos.parquet", "cadunico_hex.parquet", "cadunico_grupos.parquet", "cadunico_areas.parquet",
  ];
  for (const nome of arquivos) {
    const caminho = join(pasta, nome);
    if (!existsSync(caminho)) continue;
    const colunas = await descreverParquet(conn, caminho);
    const proibidas = colunas.filter((c) => COLUNAS_PROIBIDAS.has(c.nome.toLowerCase()));
    if (proibidas.length) {
      rel.falha("V11", nome, "coluna proibida (microdado)", proibidas.map((c) => c.nome));
    }
  }
}

function validarV9(manifesto, totais, qualidade, dados, rel) {
  const todasMarcas = [];
  for (const p of manifesto.periodos ?? []) for (const m of p.marcas ?? []) todasMarcas.push(["manifesto.periodos", m]);
  for (const t of totais?.totais ?? []) for (const m of t.marcas ?? []) todasMarcas.push(["totais.totais", m]);
  for (const mu of totais?.mudancas ?? []) for (const m of mu.marcas ?? []) todasMarcas.push(["totais.mudancas", m]);
  for (const f of qualidade?.fontes ?? []) for (const m of f.marcas ?? []) todasMarcas.push(["qualidade.fontes", m]);
  const invalidas = todasMarcas.filter(([, m]) => !MARCAS_VALIDAS.has(m));
  if (invalidas.length) {
    rel.falha("V9", "vários", "marca fora do vocabulário fechado", invalidas.map(([o, m]) => `${o}: ${m}`));
  }
}

async function validarV9Hex(conn, pasta, rel) {
  const pHex = join(pasta, "hex.parquet").replace(/\\/g, "/");
  if (!existsSync(join(pasta, "hex.parquet"))) return;
  const linhas = await consultar(conn, `SELECT DISTINCT marcas FROM read_parquet('${pHex}') WHERE marcas != ''`);
  const invalidas = [];
  for (const { marcas } of linhas) {
    for (const codigo of String(marcas).split(";")) {
      if (codigo && !MARCAS_VALIDAS.has(codigo)) invalidas.push(codigo);
    }
  }
  if (invalidas.length) rel.falha("V9", "hex.parquet", "marca fora do vocabulário fechado", invalidas);
}

async function validarV9HexAtributos(conn, pasta, manifesto, rel) {
  const pAtr = join(pasta, "hex_atributos.parquet").replace(/\\/g, "/");
  if (!existsSync(join(pasta, "hex_atributos.parquet"))) return;
  const idsValidos = new Set((manifesto.recortes ?? []).map((r) => r.id));
  const linhas = await consultar(
    conn,
    `SELECT DISTINCT recortes FROM read_parquet('${pAtr}') WHERE recortes != ''`
  );
  const idsDesconhecidos = [];
  for (const { recortes } of linhas) {
    for (const id of String(recortes).split(";")) {
      if (id && !idsValidos.has(id)) idsDesconhecidos.push(id);
    }
  }
  if (idsDesconhecidos.length) {
    rel.falha("V9", "hex_atributos.parquet", "id de recortes fora de manifesto.recortes", idsDesconhecidos);
  }

  const foraDoMinimo = await consultar(
    conn,
    `SELECT h3, n_aps, n_municipios FROM read_parquet('${pAtr}') WHERE n_aps < 1 OR n_municipios < 1`
  );
  if (foraDoMinimo.length) {
    rel.falha("V9", "hex_atributos.parquet", "n_aps ou n_municipios menor que 1", foraDoMinimo);
  }
}

async function validarV10(pasta, manifesto, modelo, rel) {
  if (manifesto.publico !== true) return;
  for (const [componente, bloco] of Object.entries(modelo ?? {})) {
    if (bloco && typeof bloco === "object" && "interno" in bloco) {
      rel.falha("V10", "modelo.json", `pacote público com chave 'interno' em ${componente}`);
    }
  }
  if (manifesto.d17_conferido !== true) {
    rel.falha("V10", "manifesto.json", "pacote público precisa declarar manifesto.d17_conferido = true");
  }
}

function caminhoSql(pasta, nome) {
  return join(pasta, nome).replace(/\\/g, "/").replace(/'/g, "''");
}

async function validarV13(conn, pasta, manifesto, rel) {
  const nomes = ["lisa_hex.parquet", "lisa_grupos.parquet", "hex.parquet", "hex_base.parquet", "hex_atributos.parquet"];
  if (!nomes.every((n) => existsSync(join(pasta, n)))) return;
  const [lh, lg, hx, base, atr] = nomes.map((n) => `read_parquet('${caminhoSql(pasta, n)}')`);

  const [contas] = await consultar(
    conn,
    `SELECT (SELECT COUNT(*) FROM ${lh})::BIGINT AS linhas,
            (SELECT COUNT(*) FROM (SELECT DISTINCT h3, periodo, componente, medida FROM ${lh}))::BIGINT AS unicas,
            (SELECT COUNT(*) FROM ${atr})::BIGINT AS n_hex,
            (SELECT COUNT(*) FROM (SELECT DISTINCT h3 FROM ${lh} WHERE h3 NOT IN (SELECT h3 FROM ${atr})))::BIGINT AS estranhos`
  );
  const esperado = Number(contas.n_hex) * manifesto.periodos.length * 4 * 2;
  if (Number(contas.linhas) !== esperado || Number(contas.unicas) !== esperado || Number(contas.estranhos) !== 0) {
    rel.falha("V13", "lisa_hex.parquet", `esperadas ${esperado} linhas únicas dos hexágonos do pacote, há ${contas.linhas}`);
  }

  const lista = (itens) => itens.map((c) => `'${c}'`).join(", ");
  const classes = await consultar(
    conn,
    `SELECT h3, classe, grupo FROM ${lh}
     WHERE classe NOT IN (${lista(CLASSES_LISA)}) OR (grupo > 0) != (classe IN (${lista(CLASSES_DE_GRUPO)})) LIMIT 5`
  );
  if (classes.length) rel.falha("V13", "lisa_hex.parquet", "classe fora do vocabulário ou grupo incoerente", classes.map((c) => `${c.h3} ${c.classe}`));

  // valor do mapa por hexágono × período × componente (total = soma dos três, nulo se algum é nulo)
  const mapa = `
    WITH m AS (
      SELECT h3, periodo, componente, absoluto FROM ${hx}
      UNION ALL
      SELECT h3, periodo, 'total', CASE WHEN COUNT(absoluto) = 3 THEN SUM(absoluto) END FROM ${hx} GROUP BY h3, periodo
    ),
    j AS (
      SELECT l.*, m.absoluto AS abs_mapa, b.domicilios FROM ${lh} l
      LEFT JOIN m ON m.h3 = l.h3 AND m.periodo = l.periodo AND m.componente = l.componente
      LEFT JOIN ${base} b ON b.h3 = l.h3 AND b.periodo = l.periodo
      WHERE l.classe != 'fora'
    )`;
  const valores = await consultar(
    conn,
    `${mapa}, c AS (SELECT *, CASE WHEN medida = 'absoluto' THEN abs_mapa ELSE 100 * abs_mapa / domicilios END AS certo FROM j)
     SELECT h3, periodo, componente FROM c
     WHERE valor IS NULL OR certo IS NULL OR abs(valor - certo) / greatest(abs(certo), 1) > 1e-6 LIMIT 5`
  );
  if (valores.length) rel.falha("V13", "lisa_hex.parquet", "valor diferente do hex.parquet", valores.map((v) => `${v.h3} ${v.periodo} ${v.componente}`));

  const grupos = await consultar(
    conn,
    `${mapa},
     h AS (SELECT componente, medida, periodo, classe, grupo, COUNT(*) AS n, SUM(abs_mapa) AS a, SUM(domicilios) AS d
           FROM j WHERE grupo > 0 GROUP BY ALL),
     g AS (SELECT * FROM ${lg} WHERE periodo_serie = periodo AND componente_serie = componente)
     SELECT * FROM h FULL OUTER JOIN g USING (componente, medida, periodo, classe, grupo)
     WHERE h.n IS NULL OR g.n_hex IS NULL OR h.n != g.n_hex
        OR abs(g.absoluto - h.a) / greatest(abs(h.a), 1) > 1e-6
        OR abs(g.domicilios - h.d) / greatest(abs(h.d), 1) > 1e-6
     LIMIT 5`
  );
  if (grupos.length) rel.falha("V13", "lisa_grupos.parquet", "grupos ou somas diferentes dos do lisa_hex", grupos.map((g) => `${g.componente} ${g.periodo} ${g.grupo}`));
  const [rep] = await consultar(
    conn,
    `SELECT COUNT(*)::BIGINT - COUNT(DISTINCT (componente, medida, periodo, classe, grupo, periodo_serie, componente_serie))::BIGINT AS n FROM ${lg}`
  );
  if (Number(rep.n) !== 0) rel.falha("V13", "lisa_grupos.parquet", "linha de grupo repetida");
}

async function validarV14(conn, pasta, cad, rel) {
  const nomes = ["cadunico_hex.parquet", "cadunico_grupos.parquet", "hex_atributos.parquet"];
  if (!cad || !nomes.every((n) => existsSync(join(pasta, n)))) return;
  const [ch, cg, atr] = nomes.map((n) => `read_parquet('${caminhoSql(pasta, n)}')`);
  const ids = new Set(["consideradas", ...(cad.indicadores ?? []).map((i) => i.id)]);
  const [c] = await consultar(
    conn,
    `SELECT (SELECT COUNT(*) FROM ${ch})::BIGINT AS linhas,
            (SELECT COUNT(*) FROM (SELECT DISTINCT h3, indicador FROM ${ch}))::BIGINT AS unicas,
            (SELECT COUNT(*) FROM ${atr})::BIGINT AS n_hex,
            (SELECT COUNT(*) FROM (SELECT DISTINCT h3 FROM ${ch} WHERE h3 NOT IN (SELECT h3 FROM ${atr})))::BIGINT AS estranhos,
            (SELECT SUM(familias_base) FROM ${ch} WHERE indicador = 'consideradas') AS soma`
  );
  const indicadores = (await consultar(conn, `SELECT DISTINCT indicador FROM ${ch}`)).map((r) => r.indicador);
  const esperado = Number(c.n_hex) * ids.size;
  if (Number(c.linhas) !== esperado || Number(c.unicas) !== esperado || Number(c.estranhos) !== 0 || indicadores.some((i) => !ids.has(i))) {
    rel.falha("V14", "cadunico_hex.parquet", "grade hexágono × indicador incompleta");
  }
  const minimo = Number(cad.min_familias ?? 0);
  for (const [nome, tabela] of [["cadunico_hex.parquet", ch], ["cadunico_grupos.parquet", cg]]) {
    const [r] = await consultar(
      conn,
      `SELECT COUNT(*) FILTER (WHERE familias_base < ${minimo} - 1e-9 AND (familias IS NOT NULL OR fracao IS NOT NULL))::BIGINT AS poucas,
              COUNT(*) FILTER (WHERE fracao IS NOT NULL AND (fracao < 0 OR fracao > 1
                OR coalesce(abs(fracao - least(greatest(familias / familias_base, 0), 1)) > 1e-9, TRUE)))::BIGINT AS erradas
       FROM ${tabela} WHERE indicador != 'consideradas'`
    );
    if (Number(r.poucas)) rel.falha("V14", nome, `valor publicado com menos de ${minimo} famílias`);
    if (Number(r.erradas)) rel.falha("V14", nome, "fração incoerente com as contagens");
  }
  const alvo = Number(cad.cobertura?.familias_nos_hexagonos ?? 0);
  if (Math.abs(Number(c.soma) - alvo) / Math.max(1, Math.abs(alvo)) > 1e-6) {
    rel.falha("V14", "cadunico_hex.parquet", "soma das famílias difere do cadunico.json");
  }
}

/** Taxa do cadastro por 100 domicílios: conta coerente, corte mínimo e áreas iguais à soma dos hexágonos. */
// Ajuste da área (1.4): modelo × fator = direta; motor = direta × ajuste do
// total; e, sem área escondida, Σ direta × taxa × ajuste = total do mapa.
async function validarV16(conn, pasta, manifesto, totais, rel) {
  if (!existsSync(join(pasta, "ap.parquet"))) return;
  const ap = `read_parquet('${caminhoSql(pasta, "ap.parquet")}')`;
  const falha = (m, ex) => rel.falha("V16", "ap.parquet", m, ex);
  const difere = (a, b) => `abs((${a}) - (${b})) > 1e-6 * greatest(abs(${b}), 1)`;
  const [r] = await consultar(
    conn,
    `SELECT
       COUNT(*) FILTER (WHERE direta IS NULL AND (fator_ap IS NOT NULL OR motor_2022 IS NOT NULL))::BIGINT AS escondidas,
       COUNT(*) FILTER (WHERE direta IS NOT NULL AND (fator_ap IS NULL OR modelo_2022 IS NULL OR motor_2022 IS NULL))::BIGINT AS faltando,
       COUNT(*) FILTER (WHERE ${difere("modelo_2022 * fator_ap", "direta")})::BIGINT AS conta,
       COUNT(*) FILTER (WHERE ${difere("motor_2022", "direta * fator_total")})::BIGINT AS motor,
       COUNT(*) FILTER (WHERE (componente = 'onus') != (taxa_onus IS NOT NULL)
         OR taxa_onus <= 0 OR taxa_onus > 1)::BIGINT AS taxa,
       COUNT(DISTINCT taxa_onus)::BIGINT AS taxas
     FROM ${ap}`
  );
  if (Number(r.escondidas)) falha("fator ou motor publicado em área sem direta");
  if (Number(r.faltando)) falha("área com direta e sem modelo ou fator");
  if (Number(r.conta)) falha("modelo_2022 × fator_ap difere da direta");
  if (Number(r.motor)) falha("motor_2022 difere de direta × fator_total");
  if (Number(r.taxa) || Number(r.taxas) > 1) falha("taxa_onus: uma só, entre 0 e 1, e apenas no ônus");
  const somas = await consultar(
    conn,
    `SELECT componente, COUNT(DISTINCT fator_total)::BIGINT AS n, MIN(fator_total) AS menor,
       COUNT(*) FILTER (WHERE modelo_2022 > 0 AND direta IS NULL)::BIGINT AS ocultas,
       SUM(direta * coalesce(taxa_onus, 1) * fator_total) AS soma
     FROM ${ap} GROUP BY componente`
  );
  const temAncora = manifesto.periodos.some((p) => p.id === "2022");
  for (const s of somas) {
    if (Number(s.n) !== 1 || !(Number(s.menor) > 0)) {
      falha(`fator_total de ${s.componente} tem que ser um só e positivo`);
      continue;
    }
    if (!temAncora || Number(s.ocultas)) continue;
    const doMapa = (totais?.totais ?? []).filter((t) => t.componente === s.componente && t.periodo === "2022" && t.no_mapa);
    if (doMapa.length !== 1) continue;
    const alvo = Number(doMapa[0].total);
    if (Math.abs(Number(s.soma) - alvo) > 1e-6 * Math.max(1, Math.abs(alvo))) {
      falha(`${s.componente}: Σ direta × ajustes difere do total do mapa`, [{ soma: Number(s.soma), total: alvo }]);
    }
  }
}

async function validarV15(conn, pasta, cad, rel) {
  const nomes = ["cadunico_hex.parquet", "cadunico_areas.parquet", "hex_atributos.parquet"];
  if (!cad || !nomes.every((n) => existsSync(join(pasta, n)))) return;
  const [ch, ca, atr] = nomes.map((n) => `read_parquet('${caminhoSql(pasta, n)}')`);
  const minimo = Number(cad.min_familias ?? 0);
  for (const [nome, tabela] of [["cadunico_hex.parquet", ch], ["cadunico_areas.parquet", ca]]) {
    const [r] = await consultar(
      conn,
      `SELECT COUNT(*) FILTER (WHERE indicador != 'consideradas' AND familias_base < ${minimo} - 1e-9
                AND (familias_taxa IS NOT NULL OR taxa IS NOT NULL))::BIGINT AS poucas,
              COUNT(*) FILTER (WHERE taxa IS NOT NULL AND (domicilios_ibge < 1
                OR coalesce(abs(taxa - 100 * familias_taxa / domicilios_ibge)
                   > 1e-9 * greatest(abs(100 * familias_taxa / domicilios_ibge), 1), TRUE)))::BIGINT AS erradas
       FROM ${tabela}`
    );
    if (Number(r.poucas)) rel.falha("V15", nome, `taxa publicada com menos de ${minimo} famílias`);
    if (Number(r.erradas)) rel.falha("V15", nome, "taxa incoerente com famílias e domicílios");
  }
  const linhas = await consultar(
    conn,
    `WITH h AS (SELECT c.*, a.ap_cod FROM ${ch} c LEFT JOIN ${atr} a ON a.h3 = c.h3),
     s AS (
       SELECT 'ap' AS nivel, CAST(ap_cod AS VARCHAR) AS cod, indicador, SUM(domicilios_ibge) AS d, SUM(familias_base) AS b
       FROM h WHERE ap_cod IS NOT NULL GROUP BY ALL
       UNION ALL
       SELECT 'dominio', 'dominio', indicador, SUM(domicilios_ibge), SUM(familias_base) FROM h GROUP BY ALL
     )
     SELECT coalesce(s.nivel, t.nivel) AS nivel, coalesce(s.cod, t.cod) AS cod, coalesce(s.indicador, t.indicador) AS indicador
     FROM s FULL OUTER JOIN ${ca} t ON t.nivel = s.nivel AND t.cod = s.cod AND t.indicador = s.indicador
     WHERE s.d IS NULL OR t.domicilios_ibge IS NULL
        OR abs(t.domicilios_ibge - s.d) / greatest(abs(s.d), 1) > 1e-6
        OR abs(t.familias_base - s.b) / greatest(abs(s.b), 1) > 1e-6
     LIMIT 5`
  );
  if (linhas.length) rel.falha("V15", "cadunico_areas.parquet", "linhas ou somas diferentes das dos hexágonos", linhas.map((l) => `${l.nivel} ${l.cod} ${l.indicador}`));
  const [rep] = await consultar(conn, `SELECT COUNT(*)::BIGINT - COUNT(DISTINCT (nivel, cod, indicador))::BIGINT AS n FROM ${ca}`);
  if (Number(rep.n) !== 0) rel.falha("V15", "cadunico_areas.parquet", "linha de área repetida");
}

async function validarV12(pasta, rel) {
  const pHex = join(pasta, "hex.parquet");
  if (existsSync(pHex)) {
    const tamanho = statSync(pHex).size;
    if (tamanho > 5 * 1024 * 1024) rel.falha("V12", "hex.parquet", `${tamanho} bytes > 5 MB`);
  }
  const total = somaTamanhoPasta(pasta);
  if (total > 20 * 1024 * 1024) rel.falha("V12", pasta, `pacote inteiro ${total} bytes > 20 MB`);
}

// Contrato 1.5. V17: componente com modelo declara a máscara D17 por número de
// domicílios; componente sem modelo não traz o campo.
export function validarV17(modelo, rel) {
  if (!modelo) return;
  for (const [comp, m] of Object.entries(modelo)) {
    if (m?.usado === true && m.mascara_d17 !== "domicilios") rel.falha("V17", "modelo.json", `${comp}: tem modelo e não declara mascara_d17 = "domicilios"`);
    if (m?.usado !== true && "mascara_d17" in (m ?? {})) rel.falha("V17", "modelo.json", `${comp}: sem modelo e com mascara_d17`);
  }
}

// V18: categorias.json tem uma linha por par (variavel, rotulo) das curvas.
export function validarV18(modelo, categorias, rel) {
  if (!modelo || !Array.isArray(categorias)) return;
  const chave = (v, r) => JSON.stringify([v, r]);
  const curvas = new Set(Object.values(modelo).flatMap((m) => (m?.curvas ?? []).map((c) => chave(c.variavel, c.rotulo))));
  const linhas = categorias.map((l) => chave(l.variavel, l.rotulo));
  const vistas = new Set();
  const repetidas = linhas.filter((k) => vistas.size === vistas.add(k).size);
  if (repetidas.length) rel.falha("V18", "categorias.json", "par (variavel, rotulo) repetido", repetidas);
  const semNome = categorias.filter((l) => !String(l.nome ?? "").trim()).map((l) => chave(l.variavel, l.rotulo));
  if (semNome.length) rel.falha("V18", "categorias.json", "linha sem nome", semNome);
  const semCurva = [...vistas].filter((k) => !curvas.has(k));
  if (semCurva.length) rel.falha("V18", "categorias.json", "linha sem curva publicada", semCurva);
  const semLinha = [...curvas].filter((k) => !vistas.has(k));
  if (semLinha.length) rel.falha("V18", "categorias.json", "curva sem linha no categorias.json", semLinha);
}

// V19: componente com modelo traz ponto_de_partida numérico; sem modelo, não.
export function validarV19(modelo, rel) {
  if (!modelo) return;
  for (const [comp, m] of Object.entries(modelo)) {
    if (m?.usado === true && !(typeof m.ponto_de_partida === "number" && Number.isFinite(m.ponto_de_partida))) rel.falha("V19", "modelo.json", `${comp}: tem modelo e não traz ponto_de_partida numérico`);
    if (m?.usado !== true && "ponto_de_partida" in (m ?? {})) rel.falha("V19", "modelo.json", `${comp}: sem modelo e com ponto_de_partida`);
  }
}

// Contrato 1.6: ficha do hexágono. Os quatro arquivos já passaram pela V1
// (colunas e tipos); aqui só as contas e a ocultação.
const FICHA = ["ficha_conta.parquet", "ficha_setores.parquet", "ficha_perfil.parquet", "ficha_contrib.parquet"];
const temFicha = (pasta) => FICHA.every((f) => existsSync(join(pasta, f)));
const rp = (pasta, f) => `read_parquet('${caminhoSql(pasta, f)}')`;

// V20: ponto de partida + Σ pontos das variáveis = 100 × (modelo − corte) ÷ domicílios.
export async function validarV20(conn, pasta, modelo, rel) {
  if (!temFicha(pasta) || !modelo) return;
  const conta = rp(pasta, "ficha_conta.parquet");
  const contrib = rp(pasta, "ficha_contrib.parquet");
  const falha = (m, ex) => rel.falha("V20", "ficha_contrib.parquet", m, ex);
  const [rep] = await consultar(
    conn,
    `SELECT (SELECT COUNT(*) - COUNT(DISTINCT (h3, componente)) FROM ${conta})::BIGINT AS conta,
            (SELECT COUNT(*) - COUNT(DISTINCT (h3, componente, variavel)) FROM ${contrib})::BIGINT AS contrib`
  );
  if (Number(rep.conta)) falha("chave hexágono × componente repetida na ficha_conta");
  if (Number(rep.contrib)) falha("chave hexágono × componente × variável repetida");
  for (const [comp, m] of Object.entries(modelo)) {
    if (m?.usado !== true) continue;
    const c = comp.replaceAll("'", "''");
    const [grade] = await consultar(
      conn,
      `SELECT COUNT(DISTINCT n)::BIGINT AS tamanhos FROM
         (SELECT h3, COUNT(*) AS n FROM ${contrib} WHERE componente = '${c}' GROUP BY h3)`
    );
    if (Number(grade.tamanhos) > 1) falha(`${comp}: lista de variáveis diferente entre hexágonos`);
    const ruins = await consultar(
      conn,
      `WITH s AS (
         SELECT h3, SUM(pontos) FILTER (WHERE variavel <> 'ponto_de_partida') AS soma,
                MAX(pontos) FILTER (WHERE variavel = 'ponto_de_partida') AS partida
         FROM ${contrib} WHERE componente = '${c}' GROUP BY h3)
       SELECT k.h3, s.partida, s.soma, 100 * (k.modelo - k.corte) / k.domicilios AS esperado
       FROM ${conta} k LEFT JOIN s USING (h3)
       WHERE k.componente = '${c}' AND k.modelo IS NOT NULL AND k.corte IS NOT NULL AND k.domicilios > 0
         AND (s.partida IS NULL OR abs(s.partida + coalesce(s.soma, 0) - 100 * (k.modelo - k.corte) / k.domicilios) > 1e-9)
       LIMIT 5`
    );
    if (ruins.length) falha(`${comp}: ponto de partida + Σ variáveis difere de 100 × (modelo − corte) ÷ domicílios`, ruins);
  }
}

// V21: mapa da ficha = absoluto 2022 do hex.parquet = (apos_parte_onus + teto) × fator_total.
export async function validarV21(conn, pasta, manifesto, rel) {
  if (!temFicha(pasta)) return;
  const ancora = manifesto.periodos.find((p) => p.tipo === "ano" && (p.anos ?? []).includes(2022));
  if (!ancora) return; // já relatado pela V4
  const falha = (m, ex) => rel.falha("V21", "ficha_conta.parquet", m, ex);
  const difere = (a, b) => `abs((${a}) - (${b})) > 1e-6 * greatest(abs(${b}), 1)`;
  const [r] = await consultar(
    conn,
    `SELECT
       COUNT(*) FILTER (WHERE k.mapa IS NOT NULL AND x.absoluto IS NOT NULL AND ${difere("k.mapa", "x.absoluto")})::BIGINT AS mapa,
       COUNT(*) FILTER (WHERE (k.mapa IS NULL) <> (x.absoluto IS NULL))::BIGINT AS nulos,
       COUNT(*) FILTER (WHERE k.mapa IS NOT NULL AND k.apos_parte_onus IS NOT NULL AND k.teto IS NOT NULL
         AND ${difere("(k.apos_parte_onus + k.teto) * k.fator_total", "k.mapa")})::BIGINT AS cadeia
     FROM ${rp(pasta, "ficha_conta.parquet")} k
     LEFT JOIN (SELECT h3, componente, absoluto FROM ${rp(pasta, "hex.parquet")} WHERE periodo = '${String(ancora.id).replaceAll("'", "''")}') x
       USING (h3, componente)`
  );
  if (Number(r.mapa)) falha(`mapa difere do absoluto de 2022 do hex.parquet em ${r.mapa} linha(s)`);
  if (Number(r.nulos)) falha(`mapa nulo onde o hex.parquet tem valor (ou o contrário) em ${r.nulos} linha(s)`);
  if (Number(r.cadeia)) falha(`mapa ≠ (apos_parte_onus + teto) × fator_total em ${r.cadeia} linha(s)`);
}

// V22: Σ teto por componente = 0 (o teto só move domicílios entre pedaços).
export async function validarV22(conn, pasta, rel) {
  if (!temFicha(pasta)) return;
  const linhas = await consultar(
    conn,
    `SELECT componente, SUM(teto) AS teto, SUM(mapa) AS total FROM ${rp(pasta, "ficha_conta.parquet")} GROUP BY componente`
  );
  for (const l of linhas) {
    if (l.teto !== null && Math.abs(Number(l.teto)) > 1e-6 * Math.max(1, Math.abs(Number(l.total)))) {
      rel.falha("V22", "ficha_conta.parquet", `${l.componente}: Σ teto ≠ 0`, [{ teto: Number(l.teto), total: Number(l.total) }]);
    }
  }
}

// V23: ocultação coerente e perfil só com categorias publicadas.
export async function validarV23(conn, pasta, categorias, rel) {
  if (!temFicha(pasta) || !Array.isArray(categorias)) return;
  const perfil = rp(pasta, "ficha_perfil.parquet");
  const falha = (arq, m, ex) => rel.falha("V23", arq, m, ex);
  const [o] = await consultar(
    conn,
    `SELECT COUNT(*)::BIGINT AS n FROM ${rp(pasta, "ficha_setores.parquet")}
     WHERE domicilios IS NOT NULL AND h3 IN (SELECT h3 FROM ${rp(pasta, "ficha_conta.parquet")} WHERE oculto)`
  );
  if (Number(o.n)) falha("ficha_setores.parquet", `${o.n} setor(es) com domicílios em hexágono oculto`);
  const somas = await consultar(
    conn,
    `SELECT h3, variavel, SUM(valor) AS soma FROM ${perfil}
     WHERE regexp_full_match(variavel, 'd[0-9]{4}') GROUP BY h3, variavel HAVING abs(SUM(valor) - 1) > 1e-9 LIMIT 5`
  );
  if (somas.length) falha("ficha_perfil.parquet", "frações de uma variável do Censo não somam 1 no hexágono", somas);
  const [d] = await consultar(
    conn,
    `SELECT (COUNT(*) - COUNT(DISTINCT (h3, variavel)))::BIGINT AS n FROM ${perfil} WHERE NOT regexp_full_match(variavel, 'd[0-9]{4}')`
  );
  if (Number(d.n)) falha("ficha_perfil.parquet", "variável de território com mais de uma linha no hexágono");
  const pares = new Set(categorias.map((l) => JSON.stringify([l.variavel, l.rotulo])));
  const usados = await consultar(conn, `SELECT DISTINCT variavel, rotulo FROM ${perfil}`);
  const fora = usados.filter((u) => !pares.has(JSON.stringify([u.variavel, u.rotulo])));
  if (fora.length) falha("ficha_perfil.parquet", "par (variavel, rotulo) fora do categorias.json", fora.slice(0, 5));
}

function somaTamanhoPasta(pasta) {
  let total = 0;
  function andar(p) {
    for (const nome of readdirSync(p, { withFileTypes: true })) {
      const caminho = join(p, nome.name);
      if (nome.isDirectory()) andar(caminho);
      else total += statSync(caminho).size;
    }
  }
  andar(pasta);
  return total;
}

export async function validarPacote(pasta) {
  const rel = new Relatorio();
  if (!existsSync(pasta)) {
    rel.falha("V1", pasta, "pasta do pacote não existe");
    return rel;
  }

  const dados = await validarEsquemasJSON(pasta, rel);
  const manifesto = dados["manifesto.json"];
  if (!manifesto) {
    return rel;
  }

  // Cada passo roda isolado: um Parquet corrompido/ilegível não deve
  // interromper a checagem das demais regras.
  async function passo(regra, fn) {
    try {
      await fn();
    } catch (e) {
      rel.falha(regra, pasta, `erro ao checar: ${e.message}`);
    }
  }

  const conn = await conectarDuckDB();
  try {
    await passo("V1", () => validarEsquemaParquet(conn, pasta, rel, dados._dirContrato));
    await passo("V2", () => validarV2(pasta, manifesto, rel));
    await passo("V3", () => validarV3(conn, pasta, manifesto, rel));
    await passo("V4", () => validarV4(conn, pasta, manifesto, rel));
    await passo("V5", () => validarV5(conn, pasta, manifesto, dados["totais.json"], rel));
    await passo("V6", () => validarV6(conn, pasta, dados["totais.json"], rel));
    await passo("V7", () => validarV7(conn, pasta, rel));
    await passo("V8", () => validarV8(conn, pasta, rel));
    await passo("V9", () => validarV9(manifesto, dados["totais.json"], dados["qualidade.json"], dados, rel));
    await passo("V9", () => validarV9Hex(conn, pasta, rel));
    await passo("V9", () => validarV9HexAtributos(conn, pasta, manifesto, rel));
    await passo("V10", () => validarV10(pasta, manifesto, dados["modelo.json"], rel));
    await passo("V11", () => colunasDeTodosParquet(conn, pasta, rel));
    await passo("V12", () => validarV12(pasta, rel));
    if (COM_ANALISES.has(manifesto.contrato)) {
      await passo("V13", () => validarV13(conn, pasta, manifesto, rel));
      await passo("V14", () => validarV14(conn, pasta, dados["cadunico.json"], rel));
    }
    if (COM_TAXA.has(manifesto.contrato)) {
      await passo("V15", () => validarV15(conn, pasta, dados["cadunico.json"], rel));
    }
    if (COM_AJUSTE.has(manifesto.contrato)) {
      await passo("V16", () => validarV16(conn, pasta, manifesto, dados["totais.json"], rel));
    }
    if (COM_CATEGORIAS.has(manifesto.contrato)) {
      await passo("V17", () => validarV17(dados["modelo.json"], rel));
      await passo("V18", () => validarV18(dados["modelo.json"], dados["categorias.json"], rel));
      await passo("V19", () => validarV19(dados["modelo.json"], rel));
    }
    if (COM_FICHA.has(manifesto.contrato)) {
      await passo("V20", () => validarV20(conn, pasta, dados["modelo.json"], rel));
      await passo("V21", () => validarV21(conn, pasta, manifesto, rel));
      await passo("V22", () => validarV22(conn, pasta, rel));
      await passo("V23", () => validarV23(conn, pasta, dados["categorias.json"], rel));
    }
  } finally {
    conn.closeSync?.();
  }

  return rel;
}

async function main() {
  const pasta = process.argv[2];
  if (!pasta) {
    console.error("Uso: node ferramentas/validar.mjs <pasta do pacote>");
    process.exit(2);
  }
  const rel = await validarPacote(pasta);
  rel.imprimir();
  process.exit(rel.ok() ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("validar.mjs")) {
  main();
}
