// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Board } from "@/components/games/snakes-board";

afterEach(cleanup);

const factor = (tile: number) => 1 + tile / 10;

describe("snakes board", () => {
  it("prints a numbered square for the start and every tile", () => {
    const { container } = render(
      <Board snakeTiles={null} revealed={false} position={0} tileFactor={factor} />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("START");
    for (let tile = 1; tile <= 11; tile += 1) {
      expect(text).toContain(String(tile));
    }
  });

  it("prints each square's multiplier, so the ladder is readable before a roll", () => {
    const { container } = render(
      <Board snakeTiles={null} revealed={false} position={0} tileFactor={factor} />,
    );
    expect(container.textContent ?? "").toContain("×1.10");
    expect(container.textContent ?? "").toContain("×2.10");
  });

  it("puts the token on the square the walk position points at, including after a wrap", () => {
    const { container, rerender } = render(
      <Board snakeTiles={null} revealed={false} position={4} tileFactor={factor} />,
    );
    const token = () => container.querySelector<HTMLElement>("[data-snakes-token]");
    const first = token()?.style.left;
    expect(first).toBeTruthy();

    // 12 tiles means tile 4 and tile 15 (4 + 11) sit on the same square
    rerender(<Board snakeTiles={null} revealed={false} position={15} tileFactor={factor} />);
    expect(token()?.style.left).toBe(first);
  });

  it("keeps the hidden snake layout off the board until the round is revealed", () => {
    const hidden = render(
      <Board snakeTiles={[2]} revealed={false} position={0} tileFactor={factor} />,
    );
    expect(hidden.container.querySelectorAll("path[stroke-linecap='round']").length).toBe(0);
    cleanup();

    const shown = render(<Board snakeTiles={[2]} revealed position={0} tileFactor={factor} />);
    expect(shown.container.querySelectorAll("path").length).toBeGreaterThan(0);
  });
});
