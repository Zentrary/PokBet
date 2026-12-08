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

test("lead-in repeats existing art until handed off and unregisters on abort", async (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const callbacks = new Set<() => void>();
  const app = {
    ticker: {
      add: (fn: () => void) => callbacks.add(fn),
      remove: (fn: () => void) => callbacks.delete(fn),
      start: () => {},
    },
  } as unknown as Application;
  const { loopSlot } =
    await import("../../src/components/games/slot-animation");
  const signal = new AbortController(),
    frames: number[] = [];
  const stop = loopSlot(app, (elapsed) => frames.push(elapsed), signal.signal);
  now = 25;
  [...callbacks].forEach((fn) => fn());
  now = 75;
  [...callbacks].forEach((fn) => fn());
  assert.deepEqual(frames, [25, 75]);
  stop();
  assert.equal(callbacks.size, 0);
  loopSlot(app, () => {}, signal.signal);
  signal.abort();
  assert.equal(callbacks.size, 0);
  loopSlot(app, () => assert.fail("aborted loop"), signal.signal);
  assert.equal(callbacks.size, 0);
});

test("paint gate yields two animation frames and can be cancelled while hidden", async (t) => {
  const { afterSlotPaint } =
    await import("../../src/components/games/slot-paint");
  const pending = new Map<number, FrameRequestCallback>();
  let id = 0;
  const oldRAF = Object.getOwnPropertyDescriptor(
      globalThis,
      "requestAnimationFrame",
    ),
    oldCancel = Object.getOwnPropertyDescriptor(
      globalThis,
      "cancelAnimationFrame",
    );
  Object.defineProperty(globalThis, "requestAnimationFrame", {
    configurable: true,
    value: (cb: FrameRequestCallback) => {
      pending.set(++id, cb);
      return id;
    },
  });
  Object.defineProperty(globalThis, "cancelAnimationFrame", {
    configurable: true,
    value: (key: number) => pending.delete(key),
  });
  t.after(() => {
    if (oldRAF)
      Object.defineProperty(globalThis, "requestAnimationFrame", oldRAF);
    else Reflect.deleteProperty(globalThis, "requestAnimationFrame");
    if (oldCancel)
      Object.defineProperty(globalThis, "cancelAnimationFrame", oldCancel);
    else Reflect.deleteProperty(globalThis, "cancelAnimationFrame");
  });
  let done = false;
  const controller = new AbortController();
  const gate = afterSlotPaint(controller.signal).then(() => {
    done = true;
  });
  const first = pending.get(1)!;
  pending.delete(1);
  first(16);
  await Promise.resolve();
  assert.equal(done, false);
  const second = pending.get(2)!;
  pending.delete(2);
  second(32);
  await gate;
  assert.equal(done, true);
  assert.equal(pending.size, 0);
  const aborted = afterSlotPaint(controller.signal);
  controller.abort();
  await aborted;
  assert.equal(pending.size, 0);
  await afterSlotPaint(controller.signal);
  assert.equal(pending.size, 0);
});
