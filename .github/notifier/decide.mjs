// يقرّر هل يُرسل إشعار «اقترب موعد الرضعة» أو «تأخرت الرضعة».
export const SOON_MIN = 20;   // قبل الموعد المتوقع بعشرين دقيقة
export const LATE_MIN = 15;   // بعد تجاوز الموعد بخمس عشرة دقيقة
export const STALE_H = 12;    // لا تنبيه إذا مضى أكثر من ١٢ ساعة على آخر رضعة

export function decide({ last, intervalH, state, now, timerActive }) {
  if (!last || timerActive) return { send: null, state };
  const iv = (Number(intervalH) || 3) * 3600e3;
  const due = last.at + iv;
  let st = state && state.feed === last.id ? { ...state } : { feed: last.id, soon: false, late: false };
  if (now - last.at > STALE_H * 3600e3) return { send: null, state: st, due };
  if (now >= due + LATE_MIN * 60e3) {
    if (st.late) return { send: null, state: st, due };
    return { send: "late", state: { ...st, soon: true, late: true }, due };
  }
  if (now >= due - SOON_MIN * 60e3) {
    if (st.soon) return { send: null, state: st, due };
    return { send: "soon", state: { ...st, soon: true }, due };
  }
  return { send: null, state: st, due };
}
