// Fetches the free models that our tools use, in the page and in Node. Each file must have the size and the SHA-256 written in its list, or it is not used.
const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
/** files: { name: [bytes, sha256] }. from(name): the folder it lies in. sorry: what is said when it fails; or: what else can be done. */
export function getter(files, from, sorry, or = "") {
  /** The bytes when they are right, else an error in plain words. */
  async function checked(name, bytes) {
    const [size, sum] = files[name] ?? [];
    if (bytes.length !== size || hex(await crypto.subtle.digest("SHA-256", bytes)) !== sum) throw new Error(`The file ${name} did not arrive whole. Please try again.`);
    return bytes;
  }
  /** Fetches one file; told(bytes) hears of each piece that arrives. */
  async function fetched(name, told = () => {}, signal) {
    let answer; try { answer = await fetch(`${from(name)}/${name}`, { signal }); } catch (e) { if (signal?.aborted) throw e; throw new Error(`${sorry}. Look at your connection${or}.`); }
    if (!answer.ok) throw new Error(`${sorry} (answer ${answer.status}). Try again in a minute${or}.`);
    const size = files[name][0], all = new Uint8Array(size), reader = answer.body.getReader(); let at = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; if (at + value.length > size) { reader.cancel(); at = -1; break; } all.set(value, at); at += value.length; told(value.length); }
    return checked(name, at === size ? all : new Uint8Array(0));
  }
  return { checked, fetched, address: (name) => `${from(name)}/${name}` };
}
/** In a page: kept by the browser after the first time. count(bytes) hears of every byte of the files it is asked about. */
export function inBrowser({ checked, fetched, address }, store, counted, count) {
  const kept = async () => { try { return await caches.open(store); } catch { return null; } }; // a private window may have no store
  return async (name) => {
    const box = await kept(), url = address(name), old = await box?.match(url);
    if (old) { try { const bytes = await checked(name, new Uint8Array(await old.arrayBuffer())); if (counted.includes(name)) count(bytes.length); return bytes; } catch { await box.delete(url); } }
    const bytes = await fetched(name, counted.includes(name) ? count : undefined);
    try { await box?.put(url, new Response(bytes)); } catch { /* no room: it is fetched again next time */ }
    return bytes;
  };
}
/** In a page: opens the engine that runs the models. */
export async function engineInBrowser(file) {
  const asCode = (bytes) => URL.createObjectURL(new Blob([bytes], { type: "text/javascript" })), [api, glue, wasm] = await Promise.all(["ort-api.mjs", "ort.mjs", "ort.wasm"].map(file)), ort = await import(asCode(api));
  Object.assign(ort.env.wasm, { numThreads: 1, wasmPaths: { mjs: asCode(glue) }, wasmBinary: wasm }); return ort;
}
