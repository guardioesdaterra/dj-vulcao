// One source per start. Positions are always buffer seconds, rates are positive.
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const finite = (x, label) => {
  if (!Number.isFinite(x)) throw new TypeError(`${label} must be finite`);
  return x;
};

export class Deck {
  constructor(context, { name = 'deck' } = {}) {
    this.context = context;
    this.name = name;
    this.buffer = null;
    this.rate = 1;
    this.position = 0;
    this.playing = false;
    this.startedAt = 0;
    this._source = null;
    this._stopAt = Infinity;
    this.output = context.createGain();
  }

  loadBuffer(buffer) {
    this.stop();
    this.buffer = buffer;
  }

  get duration() { return this.buffer?.duration ?? 0; }

  _positionAt(at) {
    return clamp(this.position + Math.max(0, at - this.startedAt) * this.rate, 0, this.duration);
  }

  currentPosition() {
    if (!this.playing) return this.position;
    return this._positionAt(Math.min(this.context.currentTime, this._stopAt));
  }

  play({ at = this.context.currentTime, offset } = {}) {
    if (!this.buffer) throw new Error(`${this.name}: no buffer loaded`);
    const now = this.context.currentTime;
    const when = Math.max(now, finite(at, 'Start time'));
    const prior = this._source;
    const from = offset === undefined
      ? (prior ? this._positionAt(Math.min(when, this._stopAt)) : this.position)
      : clamp(finite(offset, 'Offset'), 0, this.duration);
    if (prior && offset === undefined && this.playing && when < this._stopAt && from < this.duration) return;
    if (prior && when < this._stopAt) prior.stop(when);
    const source = this.context.createBufferSource();
    source.buffer = this.buffer;
    source.playbackRate.value = this.rate;
    source.connect(this.output);
    this._source = source;
    this._stopAt = Infinity;
    this.playing = true;
    this.position = offset === undefined && from === this.duration ? 0 : from;
    this.startedAt = when;
    source.onended = () => {
      source.disconnect();
      if (this._source !== source) return;
      this.position = Number.isFinite(this._stopAt) ? this._positionAt(this._stopAt) : this.duration;
      this.playing = false;
      this._source = null;
    };
    source.start(when, this.position);
  }

  pause({ at = this.context.currentTime } = {}) {
    if (!this._source) return;
    const now = this.context.currentTime;
    const when = Math.max(now, finite(at, 'Pause time'));
    if (when >= this._stopAt) return;
    this._source.stop(when);
    this._stopAt = when;
    if (when === now) {
      this.position = this._positionAt(when);
      this.playing = false;
      this._source = null;
    }
  }

  stop() {
    this.pause();
    this.position = 0;
  }

  seek(seconds) {
    const offset = clamp(finite(seconds, 'Seek position'), 0, this.duration);
    if (this.playing && offset < this.duration) this.play({ offset });
    else {
      this.pause();
      this.position = offset;
    }
  }

  setRate(rate) {
    const value = clamp(finite(rate, 'Rate'), 0.25, 4);
    const now = this.context.currentTime;
    this.position = this.currentPosition();
    if (this.playing) this.startedAt = Math.max(now, this.startedAt);
    this.rate = value;
    this._source?.playbackRate.setValueAtTime(value, now);
  }
}
