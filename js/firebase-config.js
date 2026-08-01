// ============================================================
// FIREBASE — inicialização central (Fase 2)
// Este é o ÚNICO lugar do site onde o Firebase é inicializado.
// Todas as páginas importam este módulo (via <script type="module">).
// ============================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js";
import { getAnalytics, isSupported as analyticsIsSupported } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-analytics.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import {
  initializeAppCheck,
  ReCaptchaV3Provider
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-app-check.js";

// Sua config (a mesma que você me mandou)
const firebaseConfig = {
  apiKey: "AIzaSyBcYXmxTbHHQcB762E2cG5iAg7mshocxZs",
  authDomain: "aposteiapp-2dee3.firebaseapp.com",
  projectId: "aposteiapp-2dee3",
  storageBucket: "aposteiapp-2dee3.firebasestorage.app",
  messagingSenderId: "1036404883801",
  appId: "1:1036404883801:web:2d16a1d275febe4d370c48",
  measurementId: "G-CM48QL3LW6"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// ------------------------------------------------------------
// App Check (reCAPTCHA v3)
// TROQUE "SUA_RECAPTCHA_V3_SITE_KEY_AQUI" pela Site Key do reCAPTCHA v3
// que aparece no Firebase Console em:
// Build > App Check > Apps > apostei.app (web) > reCAPTCHA v3
// (é diferente da chave de administração/servidor — é a "site key" pública)
// ------------------------------------------------------------
const RECAPTCHA_V3_SITE_KEY = "SUA_RECAPTCHA_V3_SITE_KEY_AQUI";

export let appCheck = null;
try {
  if (RECAPTCHA_V3_SITE_KEY && RECAPTCHA_V3_SITE_KEY !== "SUA_RECAPTCHA_V3_SITE_KEY_AQUI") {
    appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(RECAPTCHA_V3_SITE_KEY),
      isTokenAutoRefreshEnabled: true
    });
  } else {
    console.warn(
      "[Apostei] App Check não inicializado: falta configurar RECAPTCHA_V3_SITE_KEY em js/firebase-config.js"
    );
  }
} catch (e) {
  console.warn("[Apostei] Falha ao inicializar App Check:", e);
}

// Analytics só funciona em ambiente de navegador com suporte (evita erro em contexto sem cookies etc.)
export let analytics = null;
analyticsIsSupported().then((ok) => {
  if (ok) analytics = getAnalytics(app);
});
