# Regras de validação do pacote v1.6 (além do esquema)

*Versão 1.6 = 1.5 + a ficha do hexágono no ano-âncora 2022, em quatro Parquet:
`ficha_conta` (a conta por hexágono e componente, do modelo ao mapa), `ficha_setores`
(os setores de cada hexágono), `ficha_perfil` (as frações das categorias publicadas e o
valor das variáveis de território) e `ficha_contrib` (quanto cada variável somou, em pontos
por 100 domicílios, a partir do ponto de partida). Num hexágono em que alguma categoria com
menos de 30 domicílios na amostra tem fração maior que zero (`oculto = true`), a ficha não
traz os domicílios por setor nem o perfil das variáveis com essa categoria. `contrato/v1/`
a `v1.5/` não mudam.*

*Versão 1.5 = 1.4 + `categorias.json` (o nome legível de cada categoria ou faixa das curvas do
modelo) e dois campos em cada componente com modelo do `modelo.json`: `mascara_d17`
("domicilios": nenhuma categoria das curvas vem de menos de 30 domicílios da amostra) e
`ponto_de_partida` (o intercepto do modelo). A contagem de domicílios usada para esconder
categorias não entra no pacote. `contrato/v1/` a `v1.4/` não mudam.*

*Versão 1.4 = 1.3 + a conta do ajuste da área em `ap.parquet`: `modelo_2022`, `fator_ap`,
`taxa_onus` e `fator_total`. `contrato/v1/`, `v1.1/`, `v1.2/` e `v1.3/` não mudam.*

Atenção: `motor_2022` (todas as versões) é `direta` × `fator_total`. Não é a previsão do
modelo, e no ônus conta os domicílios que podem ter ônus. O site não o apresenta como modelo.

*Versão 1.3 = 1.2 + taxa do Cadastro Único por 100 domicílios ocupados: três colunas novas em
`cadunico_hex.parquet` (`domicilios_ibge`, `familias_taxa`, `taxa`), um arquivo novo
(`cadunico_areas.parquet`, por área de ponderação e domínio) e, em `cadunico.json`,
`domicilios_ibge`, `georreferenciadas` e `diferenca`. `contrato/v1/`, `v1.1/` e `v1.2/` não
mudam; `ferramentas/validar.mjs` escolhe a pasta por `manifesto.contrato`.*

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
| V15 | `taxa` = 100 × `familias_taxa` ÷ `domicilios_ibge` (≤ 1e−9), nunca publicada com menos de `min_familias` famílias consideradas nem com menos de 1 domicílio; em `cadunico_areas`, uma linha por área × indicador, com domicílios e famílias consideradas iguais à soma dos hexágonos |
| V16 | `modelo_2022` × `fator_ap` = `direta` e `motor_2022` = `direta` × `fator_total` (≤ 1e−6); `fator_ap` e `motor_2022` nulos onde `direta` é nula; `taxa_onus` única, em (0, 1], só no ônus; `fator_total` único por componente; sem área escondida, Σ `direta` × `taxa_onus` × `fator_total` = total do mapa em 2022 |
| V17 | todo componente com `usado = true` tem `mascara_d17 = "domicilios"`; componente sem modelo não tem o campo |
| V18 | `categorias.json` tem uma linha por par (`variavel`, `rotulo`) das curvas do `modelo.json`: nenhuma curva sem linha, nenhuma linha sem curva, nenhum par repetido, nenhum `nome` vazio |
| V19 | todo componente com `usado = true` tem `ponto_de_partida` numérico; componente sem modelo não tem o campo |
| V20 | em todo hexágono × componente com modelo e domicílios: ponto de partida + Σ pontos das variáveis = 100 × (modelo − corte) ÷ domicílios (diferença até 1e-9); chaves sem repetição; a mesma lista de variáveis em todo hexágono |
| V21 | `mapa` da ficha = absoluto de 2022 do `hex.parquet` e `mapa` = (`apos_parte_onus` + `teto`) × `fator_total` (erro relativo até 1e-6) |
| V22 | Σ `teto` por componente no domínio = 0 (até 1e-6 do total do componente): o teto só move domicílios entre pedaços |
| V23 | hexágono oculto sem domicílios na `ficha_setores`; no perfil, as frações de cada variável do Censo somam 1 no hexágono; uma linha por variável de território; todo par (`variavel`, `rotulo`) do perfil está no `categorias.json` |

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
- **Taxa por 100 domicílios:** divisor = domicílios ocupados do Censo 2022 que o próprio
  ministério informa por setor (responsáveis pela família). **Diferença** = taxa do moradinha
  menos taxa do cadastro, em pontos; até `diferenca.faixa_parecidos` = "parecidos".
