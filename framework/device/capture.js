// Runs before the app's own scripts. It remembers what was saved before the app
// started (so a default the app writes while loading is never mistaken for your
// progress), notices later saves, and knows whether you have touched the app yet.
(() => {
  const set = Storage.prototype.setItem;
  const before = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      before[key] = localStorage.getItem(key);
    }
  } catch { /* storage blocked: nothing to sync */ }
  const state = { before, touched: false, frozen: false, onwrite: () => {} };
  const mine = (e) => e.composedPath().some((n) => n.id === 'lf-sync');
  for (const type of ['pointerdown', 'keydown']) {
    addEventListener(type, (e) => { if (!mine(e)) state.touched = true; }, true);
  }
  Storage.prototype.setItem = function (key, value) {
    // Frozen while reloading with newer progress: the page must not save over it.
    if (state.frozen && this === localStorage) return;
    set.call(this, key, value);
    if (this === localStorage) state.onwrite(String(key));
  };
  state.replace = (entries) => {
    state.frozen = true;
    for (const [key, value] of Object.entries(entries)) set.call(localStorage, key, value);
  };
  window.lfCapture = state;
})();
