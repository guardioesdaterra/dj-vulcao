/**
 * Waveform analysis worker. Runs peak computation off the UI thread.
 * Protocol is defined in ../types (WaveformRequest / WaveformResponse).
 * Cancellation is cooperative: computePeaksAsync yields between chunks so
 * cancel messages are honoured mid-computation.
 *
 * In the Nuxt app, instantiate with: new Worker(new URL('./waveform.worker.ts', import.meta.url), { type: 'module' })
 */
import { computePeaksAsync } from '../peaks';
import { decodeWav } from '../wav';
import type { WaveformRequest, WaveformResponse } from '../types';

declare const self: DedicatedWorkerGlobalScope;

const cancelled = new Set<number>();

function post(msg: WaveformResponse, transfer?: Transferable[]): void {
  self.postMessage(msg, transfer ?? []);
}

self.onmessage = async (event: MessageEvent<WaveformRequest>) => {
  const msg = event.data;
  if (msg.type === 'cancel') {
    cancelled.add(msg.jobId);
    return;
  }
  const { jobId } = msg;
  try {
    let pcm;
    if (msg.input.kind === 'wav-bytes') {
      pcm = decodeWav(msg.input.bytes);
    } else {
      pcm = msg.input.pcm;
    }
    const data = await computePeaksAsync(pcm, {
      buckets: msg.buckets,
      bands: msg.bands,
      shouldContinue: () => !cancelled.has(jobId),
    });
    if (data === null) {
      post({ type: 'cancelled', jobId });
    } else {
      const transfer: Transferable[] = [data.min.buffer, data.max.buffer];
      if (data.bands) transfer.push(data.bands.low.buffer, data.bands.mid.buffer, data.bands.high.buffer);
      post({ type: 'peaks', jobId, data }, transfer);
    }
  } catch (err) {
    post({ type: 'error', jobId, message: err instanceof Error ? err.message : String(err) });
  } finally {
    cancelled.delete(jobId);
  }
};
