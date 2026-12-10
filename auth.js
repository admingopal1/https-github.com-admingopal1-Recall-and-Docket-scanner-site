import {
  cfg,
  app,
  auth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signOut,
  getAuth,
  initializeApp,
  deleteApp,
  navigateTo,
  login,
  resetPw,
  logout,
  makeVerifier,
  sendOtp,
  signupEmail,
  createAccount,
  bootstrapDone,
} from "./auth-core.js";
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  writeBatch,
  runTransaction,
  collection,
  getDocs,
  onSnapshot,
  query,
  where,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// Enable multi-tab IndexedDB persistence so repeat visits render cached dockets/logs
// immediately while live onSnapshot listeners stream fresh server updates.
let dbInstance;
try {
  dbInstance = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
} catch {
  dbInstance = getFirestore(app);
}
export const db = dbInstance;

export {
  app,
  auth,
  onAuthStateChanged,
  navigateTo,
  login,
  resetPw,
  logout,
  makeVerifier,
  sendOtp,
  signupEmail,
  createAccount,
  bootstrapDone,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  writeBatch,
  runTransaction,
  collection,
  getDocs,
  onSnapshot,
  query,
  where,
  serverTimestamp,
};

function markBootstrapped() {
  try {
    localStorage.setItem("ds_bootstrapped", "1");
  } catch {}
}

// Loads the user profile; the very first account ever becomes admin.
async function loadProfile(u) {
  const ref = doc(db, "users", u.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    markBootstrapped();
    return snap.data();
  }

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
  markBootstrapped();
  return p;
}

// Every protected page calls this. Redirects to login.html if not allowed.
export function guard() {
  return new Promise((resolve) => {
    let settled = false;
    const authTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        navigateTo("login.html", true);
      }
    }, 12000);
    const off = onAuthStateChanged(auth, async (u) => {
      off();
      clearTimeout(authTimer);
      if (settled) return;
      settled = true;
      if (!u) return navigateTo("login.html", true);
      let p = null;
      try {
        p = await Promise.race([
          loadProfile(u),
          new Promise((_, reject) => setTimeout(() => reject(new Error("Profile load timeout")), 12000)),
        ]);
      } catch (e) {
        console.error(e);
      }
      if (!p || !p.active) {
        try { await signOut(auth); } catch {}
        return navigateTo("login.html?err=" + (!p ? "noaccess" : p.unverified ? "verify" : "pending"), true);
      }
      resolve({ user: u, profile: p });
    });
  });
}

// Admin: create user without logging the admin out (uses a temporary second app instance and disposes it in finally)
export async function addUser(email, pw, name, role) {
  const tmpApp = initializeApp(cfg, "tmp" + Date.now());
  const tmp = getAuth(tmpApp);
  try {
    const c = await createUserWithEmailAndPassword(tmp, email, pw);
    await setDoc(doc(db, "users", c.user.uid), { email, name, role, active: true });
    await signOut(tmp);
  } finally {
    try {
      await deleteApp(tmpApp);
    } catch {}
  }
}

export const listUsers = async () =>
  (await getDocs(collection(db, "users"))).docs.map((d) => ({ uid: d.id, ...d.data() }));

export const setActive = (uid, active) => updateDoc(doc(db, "users", uid), { active });