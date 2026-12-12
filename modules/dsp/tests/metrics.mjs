// metrics.mjs - measurements on rendered Float32 PCM.

export function rms(data, start = 0, end = data.length) {
  let sum = 0;
  for (let i = start; i < end; i++) sum += data[i] * data[i];
  return Math.sqrt(sum / Math.max(1, end - start));
}

export function db(v) { return 20 * Math.log10(Math.max(v, 1e-12)); }

// Goertzel magnitude at `freq` Hz over a window. Robust for band-pass tests.
export function goertzel(data, sampleRate, freq, start = 0, end = data.length) {
  const n = end - start;
  const k = Math.round(n * freq / sampleRate);
  const w = 2 * Math.PI * k / n;
  const coeff = 2 * Math.cos(w);
  let s0 = 0, s1 = 0, s2 = 0;
  for (let i = start; i < end; i++) {
    s0 = data[i] + coeff * s1 - s2;
    s2 = s1; s1 = s0;
  }
  return Math.sqrt(s1 * s1 + s2 * s2 - coeff * s1 * s2) / (n / 2);
}

// Dominant frequency by zero crossings in a window (fine for pure sines).
export function zeroCrossFreq(data, sampleRate, start = 0, end = data.length) {
  let crossings = 0;
  for (let i = start + 1; i < end; i++) {
    if ((data[i - 1] < 0) !== (data[i] < 0)) crossings++;
  }
  return (crossings / 2) / ((end - start) / sampleRate);
}

// Times (seconds) of local peaks above `threshold`, for impulse/echo tests.
export function peakTimes(data, sampleRate, threshold = 0.1) {
  const times = [];
  for (let i = 1; i < data.length - 1; i++) {
    if (Math.abs(data[i]) >= threshold &&
        Math.abs(data[i]) >= Math.abs(data[i - 1]) &&
        Math.abs(data[i]) > Math.abs(data[i + 1])) {
      // merge peaks within 2 ms
      const t = i / sampleRate;
      if (times.length === 0 || t - times[times.length - 1].t > 0.002) {
        times.push({ t, amp: Math.abs(data[i]) });
      }
    }
  }
  return times;
}

export function peakAbs(data, start = 0, end = data.length) {
  let p = 0;
  for (let i = start; i < end; i++) p = Math.max(p, Math.abs(data[i]));
  return p;
}
