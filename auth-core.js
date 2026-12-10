import { initializeApp, getApps, getApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  RecaptchaVerifier,
  signInWithPhoneNumber,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

export const cfg = {
  apiKey: "AIzaSyBOWKaefSM270yIHR0CD20PwYuovEZF-GI",
  authDomain: "docketscanner.firebaseapp.com",
  projectId: "docketscanner",
  storageBucket: "docketscanner.firebasestorage.app",
  messagingSenderId: "867116333853",
  appId: "1:867116333853:web:e2e068020da5180af87ff4",
};

export const app = getApps().length ? getApp() : initializeApp(cfg);
export const auth = getAuth(app);

export { onAuthStateChanged, createUserWithEmailAndPassword, signOut, getAuth, initializeApp, deleteApp };

// Safe navigation helper that works standalone or inside a same-origin/cross-origin iframe
export function navigateTo(url, replace = false) {
  try {
    if (window.parent !== window && window.parent.location.origin === window.location.origin) {
      if (replace) window.parent.location.replace(url);
      else window.parent.location.href = url;
      return;
    }
  } catch {
    // Cross-origin parent iframe (e.g. preview shell) — navigate current window instead
  }
  if (replace) window.location.replace(url);
  else window.location.href = url;
}

export const login = (email, pw) => signInWithEmailAndPassword(auth, email, pw);
export const resetPw = (email) => sendPasswordResetEmail(auth, email);
export const logout = async () => {
  await signOut(auth);
  navigateTo("login.html", false);
};
export const makeVerifier = () => new RecaptchaVerifier(auth, "recaptcha", { size: "invisible" });
export const sendOtp = (num, v) => signInWithPhoneNumber(auth, num, v);
export const signupEmail = async (email, pw) => {
  const c = await createUserWithEmailAndPassword(auth, email, pw);
  await sendEmailVerification(c.user);
  await signOut(auth);
};
export const createAccount = (email, pw) => createUserWithEmailAndPassword(auth, email, pw);

// Lazy bootstrap check so login.html never downloads firebase-firestore.js on initial render.
// Once meta/bootstrap exists, it never becomes false again, so cache the confirmation locally.
export async function bootstrapDone() {
  try {
    if (localStorage.getItem("ds_bootstrapped") === "1") return true;
  } catch {}
  const { getFirestore, doc, getDoc } = await import(
    "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js"
  );
  const exists = (await getDoc(doc(getFirestore(app), "meta", "bootstrap"))).exists();
  if (exists) {
    try {
      localStorage.setItem("ds_bootstrapped", "1");
    } catch {}
  }
  return exists;
}
