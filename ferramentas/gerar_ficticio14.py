"""Gera o pacote de teste 1.4: o ficticio13 com a conta do ajuste da área.
A previsão do modelo é INVENTADA; direta, motor e totais vêm do ficticio13."""
import hashlib, json, shutil
from pathlib import Path
import numpy as np
import pandas as pd

raiz = Path(__file__).resolve().parents[1] / "pacotes" / "al_rm_maceio"
origem, destino = raiz / "ficticio13", raiz / "ficticio14"
shutil.rmtree(destino, ignore_errors=True)
shutil.copytree(origem, destino)

ap = pd.read_parquet(destino / "ap.parquet")
totais = json.loads((destino / "totais.json").read_text(encoding="utf-8"))["totais"]
no_mapa = {t["componente"]: t["total"] for t in totais if t["periodo"] == "2022" and t["no_mapa"]}
c = (ap["motor_2022"] / ap["direta"]).where(ap["direta"] > 0)
c = c.groupby(ap["componente"]).median()
soma = ap.groupby("componente")["direta"].sum()
r = no_mapa["onus"] / (soma["onus"] * c["onus"])
inventado = 0.75 + 0.1 * (ap.groupby("componente").cumcount() % 7)
modelo = (ap["direta"] / inventado).where(ap["direta"] != 0, 3.0)
ap["modelo_2022"] = modelo
ap["fator_ap"] = (ap["direta"] / modelo).where(ap["direta"].notna())
ap["taxa_onus"] = np.where(ap["componente"] == "onus", r, np.nan)
ap["fator_total"] = ap["componente"].map(c).astype("float64")
ap.to_parquet(destino / "ap.parquet", index=False)

m = json.loads((destino / "manifesto.json").read_text(encoding="utf-8"))
m["contrato"], m["edicao"] = "1.4", "ficticio14"
m["arquivos"]["ap.parquet"] = hashlib.sha256((destino / "ap.parquet").read_bytes()).hexdigest()
(destino / "manifesto.json").write_text(json.dumps(m, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print("taxa", r, "ajustes do total", c.to_dict())
