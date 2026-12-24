// Photos are shrunk on the device before they are saved, so a season of them
// stays small enough to sync: about 100 KB each.

export async function shrink(file, edge = 1000, limit = 180_000) {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const canvas = document.createElement('canvas');
  let out = '';
  for (let size = edge; size >= 400; size = Math.round(size * 0.8)) {
    const scale = Math.min(1, size / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    out = canvas.toDataURL('image/jpeg', 0.72);
    if (out.length <= limit) break;
  }
  image.close();
  return out;
}
