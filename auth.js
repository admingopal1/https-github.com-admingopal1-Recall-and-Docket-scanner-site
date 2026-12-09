import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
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
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  writeBatch,
  collection,
  getDocs,
  onSnapshot,
  query,
  where,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const cfg = {
  apiKey: "AIzaSyBOWKaefSM270yIHR0CD20PwYuovEZF-GI",
  authDomain: "docketscanner.firebaseapp.com",
  projectId: "docketscanner",
  storageBucket: "docketscanner.firebasestorage.app",
  messagingSenderId: "867116333853",
  appId: "1:867116333853:web:e2e068020da5180af87ff4",
};

export const app = initializeApp(cfg);
export const auth = getAuth(app);
export const db = getFirestore(app);

export {
  onAuthStateChanged,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  writeBatch,
  collection,
  getDocs,
  onSnapshot,
  query,
  where,
  serverTimestamp,
};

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
export const bootstrapDone = async () => (await getDoc(doc(db, "meta", "bootstrap"))).exists();

// Loads the user profile; the very first account ever becomes admin.
async function loadProfile(u) {
  const ref = doc(db, "users", u.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) return snap.data();

  if (await bootstrapDone()) {
    // Self sign-up: only after phone OTP or verified email; waits for admin approval
    if (!u.phoneNumber && !u.emailVerified) return { unverified: true };
    const sp = {
      email: u.email || "",
      phone: u.phoneNumber || "",
      name: localStorage.getItem("signupName") || (u.email || u.phoneNumber).split("@")[0],
      role: "operator",
      active: false,
    };
    await setDoc(ref, sp);
    localStorage.removeItem("signupName");
    return sp;
  }

  const p = {
    email: u.email || "",
    phone: u.phoneNumber || "",
    name: (u.email || u.phoneNumber || "admin").split("@")[0],
    role: "admin",
    active: true,
  };
  const b = writeBatch(db);
  b.set(ref, p);
  b.set(doc(db, "meta", "bootstrap"), { by: u.uid });
  await b.commit();
  return p;
}

// Every protected page calls this. Redirects to login.html if not allowed.
export function guard() {
  return new Promise((resolve) => {
    const off = onAuthStateChanged(auth, async (u) => {
      off();
      if (!u) return navigateTo("login.html", true);
      let p = null;
      try {
        p = await loadProfile(u);
      } catch (e) {
        console.error(e);
      }
      if (!p || !p.active) {
        await signOut(auth);
        return navigateTo("login.html?err=" + (!p ? "noaccess" : p.unverified ? "verify" : "pending"), true);
      }
      resolve({ user: u, profile: p });
    });
  });
}

// Admin: create user without logging the admin out (uses a temporary second app instance)
export async function addUser(email, pw, name, role) {
  const tmp = getAuth(initializeApp(cfg, "tmp" + Date.now()));
  const c = await createUserWithEmailAndPassword(tmp, email, pw);
  await setDoc(doc(db, "users", c.user.uid), { email, name, role, active: true });
  await signOut(tmp);
}

export const listUsers = async () =>
  (await getDocs(collection(db, "users"))).docs.map((d) => ({ uid: d.id, ...d.data() }));

export const setActive = (uid, active) => updateDoc(doc(db, "users", uid), { active });