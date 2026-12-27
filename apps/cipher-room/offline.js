// Keeps a copy on the device so the app opens with no network.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
