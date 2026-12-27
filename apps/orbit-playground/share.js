// One tap turns a flight into a picture with its score, to show someone.
export async function shareFlight(map, { title, stars, line }, toast) {
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))); // let the map redraw
  const ratio = map.width / map.clientWidth || 1;
  const band = Math.round(72 * ratio);
  const picture = document.createElement('canvas');
  picture.width = map.width;
  picture.height = map.height + band;
  const g = picture.getContext('2d');
  g.fillStyle = '#070a14';
  g.fillRect(0, 0, picture.width, picture.height);
  g.drawImage(map, 0, 0);
  const write = (text, x, y, size, color, bold = '') => {
    g.font = `${bold} ${size * ratio}px system-ui, sans-serif`;
    g.fillStyle = color;
    g.fillText(text, x * ratio, map.height + y * ratio, picture.width - 2 * x * ratio);
  };
  write(`${title}  ${stars}`, 12, 26, 18, '#ffc65c', 'bold');
  write(line, 12, 47, 13, '#e9ecf5');
  write('Orbit Playground: real gravity, your burns', 12, 64, 11, '#8f9bb3');
  const blob = await new Promise((done) => picture.toBlob(done, 'image/png'));
  const file = new File([blob], 'orbit-flight.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text: line });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return; // changed their mind
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  toast('Picture of your flight saved');
}
