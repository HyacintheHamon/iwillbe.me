import { readFile, writeFile } from "node:fs/promises";
const file = new URL("../dist/index.html", import.meta.url);
let html = await readFile(file, "utf8");
html = html.replace(/<title>.*?<\/title>/, "<title>iwillbe.me</title>");
html = html.replace(
  "</head>",
  '<link rel="apple-touch-icon" href="/icon-192.png"><meta name="apple-mobile-web-app-capable" content="yes"><link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#F7F6F2"><meta name="description" content="Find your why. Choose one concrete action. Live it today."><style>:focus-visible{outline:2px solid #C2410C!important;outline-offset:4px}html,body{background:#EEEFE9}::selection{background:#C2410C;color:#fff}@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}</style></head>',
);
// Catch Chrome's one-shot event before the Expo bundle loads. Keep a retry
// outside the React root so it survives a missing bundle on a stale tab.
html = html.replace(
  /<body[^>]*>/,
  (body) =>
    body +
    `
  <div id="startup" role="status" style="position:fixed;inset:0;display:grid;place-content:center;text-align:center;background:#F8F6F2;color:#141414;font:16px system-ui;z-index:10000">
    <strong style="font-size:30px">iwillbe<span style="color:#C4410E">.</span>me</strong>
    <div hidden><p>Couldn’t open the app.</p><button style="font:inherit;border:0;border-radius:32px;background:#C4410E;color:white;padding:14px 28px">Try again</button></div>
  </div>
  <script>
    (() => {
      const splash = document.getElementById("startup");
      const timeout = setTimeout(() => { splash.querySelector("div").hidden = false; }, 15000);
      splash.querySelector("button").onclick = () => location.reload();
      const mounted = new MutationObserver(() => {
        if (!document.getElementById("root")?.firstElementChild) return;
        clearTimeout(timeout);
        mounted.disconnect();
        splash.remove();
      });
      mounted.observe(document.body, { childList: true, subtree: true });
      window.addEventListener("beforeinstallprompt", event => {
        event.preventDefault();
        window.iwillbeInstall = event;
      });
      window.addEventListener("appinstalled", () => {
        window.iwillbeInstalled = true;
        window.iwillbeInstall = undefined;
      });
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("/sw.js", {scope: "/"}).catch(() => {});
      }
    })();
  </script>
`,
);
await writeFile(file, html);
