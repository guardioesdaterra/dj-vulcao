// signals.mjs - synthetic test signals rendered into AudioBuffers.

export function makeBuffer(context, seconds, channels = 1) {
  const sr = context.sampleRate;
  return context.createBuffer(channels, Math.round(seconds * sr), sr);
}

// Mono sine at `freq`, amplitude `amp`, for `seconds`.
export function sine(context, freq, seconds, amp = 0.5) {
  const buf = makeBuffer(context, seconds);
  const d = buf.getChannelData(0);
  const sr = context.sampleRate;
  for (let i = 0; i < d.length; i++) d[i] = amp * Math.sin(2 * Math.PI * freq * i / sr);
  return buf;
}

// Sum of sines [{freq, amp}].
export function composite(context, parts, seconds) {
  const buf = makeBuffer(context, seconds);
  const d = buf.getChannelData(0);
  const sr = context.sampleRate;
  for (let i = 0; i < d.length; i++) {
    let v = 0;
    for (const p of parts) v += p.amp * Math.sin(2 * Math.PI * p.freq * i / sr);
    d[i] = v;
  }
  return buf;
}

// Silence except a single-sample click of `amp` at `atSeconds`.
export function clickTrack(context, seconds, clicks /* [{at, amp}] */) {
  const buf = makeBuffer(context, seconds);
  const d = buf.getChannelData(0);
  const sr = context.sampleRate;
  for (const c of clicks) {
    const idx = Math.round(c.at * sr);
    if (idx < d.length) d[idx] = c.amp ?? 1.0;
  }
  return buf;
}
