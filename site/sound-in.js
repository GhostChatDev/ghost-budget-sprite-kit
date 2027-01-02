// A sound or a video comes into the page: picked, dropped or recorded. It is read by the browser on this device and sent nowhere.
const MB = 1024 * 1024, MOST = 600 * MB;
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** One channel at the rate asked for. */
export async function readSound(blob, rate, longest) {
  if (blob.size > MOST) throw new Error("This file is over 600 MB. Please take a shorter one."); if (!blob.size) throw new Error("This file is empty.");
  let sound; try { sound = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await blob.arrayBuffer()); } catch { throw new Error("Your browser finds no sound it can read in this file. MP3, WAV, M4A, OGG and most MP4 and WebM videos work."); }
  if (sound.duration > longest * 60) throw new Error(`This is ${Math.ceil(sound.duration / 60)} minutes long; ${longest} minutes at once is the most. Please cut it into parts.`);
  const out = sound.getChannelData(0).slice(), n = sound.numberOfChannels; for (let c = 1; c < n; c++) { const x = sound.getChannelData(c); for (let i = 0; i < out.length; i++) out[i] += x[i]; } if (n > 1) for (let i = 0; i < out.length; i++) out[i] /= n;
  return out;
}
/** box holds an input of type file, a [data-record] button and a [data-name] line. take({ blob, name }) gets what came in; told(text) what went wrong. */
export function soundIn(box, take, told) {
  const input = box.querySelector("input[type=file]"), button = box.querySelector("[data-record]"), line = box.querySelector("[data-name]"); let recorder = null, tick;
  const came = (blob, name) => { line.textContent = name; told(""); take({ blob, name }); };
  input.onchange = () => { const f = input.files[0]; if (f) came(f, f.name); input.value = ""; };
  box.ondragover = (e) => { e.preventDefault(); box.classList.add("over"); }; box.ondragleave = () => box.classList.remove("over");
  box.ondrop = (e) => { e.preventDefault(); box.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) came(f, f.name); };
  if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder) { button.hidden = true; return; }
  button.onclick = async () => {
    if (recorder) { recorder.stop(); return; } let stream; button.disabled = true;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } }); } catch { told("The microphone is not open for this page. Allow it in your browser, or choose a file."); return; } finally { button.disabled = false; }
    const pieces = [], began = Date.now(); recorder = new MediaRecorder(stream); recorder.ondataavailable = (e) => pieces.push(e.data);
    recorder.onstop = () => { clearInterval(tick); for (const t of stream.getTracks()) t.stop(); const type = recorder.mimeType; recorder = null; button.textContent = "Record"; button.classList.remove("live"); came(new Blob(pieces, { type }), `Recording, ${clock((Date.now() - began) / 1000)}`); };
    recorder.start(); button.classList.add("live"); const show = () => { button.textContent = `Stop, ${clock((Date.now() - began) / 1000)}`; }; show(); tick = setInterval(show, 500);
  };
}
