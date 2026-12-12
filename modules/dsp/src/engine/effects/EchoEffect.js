// Wet-only send return. The channel strip supplies the dry path.
export class EchoEffect {
  constructor(context) {
    this.context = context;
    this.input = context.createGain();
    this.delay = context.createDelay(2);
    this.delay.delayTime.value = 0.25;
    this.feedback = context.createGain();
    this.feedback.gain.value = 0.4;
    this.out = context.createGain();
    this.input.connect(this.delay);
    this.delay.connect(this.feedback).connect(this.delay);
    this.delay.connect(this.out);
  }

  setDelayTime(seconds) {
    if (!Number.isFinite(seconds)) throw new TypeError('Delay must be finite');
    this.delay.delayTime.setTargetAtTime(Math.min(2, Math.max(0.01, seconds)), this.context.currentTime, 0.01);
  }
  setFeedback(v) {
    if (!Number.isFinite(v)) throw new TypeError('Feedback must be finite');
    this.feedback.gain.setTargetAtTime(Math.min(0.9, Math.max(0, v)), this.context.currentTime, 0.01);
  }
}
