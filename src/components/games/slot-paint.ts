/** Let the first moving frame reach the screen before synchronous demo generation/storage. */
export function afterSlotPaint(signal: AbortSignal) {
  if (signal.aborted) return Promise.resolve();
  return new Promise<void>((resolve) => {
    let first = 0,
      second = 0;
    const done = () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
      signal.removeEventListener("abort", done);
      resolve();
    };
    signal.addEventListener("abort", done, { once: true });
    first = requestAnimationFrame(() => {
      second = requestAnimationFrame(done);
    });
  });
}
