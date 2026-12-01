"""Gera o pacote de teste 1.5: o ficticio14 com o categorias.json e os campos
novos do modelo.json (mascara_d17 e ponto_de_partida). Os NOMES das
categorias e o ponto de partida são INVENTADOS; o resto vem do ficticio14."""
import hashlib, json, shutil
from pathlib import Path

raiz = Path(__file__).resolve().parents[1] / "pacotes" / "al_rm_maceio"
origem, destino = raiz / "ficticio14", raiz / "ficticio15"
shutil.rmtree(destino, ignore_errors=True)
shutil.copytree(origem, destino)

modelo = json.loads((destino / "modelo.json").read_text(encoding="utf-8"))
for i, m in enumerate(modelo.values()):
    if m["usado"]:
        m["mascara_d17"] = "domicilios"
        m["ponto_de_partida"] = 0.01 * (i + 1)
(destino / "modelo.json").write_text(json.dumps(modelo, ensure_ascii=False), encoding="utf-8")

continua = lambda r: r.strip()[:1] in "(["
nome_var = {i["variavel"]: i["rotulo"] for m in modelo.values() for i in m["importancia"]}
pares = sorted({(c["variavel"], c["rotulo"]) for m in modelo.values() for c in m["curvas"]})
categorias = []
for var, rot in pares:
    if continua(rot):
        categorias.append({"variavel": var, "rotulo": rot, "nome": nome_var.get(var, var), "origem": "projeto",
                           "dicionario_versao": None, "unidade": "nW/(cm²·sr)" if var == "luz_allangle" else None})
    else:
        categorias.append({"variavel": var, "rotulo": rot,
                           "nome": f"Domicílios particulares (nome de teste), {nome_var.get(var, var)} é categoria {rot[-2:]}",
                           "origem": "ibge", "dicionario_versao": "20261113"})
(destino / "categorias.json").write_text(json.dumps(categorias, ensure_ascii=False), encoding="utf-8")

m = json.loads((destino / "manifesto.json").read_text(encoding="utf-8"))
m["contrato"], m["edicao"] = "1.5", "ficticio15"
for nome in ("modelo.json", "categorias.json"):
    m["arquivos"][nome] = hashlib.sha256((destino / nome).read_bytes()).hexdigest()
(destino / "manifesto.json").write_text(json.dumps(m, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(len(categorias), "categorias")
