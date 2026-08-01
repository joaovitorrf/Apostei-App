// ============================================================
// AUTH — Firebase Authentication + ponte com Firestore (Fase 2)
//
// Este módulo:
//  1) Faz login/cadastro (Google e Email/Senha)
//  2) Ao detectar sessão, busca o perfil em /usuarios/{uid} no Firestore
//  3) Grava esse perfil no localStorage na MESMA CHAVE/FORMATO que o
//     resto do site já usa ("apostei_user"), pra todo o código existente
//     (getMockUser(), saudações, avatar, etc.) continuar funcionando
//     sem precisar ser reescrito.
//  4) Protege páginas internas (redireciona pra login.html se não logado)
//  5) Redireciona usuário Google sem cadastro pra completar-cadastro.html
//
// IMPORTANTE sobre segurança: o localStorage aqui é só uma CACHE PARA
// A INTERFACE (evitar tela piscando / mostrar nome mais rápido). Ele
// NÃO é a fonte de verdade de segurança — isso é papel das Regras de
// Segurança do Firestore (usuário só lê/escreve o que é dele) e da
// verificação do ID Token no Worker do Cloudflare. Alguém pode até
// adulterar o localStorage no DevTools, mas não vai conseguir ler ou
// gravar dado de outra pessoa, porque o Firestore valida o token real.
// ============================================================

import { auth, db } from "./firebase-config.js";
import {
  GoogleAuthProvider,
  signInWithPopup,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  updateProfile,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";

const LOCAL_KEY = "apostei_user";
const PAGINAS_SEM_GUARDA = ["login.html", "completar-cadastro.html"]; // nunca redireciona a partir daqui

function paginaAtual() {
  return (location.pathname.split("/").pop() || "index.html");
}

function salvarUsuarioLocal(perfil) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(perfil)); } catch (e) {}
}
function limparUsuarioLocal() {
  try { localStorage.removeItem(LOCAL_KEY); } catch (e) {}
}

// Monta o objeto no MESMO FORMATO do MOCK_USER original, a partir do
// Firebase Auth (identidade) + Firestore (dados de cadastro).
function montarUsuarioParaUI(authUser, perfilFirestore) {
  return {
    uid: authUser.uid,
    nome: perfilFirestore?.nome || authUser.displayName || "",
    email: authUser.email || perfilFirestore?.email || "",
    foto: authUser.photoURL || perfilFirestore?.foto || null,
    telefone: perfilFirestore?.telefone || "",
    endereco: perfilFirestore?.endereco || "",
    cidade: perfilFirestore?.cidade || "",
    estado: perfilFirestore?.estado || "",
    cep: perfilFirestore?.cep || "",
    pixChaves: perfilFirestore?.pixChaves || [],
    pixPadrao: perfilFirestore?.pixPadrao || null
  };
}

async function buscarPerfilFirestore(uid) {
  const ref = doc(db, "usuarios", uid);
  const snap = await getDoc(ref);
  return snap.exists() ? snap.data() : null;
}

async function criarPerfilFirestore(uid, dados) {
  const ref = doc(db, "usuarios", uid);
  const payload = {
    nome: dados.nome || "",
    email: dados.email || "",
    telefone: dados.telefone || "",
    endereco: dados.endereco || "",
    cidade: dados.cidade || "",
    estado: dados.estado || "",
    cep: dados.cep || "",
    foto: dados.foto || null,
    aceitouTermos: !!dados.aceitouTermos,
    authProvider: dados.authProvider || "password",
    pixChaves: [],
    pixPadrao: null,
    criadoEm: serverTimestamp()
  };
  await setDoc(ref, payload);
  return payload;
}

// ------------------------------------------------------------
// Login com Google
// Fluxo: popup do Google -> confere se já existe /usuarios/{uid}
//  - existe  -> grava no localStorage -> volta true (chamador manda pro dashboard)
//  - não existe -> NÃO grava perfil ainda -> volta { precisaCompletarCadastro: true }
// ------------------------------------------------------------
async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  const user = result.user;
  const perfil = await buscarPerfilFirestore(user.uid);

  if (perfil) {
    salvarUsuarioLocal(montarUsuarioParaUI(user, perfil));
    return { precisaCompletarCadastro: false, user };
  }
  // Primeiro acesso via Google: ainda não tem doc no Firestore.
  return { precisaCompletarCadastro: true, user };
}

// Chamada em completar-cadastro.html, depois que o usuário Google preenche o formulário
async function completarCadastroGoogle(dadosFormulario) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sessão expirada. Faça login novamente.");
  const payload = await criarPerfilFirestore(user.uid, {
    ...dadosFormulario,
    email: user.email,
    foto: user.photoURL,
    authProvider: "google"
  });
  salvarUsuarioLocal(montarUsuarioParaUI(user, payload));
  return payload;
}

// ------------------------------------------------------------
// Cadastro com Email/Senha (já vem com todos os campos preenchidos)
// ------------------------------------------------------------
async function registerWithEmail(dadosFormulario) {
  const { email, senha, nome } = dadosFormulario;
  const cred = await createUserWithEmailAndPassword(auth, email, senha);
  const user = cred.user;
  if (nome) {
    try { await updateProfile(user, { displayName: nome }); } catch (e) {}
  }
  const payload = await criarPerfilFirestore(user.uid, {
    ...dadosFormulario,
    authProvider: "password"
  });
  salvarUsuarioLocal(montarUsuarioParaUI(user, payload));
  return payload;
}

// ------------------------------------------------------------
// Login com Email/Senha
// ------------------------------------------------------------
async function signInWithEmail(email, senha) {
  const cred = await signInWithEmailAndPassword(auth, email, senha);
  const user = cred.user;
  const perfil = await buscarPerfilFirestore(user.uid);
  salvarUsuarioLocal(montarUsuarioParaUI(user, perfil));
  return user;
}

// ------------------------------------------------------------
// Logout
// ------------------------------------------------------------
async function signOutUser() {
  limparUsuarioLocal();
  try { await signOut(auth); } catch (e) {}
}

// ------------------------------------------------------------
// Esqueci minha senha
// ------------------------------------------------------------
async function resetPassword(email) {
  await sendPasswordResetEmail(auth, email);
}

// ------------------------------------------------------------
// Guarda de página + sincronização automática do localStorage
// Roda em TODA página que importa este módulo.
// ------------------------------------------------------------
function protegido() {
  return document.body && document.body.getAttribute("data-protected") === "true";
}

function aplicarEstadoBotaoPublico(logado) {
  const ids = ["btnEntrarPublico", "btnEntrarPublicoMobile"];
  ids.forEach((id) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    if (logado) {
      btn.textContent = "Minha conta";
      btn.setAttribute("href", "dashboard.html");
    } else {
      btn.textContent = "Entrar";
      btn.setAttribute("href", "login.html");
    }
  });
}

onAuthStateChanged(auth, async (user) => {
  const pagina = paginaAtual();

  if (!user) {
    limparUsuarioLocal();
    aplicarEstadoBotaoPublico(false);
    if (protegido() && !PAGINAS_SEM_GUARDA.includes(pagina)) {
      const destino = encodeURIComponent(pagina);
      window.location.replace(`login.html?redirect=${destino}`);
    }
    document.dispatchEvent(new CustomEvent("apostei:auth-ready", { detail: { user: null } }));
    return;
  }

  try {
    const perfil = await buscarPerfilFirestore(user.uid);

    if (!perfil) {
      // Logado no Firebase Auth mas sem cadastro completo no Firestore
      // (ex.: primeiro login Google feito em outra aba/dispositivo)
      if (pagina !== "completar-cadastro.html") {
        window.location.replace("completar-cadastro.html");
        return;
      }
      aplicarEstadoBotaoPublico(true);
      document.dispatchEvent(new CustomEvent("apostei:auth-ready", { detail: { user, perfil: null } }));
      return;
    }

    salvarUsuarioLocal(montarUsuarioParaUI(user, perfil));
    aplicarEstadoBotaoPublico(true);
    document.dispatchEvent(new CustomEvent("apostei:auth-ready", { detail: { user, perfil } }));
  } catch (e) {
    console.error("[Apostei] Erro ao sincronizar perfil:", e);
  }
});

// ------------------------------------------------------------
// API pública (usada por login.html, completar-cadastro.html,
// e pelas páginas existentes via window.AposteiAuth.*)
// ------------------------------------------------------------
window.AposteiAuth = {
  signInWithGoogle,
  completarCadastroGoogle,
  registerWithEmail,
  signInWithEmail,
  signOutUser,
  resetPassword,
  // compatibilidade com o código mock já existente nas páginas:
  signOut: signOutUser
};
