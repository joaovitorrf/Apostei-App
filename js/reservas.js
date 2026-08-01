// ============================================================
// RESERVAS — cria campanhas direto no Firestore (client SDK) e
// reserva números sempre através do Worker do Cloudflare (nunca
// direto no Firestore, pra evitar duas pessoas pegando o mesmo número
// e pra impedir alguém escrevendo reservas falsas pelo DevTools).
// ============================================================

import { auth, db } from "./firebase-config.js";
import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  getCountFromServer
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";

// TROQUE pela URL real depois do `wrangler deploy` (ver cloudflare-worker/README.md)
export const WORKER_URL = "https://apostei-reservas.SEU-SUBDOMINIO.workers.dev";

function gerarId(prefixo) {
  return `${prefixo}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
function gerarSlug(nome) {
  return (nome || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60) + "-" + Math.random().toString(36).slice(2, 6);
}

// ------------------------------------------------------------
// Criar campanha (rifa ou bolão)
// Não cria nenhum "número" — só guarda o intervalo. Isso funciona
// tanto pra 100 números quanto pra 10 milhões, sem diferença de custo.
// ------------------------------------------------------------
export async function criarCampanha({ tipo, nome, descricao, valorNumero, inicio, fim, imagem, sorteio }) {
  const user = auth.currentUser;
  if (!user) throw new Error("Você precisa estar logado pra criar uma campanha.");

  const id = gerarId(tipo === "bolao" ? "bolao" : "rifa");
  const slug = gerarSlug(nome);
  const prefixoLink = tipo === "bolao" ? "b" : "r";

  const dados = {
    tipo,
    nome: nome || "",
    descricao: descricao || "",
    valorNumero: Number(valorNumero) || 0,
    inicio: Number(inicio) || 1,
    fim: Number(fim) || 1,
    imagem: imagem || null,
    sorteio: sorteio || null,
    slug,
    linkConvite: `apostei.app/${prefixoLink}/${slug}`,
    criadorId: user.uid,
    status: "aguardando_pagamento", // vira "ativo" depois que a taxa é paga (checkout.html)
    criadoEm: new Date().toISOString()
  };

  await setDoc(doc(db, "campanhas", id), dados);
  return { id, ...dados };
}

export async function ativarCampanha(campanhaId) {
  await setDoc(doc(db, "campanhas", campanhaId), { status: "ativo" }, { merge: true });
}

export async function buscarCampanha(campanhaId) {
  const snap = await getDoc(doc(db, "campanhas", campanhaId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function buscarCampanhaPorSlug(slug) {
  const q = query(collection(db, "campanhas"), where("slug", "==", slug));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const docSnap = snap.docs[0];
  return { id: docSnap.id, ...docSnap.data() };
}

// Lista as campanhas do usuário logado (usado no Dashboard, Admin, Histórico)
export async function listarMinhasCampanhas(uid) {
  const q = query(collection(db, "campanhas"), where("criadorId", "==", uid), orderBy("criadoEm", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Conta quantos números já foram vendidos SEM baixar todos os documentos
// (agregação no servidor — funciona rápido mesmo com milhões de números possíveis).
export async function contarNumerosVendidos(campanhaId) {
  const ref = collection(db, "campanhas", campanhaId, "reservas");
  const snap = await getCountFromServer(ref);
  return snap.data().count;
}

// ------------------------------------------------------------
// Reserva (sempre via Worker — nunca escreve direto no Firestore)
// ------------------------------------------------------------
async function tokenAtual() {
  const user = auth.currentUser;
  if (!user) throw new Error("Você precisa estar logado.");
  return user.getIdToken();
}

export async function reservarNumero(campanhaId, numero) {
  const token = await tokenAtual();
  const resp = await fetch(`${WORKER_URL}/reservar`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ campanhaId, numero })
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.erro || "Não foi possível reservar esse número.");
  return data;
}

export async function verificarDisponibilidade(campanhaId, numero) {
  const resp = await fetch(`${WORKER_URL}/disponibilidade?campanha=${encodeURIComponent(campanhaId)}&numero=${numero}`);
  const data = await resp.json();
  return !!data.disponivel;
}

// Sorteia um número aleatório dentro do intervalo e tenta reservar;
// se already colidir com outro comprador, tenta de novo (poucas vezes).
export async function reservarNumeroAleatorio(campanha, tentativasMax = 8) {
  for (let i = 0; i < tentativasMax; i++) {
    const numero = Math.floor(Math.random() * (campanha.fim - campanha.inicio + 1)) + campanha.inicio;
    try {
      return await reservarNumero(campanha.id, numero);
    } catch (e) {
      if (i === tentativasMax - 1) throw e;
    }
  }
}

// Bridge pro código legado (scripts inline, não-módulo) chamar essas funções
window.AposteiCampanhas = {
  criarCampanha,
  ativarCampanha,
  buscarCampanha,
  buscarCampanhaPorSlug,
  listarMinhasCampanhas,
  contarNumerosVendidos,
  reservarNumero,
  verificarDisponibilidade,
  reservarNumeroAleatorio
};
