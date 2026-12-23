// What you hear and feel after a scan, so you need not look at the screen.

const TONES = {
  added: [[880, 0, 0.09], [1320, 0.1, 0.12]], // two rising notes
  duplicate: [[520, 0, 0.1], [520, 0.16, 0.1]], // the same note twice
  error: [[180, 0, 0.35]], // a low buzz
};
const BUZZ = { added: 60, duplicate: [40, 70, 40], error: 250 };
const KEY = 'bookshelf-muted'; // per device, so not synced
let audio;

// Storage can be refused (private windows, embedded previews): sound still works.
let silent = null;
export function muted() {
  try {
    return silent ?? localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}
export function setMuted(value) {
  silent = value;
  try {
    localStorage.setItem(KEY, value ? '1' : '0');
  } catch { /* remembered until the app closes */ }
}

/** Browsers allow sound only after a tap or key press; a scanner's keys count. */
export function unlockSound() {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
  } catch { /* no audio on this device */ }
}

export function feedback(kind) {
  navigator.vibrate?.(BUZZ[kind]);
  if (muted() || !audio) return;
  for (const [frequency, start, length] of TONES[kind]) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = kind === 'error' ? 'square' : 'sine';
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0.25, audio.currentTime + start);
    volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + start + length);
    tone.connect(volume).connect(audio.destination);
    tone.start(audio.currentTime + start);
    tone.stop(audio.currentTime + start + length);
  }
}
