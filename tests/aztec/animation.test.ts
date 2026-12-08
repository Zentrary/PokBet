import { test } from "node:test";
import assert from "node:assert/strict";
import type { Application } from "pixi.js";
import {
  animateSlot,
  slotResolution,
} from "../../src/components/games/slot-animation";

test("slot canvas follows display pixels and keeps bounded DPR", () => {
  assert.equal(slotResolution(360, 720, 3), 1);
  assert.equal(slotResolution(300, 600, 2), 1);
  assert.equal(slotResolution(720, 720, 4), 1.5);
  assert.equal(slotResolution(144, 720, 1), 0.5);
});
test("one Pixi clock updates before render, cleans up on completion/abort/error", async (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const callbacks = new Set<() => void>();
  let running = false,
    priority = 0;
  const app = {
    ticker: {
      add: (fn: () => void, _context: unknown, p: number) => {
        callbacks.add(fn);
        priority = p;
      },
      remove: (fn: () => void) => callbacks.delete(fn),
      start: () => {
        running = true;
      },
      stop: () => {
        running = false;
      },
    },
  } as unknown as Application;
  const controller = new AbortController(),
    frames: number[] = [];
  const complete = animateSlot(
    app,
    100,
    (p) => frames.push(p),
    controller.signal,
    false,
  );
  assert.equal(callbacks.size, 1);
  assert.ok(priority > 0);
  assert.equal(running, true);
  now = 50;
  [...callbacks].forEach((fn) => fn());
  now = 100;
  [...callbacks].forEach((fn) => fn());
  await complete;
  assert.deepEqual(frames, [0.5, 1]);
  assert.equal(callbacks.size, 0);
  assert.equal(running, false);
  const abort = new AbortController();
  const pending = animateSlot(
    app,
    100,
    () => assert.fail("aborted callback"),
    abort.signal,
    false,
  );
  abort.abort();
  await pending;
  assert.equal(callbacks.size, 0);
  assert.equal(running, false);
  await animateSlot(
    app,
    100,
    () => assert.fail("already aborted"),
    abort.signal,
    false,
  );
  const error = animateSlot(
    app,
    100,
    () => {
      throw new Error("render failed");
    },
    controller.signal,
    false,
  );
  [...callbacks].forEach((fn) => fn());
  await assert.rejects(error, /render failed/);
  assert.equal(callbacks.size, 0);
  assert.equal(running, false);
  const idle = animateSlot(app, 1, () => {}, controller.signal, true);
  now = 101;
  [...callbacks].forEach((fn) => fn());
  await idle;
  assert.equal(callbacks.size, 0);
  assert.equal(running, true);
});
