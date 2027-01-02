// When each word is said: while the speech model writes, it looks at the sound, and where it looks is when it was said.
// Sums only, no browser.

// How strongly each token looks at each moment (rows: tokens, columns: 1/50 s), from a few "heads" of the model known to
// follow the sound. Smoothed, and every head counts the same.
export function looks(heads, tokens, moments) {
  const out = new Float32Array(tokens * moments), near = new Float32Array(7);
  for (const h of heads) {
    // Each moment is compared over the tokens: some moments draw every look and say nothing.
    const even = new Float32Array(h.length);
    for (let m = 0; m < moments; m++) {
      let a = 0, d = 0;
      for (let t = 0; t < tokens; t++) a += h[t * moments + m] / tokens;
      for (let t = 0; t < tokens; t++) d += (h[t * moments + m] - a) ** 2 / tokens;
      d = Math.sqrt(d) || 1;
      for (let t = 0; t < tokens; t++) even[t * moments + m] = (h[t * moments + m] - a) / d;
    }
    for (let t = 0; t < tokens; t++) for (let m = 0; m < moments; m++) {
      for (let k = -3; k <= 3; k++) near[k + 3] = even[t * moments + Math.min(moments - 1, Math.abs(m + k))];
      out[t * moments + m] += near.sort()[3] / heads.length;
    }
  }
  return out;
}

// The best way through that picture that never goes back: for each token the moment it starts.
export function path(look, tokens, moments) {
  const W = moments + 1, cost = new Float64Array((tokens + 1) * W).fill(Infinity), way = new Uint8Array((tokens + 1) * W);
  cost[0] = 0;
  for (let t = 1; t <= tokens; t++) for (let m = 1; m <= moments; m++) {
    const both = cost[(t - 1) * W + m - 1], token = cost[(t - 1) * W + m], stay = cost[t * W + m - 1];
    const w = both < token && both < stay ? 0 : token < both && token < stay ? 1 : 2;
    cost[t * W + m] = [both, token, stay][w] - look[(t - 1) * moments + m - 1];
    way[t * W + m] = w;
  }
  const start = new Array(tokens).fill(0);
  for (let t = tokens, m = moments; t > 0 && m > 0;) {
    start[t - 1] = m - 1;
    const w = way[t * W + m];
    if (w !== 2) t--;
    if (w !== 1) m--;
  }
  return start;
}
