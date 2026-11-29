# Regras de validação do pacote v1.2 (além do esquema)

*Versão 1.2 = 1.1 + dois conjuntos de arquivos calculados pelo moradinha, ambos obrigatórios:
agrupamentos (`lisa_hex.parquet`, `lisa_grupos.parquet`, `lisa.json`) e Cadastro Único
(`cadunico_hex.parquet`, `cadunico_grupos.parquet`, `cadunico.json`). `contrato/v1/` e
`contrato/v1.1/` não mudam; `ferramentas/validar.mjs` escolhe a pasta por `manifesto.contrato`.*

Implementadas em `ferramentas/validar.mjs`. `npm run validar -- <pasta do pacote>`
sai com código diferente de zero se qualquer regra falhar, imprimindo a regra, o
arquivo e até 5 exemplos.

| regra | conteúdo |
|---|---|
| V1 | todo arquivo obrigatório existe e passa no esquema JSON (Parquet: esquema de colunas e tipos, `contrato/v1/parquet.schema.json`) |
| V2 | sha256 de cada arquivo = `manifesto.arquivos` |
| V3 | todo `h3` é válido, da resolução `h3_resolucao`, sem repetição em `hex_atributos` |
| V4 | `hex.parquet` tem exatamente n_hex × n_periodos × n_componentes linhas; `hex_base` e `hex_qualidade`, n_hex × n_periodos; frações entre 0 e 1; `g_estoque` = 1 em 2022 |
| V5 | `totais` tem exatamente uma linha com `no_mapa = true` por componente × período; Σ `absoluto` por (período, componente) = `total` dessa linha, com erro relativo ≤ 1e−6 |
| V6 | Σ `domicilios` por período = `totais.domicilios`, erro relativo ≤ 1e−6 |
| V7 | `minimo` ≤ `absoluto` ≤ `maximo` onde os três existem; `minimo`/`maximo` nulos onde `absoluto` é nulo |
| V8 | `relativo` = 100 × `absoluto` ÷ `domicilios` (tolerância 1e−9) onde `domicilios` > 0; nulo onde `domicilios` é nulo |
| V9 | toda marca pertence ao vocabulário fechado (SPEC_00 §5.3); todo id em `hex_atributos.recortes` existe em `manifesto.recortes`; `n_aps` ≥ 1 e `n_municipios` ≥ 1 em todo hexágono |
| V10 | pacote com `publico = true` não tem a chave `interno` em `modelo.json`, e `ap.parquet` só tem `direta` em AP com ≥ 30 domicílios da amostra (campo `n_amostra` ausente do pacote público; a regra é conferida pelo moradinha e declarada em `manifesto.d17_conferido = true`) |
| V11 | nenhuma coluna com nome da lista proibida (abaixo) |
| V12 | `hex.parquet` ≤ 5 MB; pacote inteiro ≤ 20 MB |
| V13 | `lisa_hex` tem n_hex × n_periodos × 4 componentes × 2 medidas linhas únicas, com os hexágonos do pacote; `classe` no vocabulário; `grupo` > 0 só em `alto_alto` e `baixo_baixo`; `valor` igual ao do `hex.parquet` (≤ 1e−6); em `lisa_grupos`, número de hexágonos e somas de cada grupo iguais aos do `lisa_hex` |
| V14 | `cadunico_hex` tem n_hex × indicadores linhas únicas; nenhum valor com menos de `min_familias` famílias; `fracao` = `familias` ÷ `familias_base` (≤ 1e−9); soma das famílias consideradas = `cadunico.json` |

## Vocabulário de marcas (fechado)

`total_fragil`, `mudanca_no_ruido`, `fonte_estoque_diferente`, `media_inclui_fonte_diferente`,
`precariedade_provisoria_sem_faixa`, `ap_ressalva`, `parcial_sigilo`, `sem_dado`.

Código fora desta lista invalida o pacote (V9). Rótulos ficam em `src/js/util/marcas.js`.

## Lista de colunas proibidas (V11)

Microdado nunca entra no pacote (SPEC_00 regra inviolável 4). Nenhum arquivo Parquet
do pacote pode ter coluna com um destes nomes (comparação exata, case-insensitive):

```
domicilio_id
pessoa
pessoa_id
v0001
v0002
v0003
v0004
v1008
v2005
v2007
v2009
v2010
uf
upa
estrato
peso_pessoa
peso_domicilio
n_amostra
```

Esta lista é conferida contra as colunas de **todos** os Parquet do pacote
(`hex`, `hex_base`, `hex_qualidade`, `hex_atributos`, `contexto`, `ap`), não só
os citados na SPEC_00 como exemplo.

## Agrupamentos e Cadastro Único (o que são)

- **Agrupamentos:** I de Moran local (LISA), 6 vizinhos encostados, permutação condicional com
  semente fixa e correção de Benjamini-Hochberg em cada mapa. Classes: `alto_alto`,
  `baixo_baixo`, `alto_baixo`, `baixo_alto`, `sem_marca`, `fora`. Grupo = hexágonos marcados
  do mesmo tipo (`alto_alto` ou `baixo_baixo`) que se encostam.
- **Cadastro Único:** famílias por setor preliminar do Mapa Social do Ministério do
  Desenvolvimento Social, repartidas nos hexágonos pelos endereços residenciais do CNEFE.
  Dado público agregado; percentual escondido abaixo de `min_familias`.
