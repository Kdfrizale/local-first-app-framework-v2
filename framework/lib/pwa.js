// Install, offline cache and update plumbing.

export function registerServiceWorker(onUpdateReady) {
  if (!('serviceWorker' in navigator)) return;
  let asked = false; // reload only after the user accepted an update
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!asked) return;
    asked = false;
    location.reload();
  });
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    const offer = (worker) => onUpdateReady(() => {
      // Another open tab may have accepted it already. That worker is running and
      // will never change the controller again, so this tab only has to reload.
      if (worker.state !== 'installed') return location.reload();
      asked = true;
      worker.postMessage('activate');
    });
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
      });
    });
    // Installed apps can stay open for days; check for a new version on return.
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update().catch(() => {}));
  });
}

/** Ask the browser not to evict our data under storage pressure. */
export async function keepStorage() {
  try {
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}

export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function watchInstallPrompt(onAvailable) {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    onAvailable(() => event.prompt());
  });
}
