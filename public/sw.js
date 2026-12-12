// Study Buddies service worker: shows chat and streak notifications.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Study Buddies", body: event.data ? event.data.text() : "" };
  }
  const url = data.url || "/home";
  event.waitUntil(
    (async () => {
      // skip chat pings if you're already looking at the chat
      if (data.tag === "chat") {
        const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        if (wins.some((w) => w.focused && w.visibilityState === "visible" && new URL(w.url).pathname === "/chat")) return;
      }
      await self.registration.showNotification(data.title || "Study Buddies", {
        body: data.body || "",
        icon: "/icon-192.png",
        badge: "/badge.png",
        tag: data.tag,
        renotify: !!data.tag,
        data: { url },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/home";
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of wins) {
        if ("focus" in w) {
          await w.focus();
          if ("navigate" in w) await w.navigate(url).catch(() => {});
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
