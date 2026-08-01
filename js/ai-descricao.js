// ============================================================
// IA na descrição da campanha — usa o Firebase AI Logic (Gemini),
// protegido pelo App Check (que você já ativou), então só o seu
// site consegue gastar sua cota.
// ============================================================

import { app } from "./firebase-config.js";
import { getAI, getGenerativeModel, GoogleAIBackend } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-ai.js";

let modelo = null;
function getModelo() {
  if (!modelo) {
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    // Confira no Console (Build > AI Logic) se esse é o modelo disponível
    // pro seu projeto — o nome pode mudar conforme o Google libera versões novas.
    modelo = getGenerativeModel(ai, { model: "gemini-3.5-flash" });
  }
  return modelo;
}

// tipo: "rifa" | "bolao"
// dadosBasicos: { nome, premio, precoNumero } — o que o usuário já preencheu, pra IA usar de contexto
export async function gerarDescricaoCampanha(tipo, dadosBasicos = {}, maxChars = 240) {
  const contexto = tipo === "bolao"
    ? `um bolão (aposta em grupo) chamado "${dadosBasicos.nome || ''}"`
    : `uma rifa chamada "${dadosBasicos.nome || ''}" com o prêmio "${dadosBasicos.premio || ''}"`;

  const prompt = `Escreva uma descrição curta, animada e persuasiva (no máximo ${maxChars} caracteres) para ${contexto}, em português do Brasil, pra ser publicada numa página de venda de números. Não invente informações que não foram dadas. Não use emojis em excesso (no máximo 2). Não escreva markdown, só o texto corrido.`;

  const result = await getModelo().generateContent(prompt);
  return result.response.text().trim().slice(0, maxChars);
}

// Liga um botão "Gerar com IA" a um campo de descrição.
// usado assim: ligarBotaoGerarIA('btnGerarDescricao', 'descPremio', 'rifa', () => ({nome: ..., premio: ...}))
export function ligarBotaoGerarIA(idBotao, idCampoTexto, tipo, coletarDados) {
  const botao = document.getElementById(idBotao);
  const campo = document.getElementById(idCampoTexto);
  if (!botao || !campo) return;
  const maxChars = parseInt(campo.getAttribute("maxlength"), 10) || 240;

  botao.addEventListener("click", async () => {
    const textoOriginal = botao.textContent;
    botao.disabled = true;
    botao.textContent = "Gerando...";
    try {
      const texto = await gerarDescricaoCampanha(tipo, coletarDados ? coletarDados() : {}, maxChars);
      campo.value = texto;
      campo.dispatchEvent(new Event("input")); // atualiza contador de caracteres, se tiver
    } catch (e) {
      console.error("[Apostei] Erro ao gerar descrição com IA:", e);
      alert("Não consegui gerar a descrição agora. Tente de novo em instantes.");
    } finally {
      botao.disabled = false;
      botao.textContent = textoOriginal;
    }
  });
}
