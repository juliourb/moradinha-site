"""Gera o pacote de teste 1.6: o ficticio15 com a ficha do hexágono INVENTADA,
mas coerente com as regras V20 a V23 (a conta fecha no mapa do ficticio15).
Setores, frações, contribuições, fatores e a ocultação são inventados; os
números do mapa são os do ficticio15."""
import hashlib, json, shutil
from pathlib import Path

import numpy as np
import pandas as pd

raiz = Path(__file__).resolve().parents[1] / "pacotes" / "al_rm_maceio"
origem, destino = raiz / "ficticio15", raiz / "ficticio16"
shutil.rmtree(destino, ignore_errors=True)
shutil.copytree(origem, destino)
rng = np.random.default_rng(16)

modelo = json.loads((destino / "modelo.json").read_text(encoding="utf-8"))
categorias = json.loads((destino / "categorias.json").read_text(encoding="utf-8"))
manifesto = json.loads((destino / "manifesto.json").read_text(encoding="utf-8"))
ancora = next(p["id"] for p in manifesto["periodos"] if p["tipo"] == "ano" and 2022 in p["anos"])

base = pd.read_parquet(destino / "hex_base.parquet").query("periodo == @ancora").set_index("h3")["domicilios"]
mapa = pd.read_parquet(destino / "hex.parquet").query("periodo == @ancora")
atrib = pd.read_parquet(destino / "hex_atributos.parquet").set_index("h3")
ap = pd.read_parquet(destino / "ap.parquet")
taxa_onus = float(ap.loc[ap["componente"] == "onus", "taxa_onus"].dropna().iloc[0])
fator_total = ap.groupby("componente")["fator_total"].first().to_dict()

hexes = sorted(base.index)
com_dom = [h for h in hexes if pd.notna(base[h]) and base[h] > 0]
ocultos = set(com_dom[::5])
# teto: dois hexágonos trocam 0,5 domicílio na coabitação (soma zero no domínio)
teto_troca = {com_dom[3]: 0.5, com_dom[7]: -0.5}
cortados = set(com_dom[11::97])

# ---------- ficha_conta ----------
linhas = []
for r in mapa.itertuples():
    dom = base.get(r.h3)
    tem = pd.notna(dom) and dom > 0 and pd.notna(r.absoluto)
    ft = float(fator_total[r.componente])
    teto = teto_troca.get(r.h3, 0.0) if r.componente == "coabitacao" else 0.0
    parte = r.absoluto / ft - teto if tem else np.nan
    area = parte / taxa_onus if (tem and r.componente == "onus") else parte
    mod = area / 1.2 if tem else np.nan
    corte = (-0.01 * mod if r.h3 in cortados else 0.0) if tem else np.nan
    linhas.append((r.h3, r.componente, float(dom) if pd.notna(dom) else np.nan, mod, corte, area, parte,
                   teto if tem else np.nan, ft, r.absoluto, r.h3 in ocultos))
conta = pd.DataFrame(linhas, columns=["h3", "componente", "domicilios", "modelo", "corte", "apos_ajuste_area",
                                      "apos_parte_onus", "teto", "fator_total", "mapa", "oculto"])

# ---------- ficha_contrib ----------
partes = []
for comp, m in modelo.items():
    if not m.get("usado"):
        continue
    variaveis = [i["variavel"] for i in m["importancia"]]
    pesos = rng.normal(size=len(variaveis))
    pesos = pesos / pesos.sum()
    for k in conta[conta["componente"] == comp].itertuples():
        if not (pd.notna(k.domicilios) and k.domicilios > 0 and pd.notna(k.modelo)):
            continue
        partida = 100.0 * m["ponto_de_partida"]
        resto = 100.0 * (k.modelo - k.corte) / k.domicilios - partida
        partes += [(k.h3, comp, v, float(resto * w)) for v, w in zip(variaveis, pesos)]
        partes.append((k.h3, comp, "ponto_de_partida", partida))
contrib = pd.DataFrame(partes, columns=["h3", "componente", "variavel", "pontos"])

# ---------- ficha_perfil ----------
por_var = {}
for c in categorias:
    por_var.setdefault(c["variavel"], []).append(c["rotulo"])
perfil = []
for h in com_dom:
    for var, rotulos in sorted(por_var.items()):
        if var.startswith("d0"):
            if h in ocultos and var == "d0200":
                continue
            f = rng.dirichlet(np.ones(len(rotulos)))
            perfil += [(h, var, r, float(x)) for r, x in zip(rotulos, f)]
        else:
            r = rotulos[int(rng.integers(len(rotulos)))]
            a, _, b = r.strip("[(").rstrip(")").partition(", ")
            lo = float(a) if a not in ("-inf",) else float(b) - 1
            hi = float(b) if b not in ("+inf", "inf") else lo + 2
            perfil.append((h, var, r, (lo + hi) / 2))
perfil = pd.DataFrame(perfil, columns=["h3", "variavel", "rotulo", "valor"])

# ---------- ficha_setores ----------
setores = []
for i, h in enumerate(com_dom):
    n = 1 + i % 3
    fr = rng.dirichlet(np.ones(n))
    for j in range(n):
        setores.append((h, f"27043020{i:05d}{j:02d}", str(atrib.loc[h, "ap_cod"]), False,
                        np.nan if h in ocultos else float(base[h] * fr[j])))
setores = pd.DataFrame(setores, columns=["h3", "cd_setor", "cd_ap", "sigilo", "domicilios"])

for nome, df in (("ficha_conta", conta), ("ficha_contrib", contrib), ("ficha_perfil", perfil),
                 ("ficha_setores", setores)):
    df.to_parquet(destino / f"{nome}.parquet", index=False)
    manifesto["arquivos"][f"{nome}.parquet"] = hashlib.sha256((destino / f"{nome}.parquet").read_bytes()).hexdigest()
manifesto["contrato"], manifesto["edicao"] = "1.6", "ficticio16"
(destino / "manifesto.json").write_text(json.dumps(manifesto, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(len(conta), "contas,", len(ocultos), "ocultos")
