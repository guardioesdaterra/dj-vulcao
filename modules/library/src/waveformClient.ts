/**
 * Main-thread client for the waveform worker: priority queue, dedupe,
 * cancellation, and transfer of PCM channel buffers (zero-copy).
 */
import { PriorityQueue } from './queue';
import type { WaveformData, WaveformJobInput, WaveformJobOptions, WaveformRequest, WaveformResponse } from './types';

export interface PendingJob {
  input: WaveformJobInput;
  options: WaveformJobOptions;
  priority: number;
  resolve: (data: WaveformData) => void;
  reject: (err: Error) => void;
}

export interface WaveformClientLike {
  computePeaks(input: WaveformJobInput, options?: WaveformJobOptions, priority?: number): Promise<WaveformData>;
  cancel(jobId: number): void;
  promote(jobId: number): boolean;
  readonly pending: number;
  dispose(): void;
}

interface WorkerLike {
  postMessage(msg: WaveformRequest, transfer?: Transferable[]): void;
  addEventListener(type: 'message', cb: (e: MessageEvent<WaveformResponse>) => void): void;
  removeEventListener?(type: 'message', cb: (e: MessageEvent<WaveformResponse>) => void): void;
  terminate(): void;
}

export class WaveformClient implements WaveformClientLike {
  private queue = new PriorityQueue<PendingJob>();
  private nextId = 1;
  private jobs = new Map<number, PendingJob>();
  private busy = false;

  constructor(private worker: WorkerLike) {
    worker.addEventListener('message', (e) => this.onMessage(e.data));
  }

  computePeaks(input: WaveformJobInput, options: WaveformJobOptions = {}, priority = 10): Promise<WaveformData> {
    const id = this.nextId++;
    return new Promise<WaveformData>((resolve, reject) => {
      const job: PendingJob = { input, options, priority, resolve, reject };
      this.jobs.set(id, job);
      this.queue.enqueue(id, job, priority);
      this.pump();
    });
  }

  /** Cancel a queued job; an active job is signalled cooperatively. */
  cancel(jobId: number): void {
    if (this.queue.cancel(jobId)) {
      this.jobs.get(jobId)?.reject(new Error('cancelled'));
      this.jobs.delete(jobId);
      return;
    }
    if (this.queue.activeId === jobId) {
      this.worker.postMessage({ type: 'cancel', jobId });
    }
  }

  /** Move a queued job to the front (e.g. the deck the user just loaded). */
  promote(jobId: number): boolean {
    const ok = this.queue.promote(jobId);
    if (ok) this.pump();
    return ok;
  }

  get pending(): number { return this.queue.pending; }

  dispose(): void {
    for (const [, job] of this.jobs) job.reject(new Error('client disposed'));
    this.jobs.clear();
    this.worker.terminate();
  }

  private pump(): void {
    if (this.busy) return;
    const next = this.queue.next();
    if (!next) return;
    const job = this.jobs.get(next.id);
    if (!job) { this.pump(); return; }
    this.busy = true;
    const msg: WaveformRequest = { type: 'peaks', jobId: next.id, buckets: job.options.buckets, bands: job.options.bands, input: job.input };
    const transfer: Transferable[] = [];
    if (job.input.kind === 'pcm') {
      for (const ch of job.input.pcm.channels) transfer.push(ch.buffer);
    } else {
      transfer.push(job.input.bytes);
    }
    this.worker.postMessage(msg, transfer);
  }

  private onMessage(msg: WaveformResponse): void {
    const job = this.jobs.get(msg.jobId);
    this.jobs.delete(msg.jobId);
    this.queue.complete(msg.jobId);
    this.busy = false;
    if (job) {
      if (msg.type === 'peaks') job.resolve(msg.data);
      else if (msg.type === 'cancelled') job.reject(new Error('cancelled'));
      else job.reject(new Error(msg.message));
    }
    this.pump();
  }
}

/** Synchronous in-process stand-in: same contract, no worker (tests, SSR-safe fallback). */
export class InlineWaveformClient implements WaveformClientLike {
  private queue = new PriorityQueue<PendingJob>();
  private nextId = 1;
  private running = false;

  computePeaks(input: WaveformJobInput, options: WaveformJobOptions = {}, priority = 10): Promise<WaveformData> {
    const id = this.nextId++;
    return new Promise<WaveformData>((resolve, reject) => {
      this.queue.enqueue(id, { input, options, priority, resolve, reject }, priority);
      void this.drain();
    });
  }

  private async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      let next = this.queue.next();
      while (next) {
        const job = next.payload;
        try {
          const { computePeaksAsync } = await import('./peaks');
          const { decodeWav } = await import('./wav');
          const pcm = job.input.kind === 'pcm' ? job.input.pcm : decodeWav(job.input.bytes);
          const data = await computePeaksAsync(pcm, job.options);
          if (data) job.resolve(data); else job.reject(new Error('cancelled'));
        } catch (err) {
          job.reject(err instanceof Error ? err : new Error(String(err)));
        }
        this.queue.complete(next.id);
        next = this.queue.next();
      }
    } finally {
      this.running = false;
    }
  }

  cancel(): void { /* inline jobs run to completion between microtasks; use a real worker for hard cancel */ }
  promote(): boolean { return false; }
  get pending(): number { return this.queue.pending; }
  dispose(): void { /* nothing to release */ }
}
