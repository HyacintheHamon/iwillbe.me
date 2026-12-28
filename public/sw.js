// The app handles its own private drafts. Never cache HTML, auth redirects,
// journal data or bundled releases in this worker.
self.addEventListener("install", (event) =>
  event.waitUntil(self.skipWaiting()),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("push", (event) => {
  if (!event.data) return;
  const { title, slot, day } = event.data.json();
  if (!["morning", "night"].includes(slot) || typeof title !== "string") return;
  event.waitUntil(
    self.registration.showNotification(title, {
      icon: "/icon-192.png",
      tag: "iwillbe-" + day + "-" + slot,
      data: { slot },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data?.slot === "night" ? "/reflect" : "/";
  const url = new URL(path, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const app = windows.find(
        (client) => new URL(client.url).origin === self.location.origin,
      );
      if (app) {
        try {
          const opened = await app.navigate(url);
          if (opened) return opened.focus();
        } catch {
          // A previously visible window may have closed while we were opening it.
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});

// Keep an installed launch actionable even if the device has no connection.
// Only top-level same-origin navigation is handled. Nothing is cached.
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (
    request.mode !== "navigate" ||
    request.method !== "GET" ||
    new URL(request.url).origin !== self.location.origin
  )
    return;
  event.respondWith(
    fetch(request).catch(
      () =>
        new Response(
          `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>iwillbe.me</title><body style="display:grid;min-height:95vh;place-content:center;text-align:center;background:#F8F6F2;color:#141414;font:16px system-ui">
    <strong style="font-size:30px">iwillbe<span style="color:#C4410E">.</span>me</strong>
    <p>Check your connection and try again.</p>
    <button onclick="location.reload()" style="font:inherit;border:0;border-radius:32px;background:#C4410E;color:white;padding:14px 28px">Try again</button></body></html>`,
          {
            status: 503,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        ),
    ),
  );
});
