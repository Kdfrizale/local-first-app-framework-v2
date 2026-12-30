// Web Worker entry: start with new Worker(url, { type: 'module' }) so the screen stays smooth.
import { createHost } from './host.js';

const handle = createHost();
self.onmessage = (e) => {
  try { self.postMessage(handle(e.data)); } catch (err) { self.postMessage({ type: 'error', message: String(err?.message ?? err) }); }
};
