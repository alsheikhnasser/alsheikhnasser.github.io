import admin from "firebase-admin";
import { decide } from "./decide.mjs";

const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw) { console.log("FIREBASE_SERVICE_ACCOUNT غير مضبوط بعد؛ لا شيء يُرسل."); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) });
const db = admin.firestore();
const SITE = "https://alsheikhnasser.github.io/";
const TZ = "Asia/Riyadh";
const L = "ar-SA-u-nu-arab-ca-gregory";
const t = ms => new Date(ms).toLocaleTimeString(L, { hour: "numeric", minute: "2-digit", timeZone: TZ });
const METH = { breast: "رضاعة طبيعية", formula: "حليب صناعي", expressed: "حليب مشفوط" };
const nf = new Intl.NumberFormat(L);
function dur(ms) {
  const m = Math.max(0, Math.round(ms / 60e3)), h = Math.floor(m / 60), r = m % 60;
  const hs = h === 0 ? "" : h === 1 ? "ساعة" : h === 2 ? "ساعتان" : nf.format(h) + (h <= 10 ? " ساعات" : " ساعة");
  const ms_ = r === 0 ? "" : r === 1 ? "دقيقة" : r === 2 ? "دقيقتان" : nf.format(r) + (r <= 10 ? " دقائق" : " دقيقة");
  return [hs, ms_].filter(Boolean).join(" و") || "أقل من دقيقة";
}

async function send(title, body) {
  const devs = (await db.collection("devices").get()).docs;
  const tokens = devs.map(d => d.data().token).filter(Boolean);
  if (!tokens.length) { console.log("لا توجد أجهزة مفعّلة."); return; }
  const res = await admin.messaging().sendEachForMulticast({
    tokens,
    webpush: {
      notification: { title, body, icon: SITE + "icon-192.png", badge: SITE + "icon-192.png", lang: "ar", dir: "rtl", tag: "feed", renotify: true },
      fcmOptions: { link: SITE }
    }
  });
  console.log(`أُرسل إلى ${res.successCount} من ${tokens.length}`);
  await Promise.all(res.responses.map((r, i) => {
    const c = r.error && r.error.code;
    if (c === "messaging/registration-token-not-registered" || c === "messaging/invalid-registration-token" || c === "messaging/invalid-argument")
      return devs[i].ref.delete();
  }));
}

const mode = process.env.MODE || "auto";
if (mode === "test") {
  await send("الشيخ ناصر", "إشعار تجريبي: هكذا سيصلكم تنبيه اقتراب الرضعة.");
  process.exit(0);
}

const now = Date.now();
const [entries, settings, timer, stateDoc] = await Promise.all([
  db.collection("entries").orderBy("at", "desc").limit(100).get(),
  db.doc("state/settings").get(),
  db.doc("state/timer").get(),
  db.doc("state/notify").get()
]);
const last = entries.docs.map(d => ({ id: d.id, ...d.data() })).find(e => e.kind === "feed" && e.at <= now + 60e3);
const r = decide({
  last, now,
  intervalH: settings.exists ? settings.data().interval : 3,
  state: stateDoc.exists ? stateDoc.data() : null,
  timerActive: timer.exists && timer.data().active
});
console.log("القرار:", r.send || "لا شيء");
if (r.send === "soon") {
  await send("اقترب موعد رضعة الشيخ ناصر", `الموعد المتوقع نحو الساعة ${t(r.due)}. آخر رضعة كانت الساعة ${t(last.at)} (${METH[last.method] || "رضعة"}).`);
} else if (r.send === "late") {
  await send("تأخرت رضعة الشيخ ناصر", `مضى على آخر رضعة ${dur(now - last.at)}، وكان موعدها المتوقع الساعة ${t(r.due)}. إن كان قد رضع فسجّلوا الرضعة في الموقع.`);
}
if (r.state && JSON.stringify(r.state) !== JSON.stringify(stateDoc.exists ? stateDoc.data() : null)) await db.doc("state/notify").set(r.state);
process.exit(0);
