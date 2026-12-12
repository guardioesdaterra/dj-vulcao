/**
 * IndexedDB storage adapter for the Nuxt app. Audio bytes, track records and
 * peaks persist in the browser profile, origin-scoped, never transmitted.
 * No dependency on idb libraries: thin promise wrapper over the raw API.
 */
import { blobCoverTag } from '../id3-header.mjs';
import type { LibraryStorage, TrackRecord, WaveformData } from '../types';

const DB_NAME = 'dj-vulcao-library';
const DB_VERSION = 1;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('IndexedDB error'));
  });
}

export class IdbStorage implements LibraryStorage {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const open = indexedDB.open(DB_NAME, DB_VERSION);
        open.onupgradeneeded = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio');
          if (!db.objectStoreNames.contains('waveforms')) db.createObjectStore('waveforms');
        };
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error ?? new Error('IndexedDB open failed'));
      });
    }
    return this.dbPromise;
  }

  private async store(name: string, mode: IDBTransactionMode): Promise<IDBObjectStore> {
    const db = await this.db();
    return db.transaction(name, mode).objectStore(name);
  }

  async putTrack(record: TrackRecord, audio: ArrayBuffer): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(['tracks', 'audio'], 'readwrite');
    tx.objectStore('tracks').put({ ...record, coverBlob: true });
    tx.objectStore('audio').put(new Blob([audio]), record.id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB tx failed'));
    });
  }
  async getTrack(id: string): Promise<TrackRecord | undefined> {
    return (await req((await this.store('tracks', 'readonly')).get(id))) ?? undefined;
  }
  async listTracks(): Promise<TrackRecord[]> {
    const all = (await req((await this.store('tracks', 'readonly')).getAll())) as TrackRecord[];
    return all.sort((a, b) => a.addedAt - b.addedAt);
  }
  async removeTrack(id: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(['tracks', 'audio', 'waveforms'], 'readwrite');
    tx.objectStore('tracks').delete(id);
    tx.objectStore('audio').delete(id);
    tx.objectStore('waveforms').delete(id);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB tx failed'));
    });
  }
  async getAudio(id: string): Promise<ArrayBuffer | undefined> {
    const audio = await this.audioValue(id);
    return audio instanceof Blob ? audio.arrayBuffer() : audio ?? undefined;
  }
  private async audioValue(id: string): Promise<Blob | ArrayBuffer | undefined> {
    return (await req((await this.store('audio', 'readonly')).get(id))) ?? undefined;
  }
  async getCoverTag(id: string, signal?: AbortSignal): Promise<ArrayBuffer | null> {
    if (signal?.aborted) return null;
    // IndexedDB has no partial ArrayBuffer reads. Do not materialize old
    // audio values merely to inspect covers. Version 2 imports store Blobs.
    return (await blobCoverTag(await this.coverAudioValue(id, signal), signal)) ?? null;
  }
  private async coverAudioValue(id: string, signal?: AbortSignal): Promise<Blob | null> {
    const track = await this.getTrack(id);
    if (!track?.coverBlob || signal?.aborted) return null;
    const audio = await this.audioValue(id);
    return audio instanceof Blob ? audio : null;
  }
  async putWaveform(id: string, data: WaveformData): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(['tracks','waveforms'], 'readwrite');
    const reqTrack = tx.objectStore('tracks').get(id);
    reqTrack.onsuccess = () => { if (reqTrack.result) tx.objectStore('waveforms').put(data, id); };
    await new Promise<void>((resolve,reject) => {
      tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error ?? new Error('IndexedDB tx failed'));
    });
  }
  async setAnalysis(id: string, status: TrackRecord['analysisStatus'], error?: string): Promise<void> {
    const store = await this.store('tracks','readwrite');
    const row = store.get(id);
    row.onsuccess = () => { if (row.result) {
      const r = { ...row.result, analysisStatus:status } as TrackRecord;
      if(error) r.analysisError=error; else delete r.analysisError;
      store.put(r);
    }};
    await new Promise<void>((resolve,reject) => {
      store.transaction.oncomplete = () => resolve(); store.transaction.onabort = () => reject(store.transaction.error ?? new Error('IndexedDB tx failed'));
    });
  }
  async getWaveform(id: string): Promise<WaveformData | undefined> {
    return (await req((await this.store('waveforms', 'readonly')).get(id))) ?? undefined;
  }
}
