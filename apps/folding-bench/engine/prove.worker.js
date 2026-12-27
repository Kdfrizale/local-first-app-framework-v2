// Runs the proof off the main thread so the screen stays usable.
import { prove } from './proofs.js';

self.onmessage = ({ data }) => {
  try {
    self.postMessage(prove(data.id));
  } catch (error) {
    self.postMessage({ id: data.id, error: String(error?.message ?? error) });
  }
};
