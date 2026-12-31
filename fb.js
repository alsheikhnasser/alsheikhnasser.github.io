import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, setDoc, deleteDoc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getMessaging, getToken, deleteToken, onMessage, isSupported } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js";
import { firebaseConfig, familyEmail, vapidKey } from "./config.js";

const $ = s => document.querySelector(s);
const gate = $("#gate"), msg = $("#gateMsg"), fields = $("#gateFields"), err = $("#gateErr");

if (!firebaseConfig.apiKey) {
  msg.textContent = "لم يُربط الموقع بقاعدة البيانات بعد.";
} else {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  let fs;
  try {
    fs = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  } catch {
    fs = initializeFirestore(app, {});
  }
  const fail = () => dispatchEvent(new Event("dberr"));
  const wrapDoc = s => ({ id: s.id, exists: s.exists(), data: () => s.data() });
  const db = {
    collection: p => ({
      onSnapshot: (cb, eb) => onSnapshot(collection(fs, p), s => cb({ docs: s.docs.map(wrapDoc) }), eb)
    }),
    doc: p => ({
      set: v => { setDoc(doc(fs, p), v).catch(fail); return Promise.resolve(); },
      delete: () => { deleteDoc(doc(fs, p)).catch(fail); return Promise.resolve(); },
      update: v => { setDoc(doc(fs, p), v, { merge: true }).catch(fail); return Promise.resolve(); },
      get: () => getDoc(doc(fs, p)).then(wrapDoc),
      onSnapshot: (cb, eb) => onSnapshot(doc(fs, p), s => cb(wrapDoc(s)), eb)
    })
  };
  /* push notifications */
  const hash = async t => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
  let messaging = null;
  const getMsg = async () => {
    if (messaging) return messaging;
    if (!vapidKey || !("serviceWorker" in navigator) || !(await isSupported().catch(() => false))) return null;
    messaging = getMessaging(app);
    onMessage(messaging, m => dispatchEvent(new CustomEvent("pushmsg", { detail: m.notification || {} })));
    return messaging;
  };
  window.nasserPush = {
    supported: async () => !!(await getMsg()),
    enable: async (name, prefs) => {
      const m = await getMsg();
      if (!m) throw new Error("unsupported");
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error("denied");
      const reg = await navigator.serviceWorker.register("firebase-messaging-sw.js");
      await navigator.serviceWorker.ready;
      const token = await getToken(m, { vapidKey, serviceWorkerRegistration: reg });
      const id = await hash(token);
      await setDoc(doc(fs, "devices/" + id), { token, name: name || "—", at: Date.now(), ua: navigator.userAgent.slice(0, 120), feed: !!(prefs && prefs.feed), mem: !(prefs && prefs.mem === false), dhikr: !(prefs && prefs.dhikr === false), vax: !!(prefs && prefs.vax) });
      return id;
    },
    refresh: async (oldId, name, prefs) => {
      if (!("Notification" in window) || Notification.permission !== "granted") return oldId;
      const m = await getMsg(); if (!m) return oldId;
      const reg = await navigator.serviceWorker.register("firebase-messaging-sw.js");
      await navigator.serviceWorker.ready;
      const token = await getToken(m, { vapidKey, serviceWorkerRegistration: reg });
      const id = await hash(token);
      const p = { token, name: name || "—", at: Date.now(), ua: navigator.userAgent.slice(0, 120), feed: !!(prefs && prefs.feed), mem: !(prefs && prefs.mem === false), dhikr: !(prefs && prefs.dhikr === false), vax: !!(prefs && prefs.vax) };
      await setDoc(doc(fs, "devices/" + id), p, { merge: true });
      if (oldId && oldId !== id) await deleteDoc(doc(fs, "devices/" + oldId)).catch(() => {});
      return id;
    },
    update: async (id, prefs) => { await setDoc(doc(fs, "devices/" + id), prefs, { merge: true }); },
    disable: async id => {
      if (id) await deleteDoc(doc(fs, "devices/" + id)).catch(() => {});
      const m = await getMsg();
      if (m) await deleteToken(m).catch(() => {});
    }
  };
  if ("serviceWorker" in navigator) getMsg().catch(() => {});

  window.nasserSignOut = () => signOut(auth).then(() => location.reload());

  let resolved = false;
  onAuthStateChanged(auth, user => {
    if (user) {
      window.nasserUid = user.uid;
      gate.hidden = true;
      if (!resolved) { resolved = true; window._dbResolve(db); }
    } else {
      gate.hidden = false;
      msg.textContent = "أدخلوا الرمز العائلي للمتابعة. يُطلب مرة واحدة على كل جهاز.";
      fields.hidden = false;
      setTimeout(() => $("#gateCode").focus(), 50);
    }
  });

  $("#gateF").addEventListener("submit", async e => {
    e.preventDefault();
    const code = $("#gateCode").value;
    if (!code) { err.textContent = "اكتبوا الرمز."; return; }
    err.textContent = ""; $("#gateBtn").disabled = true; $("#gateBtn").textContent = "جارٍ الدخول…";
    try {
      await signInWithEmailAndPassword(auth, familyEmail, code);
    } catch (x) {
      const c = x && x.code || "";
      err.textContent = /network/.test(c) ? "تعذّر الاتصال بالإنترنت، حاولوا مرة أخرى."
        : /too-many/.test(c) ? "محاولات كثيرة، انتظروا قليلًا ثم حاولوا."
        : "الرمز غير صحيح.";
    }
    $("#gateBtn").disabled = false; $("#gateBtn").textContent = "دخول";
  });
}
