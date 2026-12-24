// Getting a sharp picture of a barcode: the right lens, continuous focus, a
// little zoom so the phone can be held far enough back to focus.

const CAMERA_KEY = 'lf-bookshelf-camera'; // per device: every phone differs
const ZOOM_KEY = 'lf-bookshelf-zoom';

const recall = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const remember = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch { /* chosen again next time */ }
};

const openStream = (deviceId) =>
  navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }),
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
  });

export const stopStream = (media) => media?.getTracks().forEach((t) => t.stop());
const trackOf = (media) => media.getVideoTracks()[0];
const abilities = (track) => track.getCapabilities?.() ?? {};

/** A lens that says how it focuses, and cannot do it by itself. */
const fixedFocus = (media) => {
  const modes = abilities(trackOf(media)).focusMode;
  return !!modes && !modes.includes('continuous');
};

/** The cameras on the back, the main one first. Names need permission first. */
export async function backCameras() {
  const all = (await navigator.mediaDevices.enumerateDevices?.()) ?? [];
  const main = (d) => (/\b0,? facing back/i.test(d.label) ? 0 : 1); // Android's "camera2 0"
  return all
    .filter((d) => d.kind === 'videoinput' && !/front|user|selfie/i.test(d.label))
    .sort((a, b) => main(a) - main(b));
}

/**
 * The camera you chose before, else one on the back that can focus. Phones with
 * several lenses do not always hand the browser the right one.
 */
export async function openBackCamera() {
  const saved = recall(CAMERA_KEY);
  if (saved) {
    try {
      return await openStream(saved);
    } catch (error) {
      if (error.name === 'NotAllowedError') throw error;
    }
  }
  let media = await openStream();
  if (!fixedFocus(media)) return media;
  const current = trackOf(media).getSettings?.().deviceId;
  for (const camera of await backCameras()) {
    if (camera.deviceId === current) continue;
    stopStream(media);
    try {
      media = await openStream(camera.deviceId);
    } catch {
      continue;
    }
    if (!fixedFocus(media)) {
      remember(CAMERA_KEY, camera.deviceId);
      return media;
    }
  }
  stopStream(media);
  return openStream();
}

/** Remember the camera after this one, so the next start opens it. */
export async function chooseNextCamera(media) {
  const cameras = await backCameras();
  const current = trackOf(media).getSettings?.().deviceId;
  const next = cameras[(cameras.findIndex((c) => c.deviceId === current) + 1) % cameras.length];
  if (next) remember(CAMERA_KEY, next.deviceId);
}

/** Focus, zoom and light for one open camera. */
export function controls(media) {
  const track = trackOf(media);
  const can = abilities(track);
  // Zoom numbers differ between phones; "normal" is 1 or the smallest allowed.
  const near = can.zoom ? Math.max(can.zoom.min, 1) : 1;
  const far = can.zoom ? Math.min(can.zoom.max, near * 2) : 1;
  const hasZoom = far > near;
  const saved = recall(ZOOM_KEY);
  let zoomed = hasZoom && saved !== 'off';
  let light = false;

  // Each setting in its own set, so one the camera refuses does not lose the rest.
  const apply = (focus = 'continuous') =>
    track.applyConstraints?.({
      advanced: [
        ...(can.focusMode?.includes(focus) ? [{ focusMode: focus }] : []),
        ...(hasZoom ? [{ zoom: zoomed ? far : near }] : []),
        ...(can.torch ? [{ torch: light }] : []),
      ],
    }).catch(() => {});

  apply();
  return {
    hasZoom,
    hasLight: !!can.torch,
    get zoomed() {
      return zoomed;
    },
    toggleZoom() {
      zoomed = !zoomed;
      remember(ZOOM_KEY, zoomed ? 'on' : 'off');
      return apply();
    },
    toggleLight() {
      light = !light;
      return apply();
    },
    /** Make the lens look again. */
    async refocus() {
      await apply(can.focusMode?.includes('single-shot') ? 'single-shot' : 'manual');
      await new Promise((r) => setTimeout(r, 500));
      await apply();
    },
  };
}
