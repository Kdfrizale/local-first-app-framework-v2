/* The installed app: offline copy, installing, and new versions. Only the built folder includes this file. */
(function () {
  "use strict";
  const listeners = [];
  const changed = () => listeners.forEach(fn => fn());
  let reg = null, waiting = null, prompt = null, asked = false;
  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  function offer(worker) { waiting = worker; changed(); }
  if ("serviceWorker" in navigator) {
    /* reload only after you chose to update, never in the middle of a fight on its own */
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (asked) { asked = false; location.reload(); } });
    navigator.serviceWorker.register("./sw.js").then(r => {
      reg = r;
      if (r.waiting && navigator.serviceWorker.controller) offer(r.waiting);
      r.addEventListener("updatefound", () => {
        const w = r.installing;
        if (w) w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) offer(w); });
      });
      /* an installed app can stay open for days, so look again on coming back */
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") r.update().catch(() => {}); });
    }).catch(() => { /* no offline copy here: the game still plays */ });
  }
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); prompt = e; changed(); });
  addEventListener("appinstalled", () => { prompt = null; changed(); });

  window.Pwa = {
    version: "46b10be98038",
    ios: /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
    installed: standalone,
    canInstall: () => !!prompt,
    install() {
      const p = prompt;
      if (!p) return Promise.resolve();
      prompt = null;
      return Promise.resolve(p.prompt()).catch(() => {});
    },
    waiting: () => !!waiting,
    check: () => (reg ? reg.update().catch(() => {}) : Promise.resolve()),
    /* another open tab may have updated already: then there is nothing to wake, only to reload */
    update() { if (!waiting) return; if (waiting.state !== "installed") { location.reload(); return; } asked = true; waiting.postMessage("activate"); },
    persist() { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); },
    onChange: fn => listeners.push(fn)
  };
})();
