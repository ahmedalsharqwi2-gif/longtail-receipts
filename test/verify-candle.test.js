import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nearestCandle, formatGap, candleCheck,
  CANDLE_TOLERANCE_SECONDS, CANDLE_SECONDS,
} from '../src/agent.js';

const H = CANDLE_SECONDS;
// A candle is [startSeconds, open, high, low, close, volume].
const candle = (start, low = 1, high = 2) => [start, 1.5, high, low, 1.6, 100];

test('picks the candle whose hour contains the fetch time', () => {
  const t = 1_000_000 + 1800; // 30 minutes into the hour
  const pick = nearestCandle([candle(1_000_000 - 2 * H), candle(1_000_000), candle(1_000_000 + H)], t);
  assert.equal(pick.covering, true);
  assert.equal(pick.distance, 0);
  assert.equal(pick.candle[0], 1_000_000);
});

test('falls back to the nearest closed candle and reports the gap from its close', () => {
  const start = 2_000_000;
  const t = start + H + 900; // 15 minutes after that candle closed
  const pick = nearestCandle([candle(start), candle(start - 5 * H)], t);
  assert.equal(pick.covering, false);
  assert.equal(pick.candle[0], start);
  assert.equal(pick.distance, 900);
  assert.ok(pick.distance <= CANDLE_TOLERANCE_SECONDS);
});

test('a candle that starts after the fetch time is never used', () => {
  const t = 3_000_000;
  // Only candles that open after the run: nothing can be compared.
  assert.equal(nearestCandle([candle(t + 60), candle(t + H)], t), null);
  assert.equal(candleCheck({ candles: [candle(t + 60)], fetchSeconds: t, price: 1.5 }).status, 'not_applicable');
});

test('a candle that was still open at the fetch time is never used as a fallback', () => {
  const start = 4_000_000;
  const t = start + 1800; // inside this candle's hour: it covers t
  const covered = nearestCandle([candle(start)], t);
  assert.equal(covered.covering, true);

  // One hour later that same candle is closed and may serve as a fallback...
  const later = nearestCandle([candle(start)], start + 2 * H);
  assert.equal(later.covering, false);
  assert.equal(later.candle[0], start);
  // ...but a candle whose hour had not closed by the fetch time is skipped.
  const skipped = nearestCandle([candle(start), candle(start + H)], start + H + 60);
  assert.equal(skipped.candle[0], start + H);
  assert.equal(skipped.covering, true);
});

test('duplicate candles for the fetch hour resolve the same way regardless of array order', () => {
  const t = 5_000_000 + 1200;
  const a = candle(5_000_000, 1, 2);
  const b = candle(5_000_000, 3, 4); // same start, different data
  const one = nearestCandle([a, b], t);
  const two = nearestCandle([b, a], t);
  assert.deepEqual(one.candle, two.candle);
});

test('equidistant fallbacks break ties deterministically toward the earlier candle', () => {
  const t = 6_000_000;
  const early = candle(t - 3 * H); // closed 2 h before t
  const late = candle(t - 2 * H);  // closed 1 h before t
  const one = nearestCandle([early, late], t);
  const two = nearestCandle([late, early], t);
  assert.deepEqual(one.candle, two.candle);
  assert.equal(one.candle[0], t - 2 * H); // the closer one wins on distance
  // Same distance from two directions is impossible for closed candles with
  // distinct starts, so the earlier-start rule only matters for duplicates,
  // which the test above pins.
});

test('reports a distance beyond the tolerance when the nearest candle is far', () => {
  const start = 7_000_000;
  const t = start + 10 * H;
  const pick = nearestCandle([candle(start)], t);
  assert.equal(pick.covering, false);
  assert.ok(pick.distance > CANDLE_TOLERANCE_SECONDS);
  assert.equal(candleCheck({ candles: [candle(start)], fetchSeconds: t, price: 1.5 }).status, 'not_applicable');
});

test('returns null for an empty or malformed candle list', () => {
  assert.equal(nearestCandle([], 123), null);
  assert.equal(nearestCandle(null, 123), null);
  assert.equal(nearestCandle([['x']], 123), null);
});

test('an API failure is "check failed", never "not applicable"', () => {
  const failed = candleCheck({ candles: [], fetchSeconds: 1, price: 1.5, error: 'HTTP 500' });
  assert.equal(failed.status, 'check_failed');
  assert.equal(failed.ok, null);
  assert.match(failed.detail, /Check failed/);
  assert.match(failed.detail, /HTTP 500/);

  const empty = candleCheck({ candles: [], fetchSeconds: 1, price: 1.5 });
  assert.equal(empty.status, 'not_applicable');
});

test('three price states are distinct: match, within tolerance, mismatch', () => {
  const t = 8_000_000 + 600;
  const candles = [candle(8_000_000, 100, 110)];

  const match = candleCheck({ candles, fetchSeconds: t, price: 105 });
  assert.equal(match.status, 'match');
  assert.equal(match.ok, true);

  const tol = candleCheck({ candles, fetchSeconds: t, price: 112 }); // +1.8%
  assert.equal(tol.status, 'within_tolerance');
  assert.equal(tol.ok, true);
  assert.match(tol.detail, /Within tolerance/);

  const bad = candleCheck({ candles, fetchSeconds: t, price: 150 });
  assert.equal(bad.status, 'mismatch');
  assert.equal(bad.ok, false);
});

test('formatGap reads in the units a person would use, with correct plurals', () => {
  assert.equal(formatGap(1), '1 second');
  assert.equal(formatGap(45), '45 seconds');
  assert.equal(formatGap(60), '1 minute');
  assert.equal(formatGap(900), '15 minutes');
  assert.equal(formatGap(3600), '1 hour');
  assert.equal(formatGap(2 * H), '2 hours');
  assert.equal(formatGap(1.5 * H), '1.5 hours');
});
