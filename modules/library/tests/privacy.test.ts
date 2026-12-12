import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** Contract guard: the module must never reach the network. */
function* sources(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) yield* sources(p);
    else if (p.endsWith('.ts')) yield p;
  }
}

describe('privacy: no network egress in module source', () => {
  it('src/ contains no fetch/XHR/WebSocket/beacon/upload calls', () => {
    const banned = /\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|navigator\.sendBeacon)\b/;
    for (const file of sources(join(here, '..', 'src'))) {
      const text = readFileSync(file, 'utf8');
      expect(banned.test(text), `${file} must not reference network APIs`).toBe(false);
    }
  });
  it('package.json has no runtime dependencies', () => {
    const pkg = JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8'));
    expect(pkg.dependencies ?? {}).toEqual({});
  });
});
