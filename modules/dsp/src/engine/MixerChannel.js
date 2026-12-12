// MixerChannel.js - per-deck channel strip:
// input -> trim -> low shelf -> mid peak -> high shelf -> filter knob -> fader -> out
// `out` feeds a crossfader bus; `fxSend` feeds an effect unit.

export class MixerChannel {
  constructor(context, { name = 'ch' } = {}) {
    this.context = context;
    this.name = name;

    this.input = context.createGain();

    this.trim = context.createGain();
    this.trim.gain.value = 1.0;

    // 3-band EQ. Frequencies match typical DJ mixer bands.
    this.eqLow = context.createBiquadFilter();
    this.eqLow.type = 'lowshelf';
    this.eqLow.frequency.value = 250;

    this.eqMid = context.createBiquadFilter();
    this.eqMid.type = 'peaking';
    this.eqMid.frequency.value = 1000;
    this.eqMid.Q.value = 0.9;

    this.eqHigh = context.createBiquadFilter();
    this.eqHigh.type = 'highshelf';
    this.eqHigh.frequency.value = 4000;

    // Single filter knob: -1..0 lowpass sweep, 0..+1 highpass sweep.
    this.filter = context.createBiquadFilter();
    this.filter.type = 'peaking'; // neutral until knob moves
    this.filter.Q.value = 1.1;

    this.fader = context.createGain();
    this.fader.gain.value = 1.0;

    this.out = context.createGain();
    this.fxSend = context.createGain();
    this.fxSend.gain.value = 0; // dry by default

    this.input
      .connect(this.trim)
      .connect(this.eqLow)
      .connect(this.eqMid)
      .connect(this.eqHigh)
      .connect(this.filter)
      .connect(this.fader)
      .connect(this.out);
    this.fader.connect(this.fxSend);
  }

  // EQ gains in dB. Kill ranges in real mixers reach -inf; -40 dB is a
  // practical kill that BiquadFilter handles cleanly.
  setEq({ low, mid, high } = {}) {
    const t = this.context.currentTime;
    if (low !== undefined) this.eqLow.gain.setTargetAtTime(low, t, 0.005);
    if (mid !== undefined) this.eqMid.gain.setTargetAtTime(mid, t, 0.005);
    if (high !== undefined) this.eqHigh.gain.setTargetAtTime(high, t, 0.005);
  }

  // Filter knob -1..1. 0 = neutral (0 dB peaking, flat phase and magnitude).
  setFilterKnob(v) {
    if (!Number.isFinite(v)) throw new TypeError('Filter value must be finite');
    const t = this.context.currentTime;
    const clamped = Math.max(-1, Math.min(1, v));
    if (Math.abs(clamped) < 0.02) {
      this.filter.type = 'peaking';
      return;
    }
    if (clamped < 0) {
      this.filter.type = 'lowpass';
      // sweep 20 kHz -> 60 Hz exponentially
      this.filter.frequency.setTargetAtTime(Math.min(20000, this.context.sampleRate * 0.49) * Math.pow(0.003, -clamped), t, 0.01);
    } else {
      this.filter.type = 'highpass';
      // sweep 20 Hz -> 8 kHz exponentially
      this.filter.frequency.setTargetAtTime(20 * Math.pow(400, clamped), t, 0.01);
    }
  }

  setTrim(db) { this.trim.gain.setTargetAtTime(Math.pow(10, db / 20), this.context.currentTime, 0.005); }
  setFader(v) { this.fader.gain.setTargetAtTime(v, this.context.currentTime, 0.005); }
  setFxSend(v) { this.fxSend.gain.setTargetAtTime(v, this.context.currentTime, 0.005); }
}
