import { describe, expect, it } from 'vitest';
import { probeMetadata, parseFilename } from '../src/metadata';
import { readId3v2, skipId3, probeMp3 } from '../src/id3';
import { mp3WithTags, sineWav } from './fixtures';

describe('parseFilename', () => {
  it('parses "Artist - Title"', () => {
    expect(parseFilename('Calibre - Deep House Cut.wav')).toEqual({ artist: 'Calibre', title: 'Deep House Cut' });
  });
  it('strips a track number prefix', () => {
    expect(parseFilename('03 - Calibre - Deep House Cut.mp3')).toEqual({ artist: 'Calibre', title: 'Deep House Cut' });
  });
  it('falls back to bare title', () => {
    expect(parseFilename('gravação ensaio.mp3')).toEqual({ title: 'gravação ensaio' });
  });
});

describe('probeMetadata (WAV)', () => {
  it('reports exact duration and format from headers', () => {
    const meta = probeMetadata(sineWav(440, 2, 44100, 2), 'x.wav');
    expect(meta.format).toBe('wav');
    expect(meta.durationSec).toBeCloseTo(2, 3);
    expect(meta.sampleRate).toBe(44100);
    expect(meta.channels).toBe(2);
    expect(meta.bitDepth).toBe(16);
    expect(meta.durationEstimated).toBe(false);
  });
});

describe('ID3v2 / MP3 probe', () => {
  const buf = mp3WithTags('Faixa Teste', 'DJ Teste');

  it('reads TIT2/TPE1 tags', () => {
    expect(readId3v2(buf)).toEqual({ title: 'Faixa Teste', artist: 'DJ Teste' });
  });
  it('skipId3 lands on the frame sync', () => {
    const off = skipId3(buf);
    expect(new Uint8Array(buf)[off]).toBe(0xff);
  });
  it('probes bitrate, rate, channels and estimated duration', () => {
    const probe = probeMp3(buf);
    expect(probe.bitrateKbps).toBe(128);
    expect(probe.sampleRate).toBe(44100);
    expect(probe.channels).toBe(2);
    expect(probe.durationEstimated).toBe(true);
    expect(probe.durationSec!).toBeGreaterThan(9);
    expect(probe.durationSec!).toBeLessThan(11.5);
  });
  it('probeMetadata prefers tags over filename', () => {
    const meta = probeMetadata(buf, 'zz - ignore me.mp3');
    expect(meta.format).toBe('mp3');
    expect(meta.title).toBe('Faixa Teste');
    expect(meta.artist).toBe('DJ Teste');
  });
});
