// عامل الخدمة لاستقبال إشعارات الرضعة والموقع مغلق.
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");
firebase.initializeApp({
  apiKey: "AIzaSyCyclp_1-IyDzvQxgf1bS5CUuwzbenzi2U",
  authDomain: "nasser-95f03.firebaseapp.com",
  projectId: "nasser-95f03",
  storageBucket: "nasser-95f03.firebasestorage.app",
  messagingSenderId: "161578758170",
  appId: "1:161578758170:web:21e0c20bb30e9daaa961a3"
});
firebase.messaging();
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) if ("focus" in c) return c.focus();
    return clients.openWindow("./");
  }));
});
