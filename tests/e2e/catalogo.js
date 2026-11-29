// A edição padrão muda a cada pacote publicado pelo moradinha: os testes a leem
// do catálogo do build em vez de fixar o nome dela.
export async function edicaoPadrao(request, conjunto = "al_rm_maceio") {
  const { dominios } = await (await request.get("/catalogo.json")).json();
  const dominio = dominios.find((d) => d.conjunto_id === conjunto);
  const edicao = dominio.edicoes.find((e) => e.padrao);
  const manifesto = await (await request.get(`/${edicao.origem}/manifesto.json`)).json();
  const [ano, mes, dia] = manifesto.data_execucao.slice(0, 10).split("-");
  return { ...edicao, manifesto, data: `${dia}/${mes}/${ano}` };
}
