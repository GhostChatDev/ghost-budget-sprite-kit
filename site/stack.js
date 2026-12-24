/**
 * Engine-free sprite-stack renderer and draw-plan calculator.
 * Matches sprite_stack.gd: slice_transform, draw_plan, and 4-way black outline.
 */

const OUTLINE_OFFSETS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const tintCache = new WeakMap();

/**
 * Compute per-slice source rects and 2D canvas matrices `[a, b, c, d, e, f]`.
 *
 * @param {object} meta - Strip JSON metadata (count, slice_w, slice_h, squash, spacing, frames)
 * @param {number} turn - Rotation in radians
 * @param {number} scale - Whole-number or float screen scale
 * @param {number} [frame=0] - Animation frame row (0 .. frames-1)
 * @returns {Array<{z:number, sx:number, sy:number, sw:number, sh:number, m:number[]}>}
 */
export function plan(meta, turn, scale = 1, frame = 0) {
  const count = Number(meta.count || 0);
  const sw = Number(meta.slice_w || 0);
  const sh = Number(meta.slice_h || 0);
  const q = Number(meta.squash ?? 0.75);
  const spacing = Number(meta.spacing ?? 1.0);
  const frames = Math.max(1, Number(meta.frames || 1));
  const f = Math.min(Math.max(0, Math.floor(frame)), frames - 1);

  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const a = cos * scale;
  const b = sin * q * scale;
  const cc = -sin * scale;
  const d = cos * q * scale;
  const ox = -sw / 2;
  const oy = -sh / 2;
  const sy = f * sh;

  const out = [];
  for (let z = 0; z < count; z += 1) {
    const e = a * ox + cc * oy;
    const ty = b * ox + d * oy - Math.round(z * spacing) * scale;
    out.push({
      z,
      sx: z * sw,
      sy,
      sw,
      sh,
      m: [a, b, cc, d, e, ty],
    });
  }
  return out;
}

/**
 * Create a solid-colour copy of `img` preserving its alpha mask.
 * Cached per image and colour string.
 *
 * @param {HTMLImageElement|HTMLCanvasElement|ImageBitmap} img
 * @param {string} colour
 * @returns {HTMLCanvasElement}
 */
export function tint(img, colour = "#000000") {
  let byColour = tintCache.get(img);
  if (!byColour) {
    byColour = new Map();
    tintCache.set(img, byColour);
  }
  if (byColour.has(colour)) {
    return byColour.get(colour);
  }
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "source-over";
  byColour.set(colour, canvas);
  return canvas;
}

/**
 * Draw a sprite stack onto a 2D canvas context.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {HTMLImageElement|HTMLCanvasElement|ImageBitmap} img
 * @param {object} meta
 * @param {number} x - Ground pivot X in canvas pixels
 * @param {number} y - Ground pivot Y in canvas pixels
 * @param {number} turn - Rotation in radians
 * @param {number} scale - Pixel scale
 * @param {{frame?:number, outline?:boolean, outlineColour?:string}} [options]
 */
export function draw(ctx, img, meta, x, y, turn, scale = 1, options = {}) {
  const frame = options.frame ?? 0;
  const outline = Boolean(options.outline);
  const outlineColour = options.outlineColour || "#000000";
  const slices = plan(meta, turn, scale, frame);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  if (outline) {
    const silhouette = tint(img, outlineColour);
    for (const [dx, dy] of OUTLINE_OFFSETS) {
      const ox = x + dx * scale;
      const oy = y + dy * scale;
      for (const s of slices) {
        const [a, b, cc, d, e, f] = s.m;
        ctx.setTransform(a, b, cc, d, ox + e, oy + f);
        ctx.drawImage(silhouette, s.sx, s.sy, s.sw, s.sh, 0, 0, s.sw, s.sh);
      }
    }
  }

  for (const s of slices) {
    const [a, b, cc, d, e, f] = s.m;
    ctx.setTransform(a, b, cc, d, x + e, y + f);
    ctx.drawImage(img, s.sx, s.sy, s.sw, s.sh, 0, 0, s.sw, s.sh);
  }

  ctx.restore();
}
