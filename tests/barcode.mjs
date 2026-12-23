// Draws EAN-13 barcodes as pixels, for decoder tests and the fake camera.
const L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const PARITY = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
const RIGHT = L.map((c) => [...c].map((b) => 1 - b).join(''));
const G = RIGHT.map((c) => [...c].reverse().join(''));

function modules(code) {
  const d = [...code].map(Number);
  let s = '101';
  for (let i = 1; i <= 6; i++) s += (PARITY[d[0]][i - 1] === 'L' ? L : G)[d[i]];
  s += '01010';
  for (let i = 7; i <= 12; i++) s += RIGHT[d[i]];
  return `${s}101`;
}

/** Grayscale picture of the barcode, centred, optionally sideways. */
export function picture(code, { width = 640, height = 480, scale = 3, sideways = false } = {}) {
  const bars = modules(code);
  const gray = new Uint8Array(width * height).fill(235);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [u, v] = sideways ? [y - height / 2, x - width / 2] : [x - width / 2, y - height / 2];
      const m = Math.floor((u + (bars.length * scale) / 2) / scale);
      if (Math.abs(v) < 70 && bars[m] === '1') gray[y * width + x] = 20;
    }
  }
  return { gray, width, height };
}

/** A few frames of raw video that Chromium can play as its camera. */
export function y4m(code, frames = 10) {
  const { gray, width, height } = picture(code);
  const chroma = Buffer.alloc((width / 2) * (height / 2) * 2, 128);
  const parts = [Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420jpeg\n`)];
  for (let i = 0; i < frames; i++) parts.push(Buffer.from('FRAME\n'), Buffer.from(gray), chroma);
  return Buffer.concat(parts);
}
