/** Single-consumer priority queue for analysis jobs. The WaveformClient keeps
 *  jobs here and feeds them to the worker one at a time, so reordering and
 *  cancellation are cheap (the worker only ever holds the active job). */

export interface QueueJob<T> {
  id: number;
  /** Lower numbers run first. */
  priority: number;
  payload: T;
  enqueuedAt: number;
}

export class PriorityQueue<T> {
  private jobs: QueueJob<T>[] = [];
  private active: QueueJob<T> | null = null;

  enqueue(id: number, payload: T, priority = 10): void {
    if (this.active?.id === id || this.jobs.some((j) => j.id === id)) return; // dedupe
    this.jobs.push({ id, payload, priority, enqueuedAt: Date.now() });
    this.jobs.sort((a, b) => a.priority - b.priority || a.enqueuedAt - b.enqueuedAt);
  }

  /** Take the highest-priority pending job. */
  next(): QueueJob<T> | null {
    this.active = this.jobs.shift() ?? null;
    return this.active;
  }

  /** Mark the active job finished. */
  complete(id: number): void {
    if (this.active?.id === id) this.active = null;
  }

  /** Remove a pending job. Returns false when the job is active or unknown. */
  cancel(id: number): boolean {
    const before = this.jobs.length;
    this.jobs = this.jobs.filter((j) => j.id !== id);
    return this.jobs.length !== before;
  }

  /** Bump a pending job to the front (e.g. the track the deck is playing). */
  promote(id: number): boolean {
    const job = this.jobs.find((j) => j.id === id);
    if (!job) return false;
    job.priority = Math.min(...this.jobs.map((j) => j.priority), 0) - 1;
    this.jobs.sort((a, b) => a.priority - b.priority || a.enqueuedAt - b.enqueuedAt);
    return true;
  }

  get pending(): number { return this.jobs.length; }
  get activeId(): number | null { return this.active?.id ?? null; }
}
