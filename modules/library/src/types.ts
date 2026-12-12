/**
 * Public contract for the DJ-VULCAO local library + waveform module.
 * Desktop-only, local-only: nothing in this module performs network I/O.
 */

/** Decoded PCM: one Float32Array per channel, values in [-1, 1]. */
export interface PcmData {
  sampleRate: number;
  channels: Float32Array[];
}

/** Container-level probe result. Durations from MP3 probing are estimates. */
export interface ContainerMetadata {
  format: 'wav' | 'mp3' | 'unknown';
  durationSec: number | null;
  sampleRate: number | null;
  channels: number | null;
  bitDepth: number | null;
  bitrateKbps: number | null;
  /** true when durationSec comes from a frame-count estimate, not a header. */
  durationEstimated: boolean;
  title?: string;
  artist?: string;
}

/** A track record owned by the library. */
export interface TrackRecord {
  id: string;
  title: string;
  artist?: string;
  durationSec: number;
  sampleRate: number;
  channels: number;
  format: string;
  byteSize: number;
  addedAt: number;
  /** Reserved for a future BPM analysis pass; not computed by this module. */
  bpm?: number;
  analysisStatus: 'pending' | 'ready' | 'failed';
  analysisError?: string;
  /** True when the browser audio record is stored as a sliceable Blob. */
  coverBlob?: boolean;
}

/** Columnar waveform peaks: one entry per bucket. */
export interface WaveformData {
  buckets: number;
  sampleRate: number;
  durationSec: number;
  channels: number;
  /** Most negative sample per bucket (<= 0). */
  min: Float32Array;
  /** Most positive sample per bucket (>= 0). */
  max: Float32Array;
  /** Optional 3-band magnitudes per bucket, 0..255 (Mixxx-style colouring). */
  bands?: {
    low: Uint8Array;
    mid: Uint8Array;
    high: Uint8Array;
  };
}

export type WaveformJobInput =
  | { kind: 'pcm'; pcm: PcmData }
  | { kind: 'wav-bytes'; bytes: ArrayBuffer };

export interface WaveformJobOptions {
  /** Columns to render. Default 2048. */
  buckets?: number;
  /** Compute 3-band magnitudes. Default true. */
  bands?: boolean;
}

export type WaveformRequest =
  | ({ type: 'peaks'; jobId: number } & WaveformJobOptions & { input: WaveformJobInput })
  | { type: 'cancel'; jobId: number };

export type WaveformResponse =
  | { type: 'peaks'; jobId: number; data: WaveformData }
  | { type: 'error'; jobId: number; message: string }
  | { type: 'cancelled'; jobId: number };

/** Storage backend contract. Two adapters ship: memory (tests) and idb (app). */
export interface LibraryStorage {
  putTrack(record: TrackRecord, audio: ArrayBuffer): Promise<void>;
  getTrack(id: string): Promise<TrackRecord | undefined>;
  listTracks(): Promise<TrackRecord[]>;
  removeTrack(id: string): Promise<void>;
  getAudio(id: string): Promise<ArrayBuffer | undefined>;
  getCoverTag?(id: string, signal?: AbortSignal): Promise<ArrayBuffer | null>;
  setAnalysis?(id: string, status: TrackRecord['analysisStatus'], error?: string): Promise<void>;
  putWaveform(id: string, data: WaveformData): Promise<void>;
  getWaveform(id: string): Promise<WaveformData | undefined>;
}

export interface ImportResult {
  file: string;
  ok: boolean;
  track?: TrackRecord;
  error?: string;
}

export type LibraryEvent =
  | { type: 'track-added'; track: TrackRecord }
  | { type: 'analysis'; trackId: string; status: TrackRecord['analysisStatus'] }
  | { type: 'track-removed'; trackId: string };
