// Lykkja — turn a picture (a sketch, a logo, a photo) into a mosaic chart.
// The picture is read as the LOOK she wants; the DCs are solved from it.

export async function loadImage(file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
  return img;
}

// Sample the image into w×h cells → darkness 0..1 per cell (row 0 = bottom).
export function sample(img, w, h) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
  c.imageSmoothingQuality = 'high';
  c.drawImage(img, 0, 0, w, h);
  const d = c.getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const a = d[i + 3] / 255;
    const lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    out[(h - 1 - y) * w + x] = 1 - (lum * a + (1 - a));
  }
  return out;
}

// Darkness → which yarn (0 = background yarn A, 1 = pattern yarn B)
export function toLook(dark, threshold, invert) {
  const out = new Uint8Array(dark.length);
  for (let i = 0; i < dark.length; i++) out[i] = (dark[i] >= threshold) !== !!invert ? 1 : 0;
  return out;
}
