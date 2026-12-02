/**
 * Shared image optimisation for every upload in the app (product, category and banner photos in
 * the admin; enquiry, review and installation photos). Runs in the browser before upload:
 *
 * - Resizes so the longest side is at most `maxSize` px, keeping the aspect ratio. Large
 *   reductions are done in halving steps with high-quality smoothing, so text and edges stay sharp.
 * - Encodes once: WebP when the browser supports it (format 'auto'), otherwise JPEG. Images with
 *   transparency become PNG instead of JPEG, so a transparent logo never gets a black background;
 *   opaque JPEGs get a white fill.
 * - If the result is over `maxBytes`, retries at lower quality before giving up.
 * - Phone photos are drawn the right way up (EXIF orientation); metadata such as GPS is dropped.
 */

// Any image the browser can decode is accepted (as before); these only cover files whose type
// the browser leaves empty.
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|svg|heic|heif)$/i;
const HEIC = /^image\/hei[cf]$|\.(heic|heif)$/i;

const readAsDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Could not read the file.'));
    reader.readAsDataURL(blob);
  });

/** Decode the file into something drawable, honouring EXIF orientation. */
const decode = async (file) => {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (_) {
      /* fall back to <img> below */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
};

const sizeOf = (source) => [source.width || source.naturalWidth, source.height || source.naturalHeight];

const makeCanvas = (w, h) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return [canvas, ctx];
};

/** Resize to w×h, halving first while the image is more than twice the target (sharper result). */
const resize = (source, w, h) => {
  let [cw, ch] = sizeOf(source);
  let current = source;
  while (cw / 2 >= w * 1.0001 && ch / 2 >= h * 1.0001) {
    cw = Math.round(cw / 2);
    ch = Math.round(ch / 2);
    const [step, sctx] = makeCanvas(cw, ch);
    sctx.drawImage(current, 0, 0, cw, ch);
    current = step;
  }
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.drawImage(current, 0, 0, canvas.width, canvas.height);
  return canvas;
};

/** True when any pixel is not fully opaque (checked on a small copy, so it is fast). */
const hasTransparency = (canvas) => {
  const scale = Math.min(1, 256 / Math.max(canvas.width, canvas.height));
  const [probe, pctx] = makeCanvas(canvas.width * scale, canvas.height * scale);
  pctx.drawImage(canvas, 0, 0, probe.width, probe.height);
  const { data } = pctx.getImageData(0, 0, probe.width, probe.height);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
};

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

/** Copy onto white (for JPEG, which has no transparency). */
const onWhite = (canvas) => {
  const [flat, fctx] = makeCanvas(canvas.width, canvas.height);
  fctx.fillStyle = '#ffffff';
  fctx.fillRect(0, 0, flat.width, flat.height);
  fctx.drawImage(canvas, 0, 0);
  return flat;
};

/**
 * Optimise an image file for upload.
 * @param {File} file
 * @param {object} [options]
 * @param {number} [options.maxSize=1600]  longest side in px
 * @param {number} [options.quality=0.85]  0–1 for WebP/JPEG
 * @param {'auto'|'jpeg'} [options.format='auto']  'auto' = WebP if supported; 'jpeg' = JPEG
 *        (PNG either way when the image has transparency and WebP is not used)
 * @param {number} [options.maxBytes]  optional size limit for the result
 * @returns {Promise<{name: string, data: string, size: number, mime: string, width: number, height: number}>}
 */
export const optimizeImage = async (file, { maxSize = 1600, quality = 0.85, format = 'auto', maxBytes } = {}) => {
  const name = String(file?.name || 'image').slice(0, 120);
  if (!file) throw new Error('Please choose an image file.');
  if (!/^image\//i.test(file.type || '') && !IMAGE_EXT.test(name)) {
    throw new Error(`${name}: please choose a JPG, PNG or WebP image.`);
  }

  let source;
  try {
    source = await decode(file);
  } catch (_) {
    // Safari can open HEIC; other browsers cannot.
    if (HEIC.test(file.type || '') || HEIC.test(name)) {
      throw new Error(`${name}: this browser cannot open HEIC photos. Please choose a JPG or PNG (on iPhone: Settings → Camera → Formats → Most Compatible).`);
    }
    throw new Error(`${name}: this file could not be read as an image.`);
  }
  const [sw, sh] = sizeOf(source);
  if (!sw || !sh) throw new Error(`${name}: this file could not be read as an image.`);
  const scale = Math.min(1, maxSize / Math.max(sw, sh));
  const canvas = resize(source, sw * scale, sh * scale);
  if (typeof source.close === 'function') source.close();

  const transparent = hasTransparency(canvas);
  let flat = null; // white-backed copy, made only if JPEG is needed

  const encode = async (q) => {
    if (format === 'auto') {
      const webp = await toBlob(canvas, 'image/webp', q);
      if (webp && webp.type === 'image/webp') return webp; // browser supports WebP encoding
    }
    if (transparent) return toBlob(canvas, 'image/png');
    flat = flat || onWhite(canvas);
    return toBlob(flat, 'image/jpeg', q);
  };

  let blob = await encode(quality);
  if (maxBytes && blob && blob.size > maxBytes && blob.type !== 'image/png') {
    for (const q of [Math.min(quality, 0.75), 0.65, 0.55]) {
      blob = await encode(q);
      if (blob.size <= maxBytes) break;
    }
  }
  if (!blob) throw new Error(`${name}: this image could not be processed.`);
  if (maxBytes && blob.size > maxBytes) {
    throw new Error(`${name} is too large even after compressing. Please choose a smaller image.`);
  }

  return { name, data: await readAsDataUrl(blob), size: blob.size, mime: blob.type, width: canvas.width, height: canvas.height };
};

export default optimizeImage;
