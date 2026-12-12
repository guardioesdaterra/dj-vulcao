import { describe, expect, it } from 'vitest';
import { PriorityQueue } from '../src/queue';

describe('PriorityQueue', () => {
  it('runs lower priority numbers first, FIFO within a priority', () => {
    const q = new PriorityQueue<string>();
    q.enqueue(1, 'backlog-a', 10);
    q.enqueue(2, 'backlog-b', 10);
    q.enqueue(3, 'deck-load', 1);
    expect(q.next()!.payload).toBe('deck-load');
    q.complete(3);
    expect(q.next()!.payload).toBe('backlog-a');
    q.complete(1);
    expect(q.next()!.payload).toBe('backlog-b');
  });

  it('dedupes re-enqueued ids', () => {
    const q = new PriorityQueue<string>();
    q.enqueue(1, 'x');
    q.enqueue(1, 'x-again');
    expect(q.pending).toBe(1);
  });

  it('cancels only pending jobs', () => {
    const q = new PriorityQueue<string>();
    q.enqueue(1, 'a');
    q.enqueue(2, 'b');
    q.next(); // activates 1
    expect(q.cancel(1)).toBe(false);
    expect(q.cancel(2)).toBe(true);
    expect(q.pending).toBe(0);
  });

  it('promote moves a job to the front', () => {
    const q = new PriorityQueue<string>();
    q.enqueue(1, 'first', 5);
    q.enqueue(2, 'second', 5);
    expect(q.promote(2)).toBe(true);
    expect(q.next()!.payload).toBe('second');
  });
});
