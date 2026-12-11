// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MobilePlayBar } from "@/components/arcade-ui";

afterEach(cleanup);

describe("MobilePlayBar", () => {
  it("mirrors the last result without adding a second live announcement", () => {
    const { container } = render(React.createElement(MobilePlayBar, {
      label: "Stake",
      value: "25 pts",
      actionLabel: "Play",
      onAction: vi.fn(),
      result: { won: false, text: "No win", sub: "Lost 25 pts" },
    }));

    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
    expect(screen.getByText("No win")).toBeTruthy();
    expect(screen.getByText("Lost 25 pts")).toBeTruthy();
    expect(container.querySelector("[data-result-summary]")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("does not reserve a result summary before a round settles", () => {
    const { container } = render(React.createElement(MobilePlayBar, {
      label: "Stake",
      value: "25 pts",
      actionLabel: "Play",
      onAction: vi.fn(),
    }));

    expect(container.querySelector("[data-result-summary]")).toBeNull();
  });
});
