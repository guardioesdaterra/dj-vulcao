// MasterBus.js - master section: input -> compressor (not a hard limiter) -> master gain -> out.
// `analyser` is exposed for level metering without an AudioWorklet.

export class MasterBus {
  constructor(context) {
    this.context = context;
    this.input = context.createGain();

    this.compressor = context.createDynamicsCompressor();
    this.compressor.threshold.value = -12;
    this.compressor.knee.value = 6;
    this.compressor.ratio.value = 12;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.25;

    this.masterGain = context.createGain();
    this.masterGain.gain.value = 0.9;

    this.analyser = context.createAnalyser();
    this.analyser.fftSize = 2048;

    this.input
      .connect(this.compressor)
      .connect(this.masterGain)
      .connect(this.analyser);
  }

  connect(dest) { this.analyser.connect(dest); }

  setMaster(v) { this.masterGain.gain.setTargetAtTime(v, this.context.currentTime, 0.01); }

  // Bypass compressor for A/B tests.
  setCompressorEnabled(on) {
    if (on) {
      this.input.disconnect();
      this.input.connect(this.compressor);
    } else {
      this.input.disconnect();
      this.input.connect(this.masterGain);
    }
  }
}
