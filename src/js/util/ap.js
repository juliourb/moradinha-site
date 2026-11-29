// Nome curto da área de ponderação (AP). O pacote traz "Área 024" (Maceió) ou
// o nome do bairro ("Sé", São Paulo); o site escreve "AP 024" e "AP Sé", para
// "área" não parecer uma medida geométrica.
export function nomeAP(apNome, apCod) {
  const nome = String(apNome ?? apCod ?? "").trim();
  if (!nome) return "—";
  if (/^AP(\s|$)/.test(nome)) return nome;
  return `AP ${nome.replace(/^Área\s+/i, "")}`;
}
