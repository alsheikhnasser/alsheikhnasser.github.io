import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, setDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, familyEmail } from "./config.js";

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
      onSnapshot: (cb, eb) => onSnapshot(doc(fs, p), s => cb(wrapDoc(s)), eb)
    })
  };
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
