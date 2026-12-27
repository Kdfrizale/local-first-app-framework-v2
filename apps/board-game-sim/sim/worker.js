// Runs simulation chunks off the screen's thread.
import { createHandler } from './handle.js';

const handle = createHandler();
self.onmessage = ({ data }) => self.postMessage(handle(data));
