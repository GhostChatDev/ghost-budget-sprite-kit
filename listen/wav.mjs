// A WAV file to numbers, one channel: 8, 16, 24 or 32 bit, whole numbers or floats, any rate; then to the 16000 a second the listener wants.
export function readWav(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), word = (at) => String.fromCharCode(...b.subarray(at, at + 4)); let at = 12, form = null;
  if (b.length < 44 || word(0) !== "RIFF" || word(8) !== "WAVE") throw new Error("That is no WAV file.");
  while (at + 8 <= b.length) {
    const name = word(at), size = v.getUint32(at + 4, true), from = at + 8;
    if (name === "fmt ") form = { kind: v.getUint16(from, true) === 0xfffe ? v.getUint16(from + 24, true) : v.getUint16(from, true), channels: v.getUint16(from + 2, true), rate: v.getUint32(from + 4, true), bits: v.getUint16(from + 14, true) };
    if (name === "data") {
      if (!form || !form.channels || form.rate < 4000 || form.rate > 384000 || !((form.kind === 1 && [8, 16, 24, 32].includes(form.bits)) || (form.kind === 3 && form.bits === 32))) throw new Error("This kind of WAV file can not be read; 16 bit is the usual one.");
      const step = form.bits / 8, n = Math.floor(Math.min(size, b.length - from) / step / form.channels), out = new Float32Array(n);
      const one = form.kind === 3 ? (p) => v.getFloat32(p, true) : { 1: (p) => (b[p] - 128) / 128, 2: (p) => v.getInt16(p, true) / 32768, 3: (p) => ((v.getInt8(p + 2) << 16) | v.getUint16(p, true)) / 8388608, 4: (p) => v.getInt32(p, true) / 2147483648 }[step];
      for (let i = 0; i < n; i++) { let s = 0; for (let c = 0; c < form.channels; c++) s += one(from + (i * form.channels + c) * step); out[i] = Number.isFinite(s) ? s / form.channels : 0; }
      return { wave: out, rate: form.rate };
    }
    at = from + size + (size & 1);
  }
  throw new Error("There is no sound in this WAV file.");
}
/** Another rate, with a soft filter so that nothing high folds down. */
export function resampled(x, from, to) {
  if (from === to) return x; const cut = Math.min(1, to / from) * 0.95, W = Math.ceil(10 / cut), out = new Float32Array(Math.round((x.length * to) / from));
  for (let i = 0; i < out.length; i++) { const at = (i * from) / to, k0 = Math.floor(at); let s = 0, all = 0; for (let k = k0 - W + 1; k <= k0 + W; k++) { const t = at - k, w = (t === 0 ? cut : Math.sin(Math.PI * cut * t) / (Math.PI * t)) * (0.5 + 0.5 * Math.cos((Math.PI * t) / (W + 1))); all += w; if (k >= 0 && k < x.length) s += x[k] * w; } out[i] = s / all; }
  return out;
}
