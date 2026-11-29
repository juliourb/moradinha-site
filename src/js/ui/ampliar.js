// Botão "Ampliar" dos gráficos dos Resultados (pedido de Julio, 28/11): o próprio
// cartão vira uma janela grande e o gráfico é redesenhado nela; os filtros e cliques
// continuam funcionando. Esc, o fundo escuro ou o botão fecham.

const SIMBOLO_AMPLIAR = "⤢";

/**
 * @param {HTMLElement} dock seção dos gráficos
 * @param {() => void} redesenhar redesenha os gráficos do conjunto visível
 * @returns {{fechar: () => void}}
 */
export function ligarAmpliar(dock, redesenhar) {
  const fundo = document.createElement("div");
  fundo.className = "ampliado-fundo";
  fundo.hidden = true;
  dock.appendChild(fundo);
  let aberto = null; // { card, botao, nome }
  // A classe no corpo põe a janela por cima da barra do topo; a dica antiga some.
  const marcarJanela = (ligada) => {
    document.body.classList.toggle("com-ampliado", ligada);
    for (const dica of document.querySelectorAll(".dica-flutuante")) dica.hidden = true;
  };

  function fechar() {
    if (!aberto) return;
    const { card, botao, nome } = aberto;
    aberto = null;
    card.classList.remove("ampliado");
    card.removeAttribute("role");
    card.removeAttribute("aria-modal");
    card.removeAttribute("aria-label");
    botao.textContent = SIMBOLO_AMPLIAR;
    botao.setAttribute("aria-label", `Ampliar o gráfico ${nome}`);
    botao.title = "Ampliar";
    fundo.hidden = true;
    marcarJanela(false);
    redesenhar();
    botao.focus();
  }

  function abrir(card, botao, nome) {
    fechar();
    // Um cartão minimizado volta ao normal antes de ampliar.
    if (card.classList.contains("min")) card.querySelector("header [aria-label^='Minimizar']")?.click();
    aberto = { card, botao, nome };
    card.classList.add("ampliado");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", `Gráfico ampliado: ${nome}`);
    botao.textContent = "✕ Fechar";
    botao.setAttribute("aria-label", `Fechar o gráfico ampliado ${nome}`);
    botao.title = "Fechar";
    fundo.hidden = false;
    marcarJanela(true);
    redesenhar();
    botao.focus();
  }

  for (const card of dock.querySelectorAll(".dcard")) {
    const header = card.querySelector("header");
    const nome = header.querySelector("h3").textContent.trim();
    const grupo = document.createElement("span");
    grupo.className = "botoes-card";
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "iconbtn btn-ampliar";
    botao.textContent = SIMBOLO_AMPLIAR;
    botao.setAttribute("aria-label", `Ampliar o gráfico ${nome}`);
    botao.title = "Ampliar";
    botao.onclick = () => (aberto?.card === card ? fechar() : abrir(card, botao, nome));
    const outros = [...header.querySelectorAll(":scope > .iconbtn")];
    const minimizar = outros.find((b) => b.getAttribute("aria-label")?.startsWith("Minimizar"));
    for (const b of outros) grupo.appendChild(b);
    grupo.insertBefore(botao, minimizar ?? null);
    // Minimizar um cartão ampliado também o fecha.
    minimizar?.addEventListener("click", () => {
      if (aberto?.card === card) fechar();
    });
    header.appendChild(grupo);
  }

  fundo.addEventListener("click", fechar);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") fechar();
  });
  window.addEventListener("resize", () => {
    if (aberto) redesenhar();
  });
  return { fechar };
}
