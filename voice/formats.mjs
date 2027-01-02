// The made sound as a file: WAV, MP3 (our own maker) or OGG with Opus (by the browser's own encoder, where it has one; the OGG around it is ours).
import { mp3Of } from "./mp3.mjs";
import { wavOf } from "./talk.mjs";

export const FORMATS = { mp3: ["MP3", "audio/mpeg"], wav: ["WAV", "audio/wav"], ogg: ["OGG", "audio/ogg"] };
const SIZES = { mp3: [64, 128], ogg: [40, 96] }; // thousand bits a second: standard, high
const opus = (rate, high) => ({ codec: "opus", sampleRate: rate, numberOfChannels: 1, bitrate: SIZES.ogg[high ? 1 : 0] * 1000 });
export const canOgg = async () => { try { return (await AudioEncoder.isConfigSupported(opus(24000, false))).supported === true; } catch { return false; } };

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n << 24; for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1; return c >>> 0; });
/** One page of an OGG file. packets: whole ones; at: samples of 48000 a second up to its end. */
export function page(packets, at, number, { first = false, last = false } = {}) {
  const marks = packets.flatMap((p) => [...Array(Math.floor(p.length / 255)).fill(255), p.length % 255]), body = packets.reduce((n, p) => n + p.length, 0), out = new Uint8Array(27 + marks.length + body), v = new DataView(out.buffer);
  out.set([79, 103, 103, 83, 0, (first ? 2 : 0) | (last ? 4 : 0)]); v.setBigInt64(6, BigInt(at), true); v.setUint32(14, 0x434b, true); v.setUint32(18, number, true); out[26] = marks.length; out.set(marks, 27);
  let to = 27 + marks.length; for (const p of packets) { out.set(p, to); to += p.length; }
  let crc = 0; for (const b of out) crc = ((crc << 8) ^ TABLE[((crc >>> 24) ^ b) & 255]) >>> 0; v.setUint32(22, crc, true); return out;
}
/** Opus packets of 20 ms to an OGG file. long: the sound in samples of 48000 a second. */
export function oggOf(packets, long, skip = 312) {
  const head = new Uint8Array(19), v = new DataView(head.buffer), name = new TextEncoder().encode("Comet Kit"), tags = new Uint8Array(8 + 4 + name.length + 4);
  head.set(new TextEncoder().encode("OpusHead")); head[8] = 1; head[9] = 1; v.setUint16(10, skip, true); v.setUint32(12, 24000, true);
  tags.set(new TextEncoder().encode("OpusTags")); new DataView(tags.buffer).setUint32(8, name.length, true); tags.set(name, 12);
  const pages = [page([head], 0, 0, { first: true }), page([tags], 0, 1)];
  for (let i = 0; i < packets.length; i += 50) { const last = i + 50 >= packets.length; pages.push(page(packets.slice(i, i + 50), last ? long + skip : (i + 50) * 960, pages.length, { last })); }
  const out = new Uint8Array(pages.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of pages) { out.set(p, at); at += p.length; } return out;
}
async function ogg(wave, rate, high) {
  const packets = []; let skip = 312, wrong = null;
  const coder = new AudioEncoder({ output: (chunk, more) => { const d = more?.decoderConfig?.description; if (d) { const b = ArrayBuffer.isView(d) ? new DataView(d.buffer, d.byteOffset, d.byteLength) : new DataView(d); if (b.byteLength >= 12) skip = b.getUint16(10, true); } const p = new Uint8Array(chunk.byteLength); chunk.copyTo(p); packets.push(p); }, error: (e) => { wrong = e; } });
  coder.configure(opus(rate, high)); const step = rate / 50, x = new Float32Array(Math.ceil((wave.length + rate / 25) / step) * step); x.set(wave); // a little stillness at the end, so nothing of the last word is lost
  for (let i = 0; i < x.length; i += step) { const data = new AudioData({ format: "f32", sampleRate: rate, numberOfFrames: step, numberOfChannels: 1, timestamp: Math.round((i / rate) * 1e6), data: x.slice(i, i + step) }); coder.encode(data); data.close(); }
  await coder.flush(); coder.close(); if (wrong || !packets.length) throw new Error("This browser could not make the OGG file. Please take MP3 or WAV."); return oggOf(packets, Math.round((wave.length * 48000) / rate), skip);
}
export const fileOf = async (wave, rate, format = "wav", high = false) => (format === "mp3" ? mp3Of(wave, SIZES.mp3[high ? 1 : 0]) : format === "ogg" ? ogg(wave, rate, high) : wavOf(wave, rate));
