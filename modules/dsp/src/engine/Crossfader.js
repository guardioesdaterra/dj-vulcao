// Crossfader.js - equal-power crossfade between bus A and bus B.
// x = 0 -> only A, x = 1 -> only B, x = 0.5 -> both at ~-3 dB.

export class Crossfader {
  constructor(context) {
    this.context = context;
    this.busA = context.createGain();
    this.busB = context.createGain();
    this.out = context.createGain();
    this.busA.connect(this.out);
    this.busB.connect(this.out);
    this.x = 0.5;
    this.busA.gain.value = this.busB.gain.value = Math.SQRT1_2;
  }

  setPosition(x, { at } = {}) {
    const t = at ?? this.context.currentTime;
    if (!Number.isFinite(x)) throw new TypeError('Crossfader position must be finite');
    const clamped = Math.max(0, Math.min(1, x));
    const gA = Math.cos(clamped * Math.PI / 2);
    const gB = Math.sin(clamped * Math.PI / 2);
    this.busA.gain.setTargetAtTime(gA, t, 0.005);
    this.busB.gain.setTargetAtTime(gB, t, 0.005);
    this.x = clamped;
  }

  // Current settled gains (for tests/UI display).
  gains() {
    return {
      a: Math.cos(this.x * Math.PI / 2),
      b: Math.sin(this.x * Math.PI / 2),
    };
  }
}
