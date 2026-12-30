// عامل Cloudflare: يعمل كل دقيقة، ويرسل تذكير الرضعة وإشعار الذكريات الجديدة.
import { decide } from "./decide.mjs";

const SITE = "https://alsheikhnasser.github.io/";
const TZ = "Asia/Riyadh";
const L = "ar-SA-u-nu-arab-ca-gregory";
const METH = { breast: "رضاعة طبيعية", formula: "حليب صناعي", expressed: "حليب مشفوط", mixed: "رضعة مختلطة" };
const nf = new Intl.NumberFormat(L);
const t = ms => new Date(ms).toLocaleTimeString(L, { hour: "numeric", minute: "2-digit", timeZone: TZ });
function dur(ms) {
  const m = Math.max(0, Math.round(ms / 60e3)), h = Math.floor(m / 60), r = m % 60;
  const hs = h === 0 ? "" : h === 1 ? "ساعة" : h === 2 ? "ساعتان" : nf.format(h) + (h <= 10 ? " ساعات" : " ساعة");
  const rs = r === 0 ? "" : r === 1 ? "دقيقة" : r === 2 ? "دقيقتان" : nf.format(r) + (r <= 10 ? " دقائق" : " دقيقة");
  return [hs, rs].filter(Boolean).join(" و") || "أقل من دقيقة";
}

/* Google auth (service account JWT) */
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64uStr = s => b64u(new TextEncoder().encode(s));
async function googleToken(sa, fetchFn) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64uStr(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64uStr(JSON.stringify({
    iss: sa.client_email, aud: sa.token_uri || "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
    scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging"
  }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(head + "." + claim));
  const res = await fetchFn(sa.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" + head + "." + claim + "." + b64u(sig)
  });
  if (!res.ok) throw new Error("token " + res.status + " " + (await res.text()));
  return (await res.json()).access_token;
}

/* Firestore REST value codec */
export function dec(v) {
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return Date.parse(v.timestampValue);
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(dec);
  if ("mapValue" in v) return fields(v.mapValue.fields);
  return undefined;
}
const fields = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, dec(v)]));
function enc(x) {
  if (typeof x === "boolean") return { booleanValue: x };
  if (typeof x === "number") return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (x === null || x === undefined) return { nullValue: null };
  return { stringValue: String(x) };
}

const BIRTH = { y: 2026, m: 12, d: 15 };
const ORD = ["", "الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر", "الحادي عشر", "الثاني عشر", "الثالث عشر", "الرابع عشر", "الخامس عشر", "السادس عشر", "السابع عشر", "الثامن عشر", "التاسع عشر", "العشرون"];
export function riyadh(t) {
  const d = new Date(t + 3 * 3600e3), z = n => String(n).padStart(2, "0");
  return { key: `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())}`, h: d.getUTCHours(), mi: d.getUTCMinutes(), dow: d.getUTCDay() };
}
export const DHIKR = [
  { id: "am", h: 6, m: 0, title: "☀️ أذكار الصباح", body: "لا تنسوا أذكار الصباح، وادعوا لنصوري بالحفظ والبركة 🤍" },
  { id: "pm", h: 15, m: 0, title: "🌙 أذكار المساء", body: "لا تنسوا أذكار المساء، وادعوا لنصوري بالحفظ والعافية 🤍" },
  { id: "kahf", h: 14, m: 0, dow: 5, title: "📖 سورة الكهف", body: "لا تنسوا قراءة سورة الكهف في يوم الجمعة 🤍" },
  { id: "jumaa", h: 17, m: 0, dow: 5, title: "🤲 آخر ساعة من يوم الجمعة", body: "لا تنسوا الدعاء في آخر ساعة من يوم الجمعة، فهي ساعة إجابة، ولا تنسوا نصوري من دعائكم 🤍" },
];
export function dhikrDue(now, prev) {
  const rp = riyadh(now), nowMin = rp.h * 60 + rp.mi, dow = rp.dow;
  const [day, list] = (prev || "").split("|");
  const done = new Set(day === rp.key && list ? list.split(",") : []);
  const send = [];
  for (const d of DHIKR) {
    if (d.dow !== undefined && d.dow !== dow) continue;
    const slot = d.h * 60 + d.m;
    if (nowMin < slot || nowMin >= slot + 60 || done.has(d.id)) continue;
    done.add(d.id); send.push(d);
  }
  return { send, state: rp.key + "|" + [...done].join(",") };
}
export const VAX = [
  ["m2", 2, "عمر شهرين", "شلل الأطفال المعطّل، الثلاثي البكتيري، التهاب الكبد (ب)، المستدمية النزلية، المكورات الرئوية، الروتا"],
  ["m4", 4, "عمر ٤ أشهر", "شلل الأطفال المعطّل، الثلاثي البكتيري، التهاب الكبد (ب)، المستدمية النزلية، المكورات الرئوية، الروتا"],
  ["m6", 6, "عمر ٦ أشهر", "شلل الأطفال المعطّل والفموي، الثلاثي البكتيري، التهاب الكبد (ب)، المستدمية النزلية، المكورات الرئوية، الروتا، السل"],
  ["m9", 9, "عمر ٩ أشهر", "الحصبة، الحمى الشوكية الرباعي"],
  ["m12", 12, "عمر سنة", "شلل الأطفال الفموي، الثلاثي الفيروسي، المكورات الرئوية، الحمى الشوكية الرباعي"],
  ["m18", 18, "عمر ١٨ شهرًا", "شلل الأطفال الفموي، الثلاثي البكتيري، المستدمية النزلية، الثلاثي الفيروسي، الجديري المائي، التهاب الكبد (أ)"],
  ["m24", 24, "عمر سنتين", "التهاب الكبد (أ)"],
  ["y4", 48, "دخول المدرسة", "شلل الأطفال الفموي، الثلاثي البكتيري، الثلاثي الفيروسي، الجديري المائي"],
  ["y11", 132, "عمر ١١ سنة", "الثلاثي البكتيري"],
  ["y18", 216, "عمر ١٨ سنة", "الحمى الشوكية الرباعي"],
];
/* which vaccination reminders are due now: 7 and 2 days before, from 9:00 Riyadh */
export function vaxDue(now, prev, extra = []) {
  const rp = riyadh(now);
  if (rp.h < 9) return { send: [], state: prev || "" };
  const today = Date.parse(rp.key + "T00:00:00Z");
  const done = new Set((prev || "").split(",").filter(Boolean));
  const send = [];
  const items = VAX.map(([id, m, t]) => [id, Date.UTC(BIRTH.y, BIRTH.m - 1 + m, BIRTH.d), "تطعيمات " + t])
    .concat(extra.map(c => [c.id, Date.parse(riyadh(c.at).key + "T00:00:00Z"), "تطعيم " + c.name]));
  for (const [id, due, t] of items) {
    for (const off of [7, 2]) {
      if (due - off * 864e5 !== today) continue;
      const k = id + "@" + off;
      if (done.has(k)) continue;
      done.add(k);
      const dd = new Date(due).toLocaleDateString(L, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
      send.push({ id, k, title: off === 7 ? "💉 تطعيم نصوري بعد أسبوع" : "💉 تطعيم نصوري بعد يومين",
        body: off === 7 ? `${t} يوم ${dd}، احجزوا الموعد 🤍` : `${t} يوم ${dd} 🤍` });
    }
  }
  return { send, state: [...done].join(",") };
}
export function partyKey(now) {
  const r = riyadh(now), [yy, mm, dd] = r.key.split("-").map(Number), p = { year: yy, month: mm, day: dd, hour: r.h };
  if (p.day !== BIRTH.d || p.hour < 9) return null;
  const m = (p.year - BIRTH.y) * 12 + (p.month - BIRTH.m);
  if (m < 1) return null;
  if (m < 12) return { key: "m" + m, title: `نصوري كمل شهر جديد 🎉`, body: `🥳🥳 أكمل اليوم شهره ${ORD[m]}، كل شهر وأنت بخير يا الشيخ ناصر 🎂` };
  if (m % 12) return null;
  const y = m / 12, o = ORD[y] || nf.format(y);
  return { key: "y" + y, title: `🎂 عيد ميلاد نصوري ${o}! 🎉`, body: `🎈 كل عام وأنت بخير يا الشيخ ناصر. افتحوا الموقع واحتفلوا معنا 🎁🥳` };
}

export async function run(env, fetchFn = fetch, now = Date.now()) {
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  const pid = sa.project_id;
  const token = await googleToken(sa, fetchFn);
  const H = { authorization: "Bearer " + token, "content-type": "application/json" };
  const base = `https://firestore.googleapis.com/v1/projects/${pid}/databases/(default)/documents`;
  const getDoc = async p => { const r = await fetchFn(`${base}/${p}`, { headers: H }); if (r.status === 404) return null; if (!r.ok) throw new Error("get " + p + " " + r.status); return fields((await r.json()).fields); };
  const query = async sq => { const r = await fetchFn(`${base}:runQuery`, { method: "POST", headers: H, body: JSON.stringify({ structuredQuery: sq }) }); if (!r.ok) throw new Error("query " + r.status + " " + (await r.text())); return (await r.json()).filter(x => x.document).map(x => ({ id: x.document.name.split("/").pop(), ...fields(x.document.fields) })); };

  const [entries, settings, timer, prev] = await Promise.all([
    query({ from: [{ collectionId: "entries" }], orderBy: [{ field: { fieldPath: "at" }, direction: "DESCENDING" }], limit: 100 }),
    getDoc("state/settings"), getDoc("state/timer"), getDoc("state/notify")
  ]);
  const prevState = prev || {};
  const last = entries.find(e => e.kind === "feed" && e.at <= now + 60e3);
  const r = decide({ last, now, intervalH: settings ? settings.interval : 3, state: prevState.feed ? prevState : null, timerActive: !!(timer && timer.active) });

  let devices = null;
  const loadDevices = async () => devices || (devices = await query({ from: [{ collectionId: "devices" }], limit: 300 }));
  const log = [];
  let lastSend = prevState.lastSend || "";
  async function send(title, body, filter, tag, link = SITE) {
    const devs = (await loadDevices()).filter(d => d.token && filter(d));
    let ok = 0; const res_ = [];
    for (const d of devs) {
      const res = await fetchFn(`https://fcm.googleapis.com/v1/projects/${pid}/messages:send`, {
        method: "POST", headers: H,
        body: JSON.stringify({ message: { token: d.token, webpush: { notification: { title, body, icon: SITE + "icon-192.png", badge: SITE + "icon-192.png", lang: "ar", dir: "rtl", tag, renotify: true }, data: { url: link }, fcm_options: { link } } } })
      });
      if (res.ok) { ok++; res_.push(d.name + ":ok"); }
      else {
        const txt = await res.text();
        res_.push(d.name + ":" + res.status + ":" + (/"status":\s*"([A-Z_]+)"/.exec(txt) || [, ""])[1]);
        if (res.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(txt)) { await fetchFn(`${base}/devices/${d.id}`, { method: "DELETE", headers: H }); d.token = null; }
      }
    }
    log.push(`${tag}: ${ok}/${devs.length}`);
    lastSend = `${tag} @${new Date(now).toISOString()} ${res_.join(", ")}`;
  }
  const wantsFeed = d => d.feed === true;
  const wantsMem = d => d.mem !== false;
  const patchState = async (obj) => {
    const keys = Object.keys(obj);
    const qs = keys.map(k => "updateMask.fieldPaths=" + k).join("&");
    const w = await fetchFn(`${base}/state/notify?${qs}`, { method: "PATCH", headers: H, body: JSON.stringify({ fields: Object.fromEntries(keys.map(k => [k, enc(obj[k])])) }) });
    if (!w.ok) throw new Error("write state " + w.status);
  };

  /* daily and Friday reminders to everyone: first, and saved at once so nothing later can block or repeat them */
  const dueR = dhikrDue(now, prevState.dhikr || "");
  for (const d of dueR.send) { try { await send(d.title, d.body, x => x.dhikr !== false && (!d.only || x.name === d.only), "dhikr-" + d.id); } catch (e) { log.push("dhikr error " + e.message); } }
  const dhikr = dueR.state;
  if (dhikr !== (prevState.dhikr || "")) { await patchState({ dhikr, lastSend }); prevState.dhikr = dhikr; prevState.lastSend = lastSend; }
  /* vaccination reminders, to phones that turned them on, unless already recorded */
  let planned = [];
  try { planned = await query({ from: [{ collectionId: "vax" }], where: { fieldFilter: { field: { fieldPath: "planned" }, op: "EQUAL", value: { booleanValue: true } } }, limit: 50 }); } catch (e) { log.push("vax planned " + e.message); }
  const vx = vaxDue(now, prevState.vaxSent || "", planned.filter(c => c.custom && c.at));
  if (vx.state !== (prevState.vaxSent || "")) {
    for (const d of vx.send) { try { const doc = await getDoc("vax/" + d.id); if (!doc || doc.planned) await send(d.title, d.body, x => x.vax === true, "vax-" + d.id, SITE + "#vax"); } catch (e) { log.push("vax error " + e.message); } }
    await patchState({ vaxSent: vx.state, lastSend }); prevState.vaxSent = vx.state; prevState.lastSend = lastSend;
  }
  const guard = async (name, fn) => { try { await fn(); } catch (e) { log.push(name + " error " + e.message); console.log(name + " error", e.message); } };

  if (r.send === "soon") await send("اقترب موعد رضعة الشيخ ناصر", `الموعد المتوقع نحو الساعة ${t(r.due)}. آخر رضعة كانت الساعة ${t(last.at)} (${METH[last.method] || "رضعة"}).`, wantsFeed, "feed");
  else if (r.send === "late") await send("تأخرت رضعة الشيخ ناصر", `مضى على آخر رضعة ${dur(now - last.at)}، وكان موعدها المتوقع الساعة ${t(r.due)}. إن كان قد رضع فسجّلوا الرضعة في الموقع.`, wantsFeed, "feed");

  let memAt = prevState.memAt;
  if (!memAt) memAt = now;
  else await guard("memories", async () => {
    const fresh = await query({ from: [{ collectionId: "memories" }], where: { fieldFilter: { field: { fieldPath: "created" }, op: "GREATER_THAN", value: enc(memAt) } }, orderBy: [{ field: { fieldPath: "created" } }], limit: 20 });
    if (fresh.length) {
      memAt = Math.max(memAt, ...fresh.map(m => m.created));
      const mine = new Set(fresh.map(m => m.byPush).filter(Boolean));
      const filter = d => wantsMem(d) && !(fresh.length === 1 && mine.has(d.id));
      if (fresh.length === 1) await send("ذكرى جديدة لنصوري", `«${fresh[0].title}»، من إضافة ${fresh[0].by || "أحد أفراد العائلة"}. افتحوا الموقع لمشاهدتها.`, filter, "memory");
      else await send("ذكريات جديدة لنصوري", `أُضيفت ${nf.format(fresh.length)} ذكريات جديدة، منها «${fresh[fresh.length - 1].title}». افتحوا الموقع لمشاهدتها.`, filter, "memory");
    }
  });
  /* a vaccination was recorded: tell the family */
  let vaxAt = prevState.vaxAt;
  if (!vaxAt) vaxAt = now;
  else await guard("vax-done", async () => {
    const fresh = await query({ from: [{ collectionId: "vax" }], where: { fieldFilter: { field: { fieldPath: "created" }, op: "GREATER_THAN", value: enc(vaxAt) } }, orderBy: [{ field: { fieldPath: "created" } }], limit: 10 });
    if (fresh.length) {
      vaxAt = Math.max(vaxAt, ...fresh.map(v => v.created));
      for (const v of fresh) {
        if (v.planned) continue;
        const t = v.custom ? "تطعيم " + v.name : "تطعيمات " + (VAX.find(x => x[0] === v.id) || [, , "عند الولادة"])[2];
        await send("نصوري أخذ " + t + " 🤍", "الله يحفظه، قولوا له سلامته", d => wantsMem(d) && d.id !== v.byPush, "vax-done", SITE + "#vax");
      }
    }
  });
  /* new comments: tell the memory's owner */
  let cmAt = prevState.cmAt;
  if (!cmAt) cmAt = now;
  else await guard("comments", async () => {
    const fresh = await query({ from: [{ collectionId: "memComments" }], where: { fieldFilter: { field: { fieldPath: "at" }, op: "GREATER_THAN", value: enc(cmAt) } }, orderBy: [{ field: { fieldPath: "at" } }], limit: 50 });
    if (fresh.length) {
      cmAt = Math.max(cmAt, ...fresh.map(c => c.at));
      const byMem = {};
      for (const c of fresh) (byMem[c.memory] = byMem[c.memory] || []).push(c);
      for (const [mid, cs] of Object.entries(byMem)) {
        const m = await getDoc("memories/" + mid);
        if (!m) continue;
        const authors = new Set(cs.map(c => c.by));
        const owner = d => wantsMem(d) && (d.id === m.byPush || (m.by && d.name === m.by)) && !authors.has(d.name);
        const last = cs[cs.length - 1];
        const snip = last.text.length > 80 ? last.text.slice(0, 80) + "…" : last.text;
        const body = cs.length === 1
          ? `من ${last.by} على «${m.title}»: ${snip}`
          : `${nf.format(cs.length)} تعليقات جديدة على «${m.title}»، آخرها من ${last.by}: ${snip}`;
        await send(cs.length === 1 ? "تعليق جديد على ذكراك" : "تعليقات جديدة على ذكراك", body, owner, "comment-" + mid);
      }
    }
  });
  /* medicine reminders: at each dose time, and again 30 minutes later if still not recorded */
  const rp = riyadh(now), today = rp.key, nowMin = rp.h * 60 + rp.mi;
  const yesterday = riyadh(now - 864e5).key;
  const sent = new Set((prevState.medSent || "").split(",").filter(k => k && (k.startsWith(today) || k.startsWith(yesterday))));
  await guard("meds", async () => {
  const medsAll = await query({ from: [{ collectionId: "meds" }], limit: 300 });
  const due = {}, late = {};
  for (const m of medsAll) {
    if (m.stopped || !Array.isArray(m.times)) continue;
    const startKey = riyadh(m.start).key, startDay = Date.parse(startKey + "T00:00:00Z");
    for (const [dk, off] of [[today, 0], [yesterday, 1440]]) {
      const dayMs = Date.parse(dk + "T00:00:00Z");
      if (dayMs < startDay) continue;
      if (m.days > 0 && dayMs >= startDay + m.days * 864e5) continue;
      for (const hm of m.times) {
        const [h, mi] = hm.split(":").map(Number), slot = h * 60 + mi, since = nowMin + off - slot;
        const phase = since >= 0 && since < 30 ? "due" : since >= 30 && since < 60 ? "late" : null;
        if (!phase) continue;
        if (dayMs === startDay && m.created) { const c = riyadh(m.created); if (c.key === dk && slot < c.h * 60 + c.mi - 30) continue; }
        const k = dk + "@" + m.id + "@" + hm.replace(":", "") + (phase === "late" ? "!" : "");
        if (sent.has(k)) continue;
        sent.add(k);
        const lg = await getDoc("medLogs/" + m.id + "_" + dk + "_" + hm.replace(":", ""));
        if (lg) continue;
        const bag = phase === "due" ? due : late;
        (bag[hm] = bag[hm] || []).push(m);
      }
    }
  }
  const wantsFeed2 = d => d.feed === true;
  const tFmt = hm => { const [h, mi] = hm.split(":").map(Number); return new Date(Date.UTC(2000, 0, 1, h, mi)).toLocaleTimeString(L, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }); };
  const listOf = ms => ms.map(m => m.name + (m.dose ? " (" + m.dose + ")" : "")).join("، ");
  for (const [hm, ms] of Object.entries(due))
    await send("💊 حان موعد دواء نصوري", `${listOf(ms)}، الساعة ${tFmt(hm)}. سجّلوا الجرعة في الموقع بعد إعطائها.`, wantsFeed2, "med-" + hm, SITE + "#meds");
  for (const [hm, ms] of Object.entries(late))
    await send("⏰ لم تُسجَّل جرعة دواء نصوري", `${listOf(ms)}، كان موعده الساعة ${tFmt(hm)} ولم يُسجَّل بعد. إن أُعطي فسجّلوه في الموقع.`, wantsFeed2, "med-" + hm, SITE + "#meds");
  });
  const medSent = [...sent].join(",");

  /* monthly (until one year) and yearly birthday celebration, 9:00 Riyadh */
  let party = prevState.party || "";
  const pk = partyKey(now);
  if (pk && pk.key !== party) {
    party = pk.key;
    await guard("party", () => send(pk.title, pk.body, () => true, "party-" + pk.key));
  }

  const next = { ...(r.state || {}), memAt, cmAt, party, medSent, dhikr, lastSend, vaxSent: prevState.vaxSent || "", vaxAt };
  if (JSON.stringify(next) !== JSON.stringify(prevState)) {
    const body = { fields: Object.fromEntries(Object.entries(next).map(([k, v]) => [k, enc(v)])) };
    const w = await fetchFn(`${base}/state/notify`, { method: "PATCH", headers: H, body: JSON.stringify(body) });
    if (!w.ok) throw new Error("write state " + w.status);
  }
  return { decision: r.send || "none", log };
}

export default {
  async scheduled(event, env, ctx) {
    if (!env.FIREBASE_SERVICE_ACCOUNT) { console.log("FIREBASE_SERVICE_ACCOUNT missing"); return; }
    ctx.waitUntil(run(env).then(r => console.log(JSON.stringify(r))).catch(e => console.log("error", e.message)));
  },
  async fetch() { return new Response("ok"); }
};
