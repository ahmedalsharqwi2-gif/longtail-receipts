import test from 'node:test';
import assert from 'node:assert/strict';
import { nearestCandle, formatGap, CANDLE_TOLERANCE_SECONDS } from '../src/agent.js';

const H = 3600;
// A candle is [startSeconds, open, high, low, close, volume].
const candle = (start, low = 1, high = 2) => [start, 1.5, high, low, 1.6, 100];

test('picks the candle whose hour contains the fetch time', () => {
  const t = 1_000_000 + 1800; // 30 minutes into the hour
  const pick = nearestCandle([candle(1_000_000 - 2 * H), candle(1_000_000), candle(1_000_000 + H)], t);
  assert.equal(pick.covering, true);
  assert.equal(pick.distance, 0);
  assert.equal(pick.candle[0], 1_000_000);
});

test('falls back to the nearest candle and reports the distance', () => {
  const start = 2_000_000;
  const t = start + H + 900; // 15 minutes after that candle closed
  const pick = nearestCandle([candle(start), candle(start - 5 * H)], t);
  assert.equal(pick.covering, false);
  assert.equal(pick.candle[0], start);
  assert.equal(pick.distance, 900);
  assert.ok(pick.distance <= CANDLE_TOLERANCE_SECONDS);
});

test('reports a distance beyond the tolerance when the nearest candle is far', () => {
  const start = 3_000_000;
  const t = start + 10 * H;
  const pick = nearestCandle([candle(start)], t);
  assert.equal(pick.covering, false);
  assert.ok(pick.distance > CANDLE_TOLERANCE_SECONDS);
});

test('returns null for an empty or malformed candle list', () => {
  assert.equal(nearestCandle([], 123), null);
  assert.equal(nearestCandle(null, 123), null);
  assert.equal(nearestCandle([['x']], 123), null);
});

test('formatGap reads in the units a person would use', () => {
  assert.equal(formatGap(45), '45 seconds');
  assert.equal(formatGap(900), '15 minutes');
  assert.equal(formatGap(1.5 * H), '1.5 hours');
});
