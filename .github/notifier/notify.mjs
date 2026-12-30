import admin from "firebase-admin";
import { decide } from "../../worker/decide.mjs";

const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw) { console.log("FIREBASE_SERVICE_ACCOUNT غير مضبوط بعد؛ لا شيء يُرسل."); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(raw)) });
const db = admin.firestore();
const SITE = "https://alsheikhnasser.github.io/";
const TZ = "Asia/Riyadh";
const L = "ar-SA-u-nu-arab-ca-gregory";
const t = ms => new Date(ms).toLocaleTimeString(L, { hour: "numeric", minute: "2-digit", timeZone: TZ });
const METH = { breast: "رضاعة طبيعية", formula: "حليب صناعي", expressed: "حليب مشفوط", mixed: "رضعة مختلطة" };
const nf = new Intl.NumberFormat(L);
function dur(ms) {
  const m = Math.max(0, Math.round(ms / 60e3)), h = Math.floor(m / 60), r = m % 60;
  const hs = h === 0 ? "" : h === 1 ? "ساعة" : h === 2 ? "ساعتان" : nf.format(h) + (h <= 10 ? " ساعات" : " ساعة");
  const ms_ = r === 0 ? "" : r === 1 ? "دقيقة" : r === 2 ? "دقيقتان" : nf.format(r) + (r <= 10 ? " دقائق" : " دقيقة");
  return [hs, ms_].filter(Boolean).join(" و") || "أقل من دقيقة";
}

let devCache = null;
async function send(title, body, filter = () => true, tag = "feed") {
  devCache = devCache || (await db.collection("devices").get()).docs;
  const devs = devCache.filter(d => d.data().token && filter(d));
  const tokens = devs.map(d => d.data().token);
  if (!tokens.length) { console.log("لا توجد أجهزة مفعّلة."); return; }
  const res = await admin.messaging().sendEachForMulticast({
    tokens,
    webpush: {
      notification: { title, body, icon: SITE + "icon-192.png", badge: SITE + "icon-192.png", lang: "ar", dir: "rtl", tag, renotify: true },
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
const wantsFeed = d => d.data().feed === true;
const wantsMem = d => d.data().mem !== false;
if (mode === "status") {
  const st = await db.doc("state/notify").get();
  const d = st.exists ? st.data() : {};
  console.log("state keys:", Object.keys(d).join(","));
  console.log("dhikr:", d.dhikr, "| party:", d.party, "| memAt:", d.memAt && new Date(d.memAt).toISOString());
  console.log("lastSend:", d.lastSend);
  console.log("updated:", st.exists && st.updateTime && st.updateTime.toDate().toISOString());
  const devs = (await db.collection("devices").get()).docs.map(x => x.data());
  console.log("devices:", devs.length, devs.map(x => `${x.name}|token:${!!x.token}|feed:${x.feed}|mem:${x.mem}|dhikr:${x.dhikr}|at:${new Date(x.at).toISOString()}`).join(" ; "));
  process.exit(0);
}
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
const prevState = stateDoc.exists ? stateDoc.data() : {};
const last = entries.docs.map(d => ({ id: d.id, ...d.data() })).find(e => e.kind === "feed" && e.at <= now + 60e3);
const r = decide({
  last, now,
  intervalH: settings.exists ? settings.data().interval : 3,
  state: prevState.feed ? prevState : null,
  timerActive: timer.exists && timer.data().active
});
console.log("القرار:", r.send || "لا شيء");
if (r.send === "soon") {
  await send("اقترب موعد رضعة الشيخ ناصر", `الموعد المتوقع نحو الساعة ${t(r.due)}. آخر رضعة كانت الساعة ${t(last.at)} (${METH[last.method] || "رضعة"}).`, wantsFeed);
} else if (r.send === "late") {
  await send("تأخرت رضعة الشيخ ناصر", `مضى على آخر رضعة ${dur(now - last.at)}، وكان موعدها المتوقع الساعة ${t(r.due)}. إن كان قد رضع فسجّلوا الرضعة في الموقع.`, wantsFeed);
}
/* new memories */
let memAt = prevState.memAt;
if (!memAt) {
  memAt = now; // أول تشغيل: لا تُرسل الذكريات القديمة
} else {
  const fresh = (await db.collection("memories").where("created", ">", memAt).orderBy("created").get()).docs.map(d => d.data());
  if (fresh.length) {
    memAt = Math.max(memAt, ...fresh.map(m => m.created));
    const skip = new Set(fresh.map(m => m.byPush).filter(Boolean));
    const notMine = d => wantsMem(d) && !(fresh.length === 1 && skip.has(d.id));
    if (fresh.length === 1) {
      const m = fresh[0];
      await send("ذكرى جديدة لنصوري", `«${m.title}»، من إضافة ${m.by || "أحد أفراد العائلة"}. افتحوا الموقع لمشاهدتها.`, notMine, "memory");
    } else {
      await send("ذكريات جديدة لنصوري", `أُضيفت ${nf.format(fresh.length)} ذكريات جديدة، منها «${fresh[fresh.length - 1].title}». افتحوا الموقع لمشاهدتها.`, notMine, "memory");
    }
  }
}
const nextState = { ...(r.state || {}), memAt };
if (JSON.stringify(nextState) !== JSON.stringify(prevState)) await db.doc("state/notify").set(nextState);
process.exit(0);
