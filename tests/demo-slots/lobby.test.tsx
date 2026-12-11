// @vitest-environment jsdom
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  DEMO_SLOTS,
  demoSlotCounts,
  getDemoSlot,
} from "@/lib/demo-slots";
import { DemoSlotsLobby } from "@/components/games/demo-slots/demo-slots-lobby";
import { DemoSlotPlayer } from "@/components/games/demo-slots/demo-slot-player";

// next/image and next/link need the Next runtime; these tests only need lightweight DOM stand-ins.
vi.mock("next/image", () => ({
  default: () => <span aria-hidden="true" />,
}));
vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: Record<string, unknown>) => (
    <a href={String(href)} {...(rest as object)}>
      {children as React.ReactNode}
    </a>
  ),
}));

const EMBEDDED_DEMO = DEMO_SLOTS.find((slot) => slot.provider !== "PG Soft")!;
const PG_SOFT_DEMO = DEMO_SLOTS.find((slot) => slot.provider === "PG Soft")!;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("demo slot catalogue", () => {
  it("holds all 100 exported launch urls with unique ids", () => {
    expect(DEMO_SLOTS).toHaveLength(100);
    const ids = new Set(DEMO_SLOTS.map((slot) => slot.id));
    expect(ids.size).toBe(100);
    for (const slot of DEMO_SLOTS) {
      expect(slot.name.length).toBeGreaterThan(0);
      expect(slot.url.startsWith("https://")).toBe(true);
    }
  });

  it("counts the four partner providers as exported", () => {
    expect(demoSlotCounts()).toEqual({
      "PG Soft": 40,
      "Pragmatic Play": 25,
      JILI: 20,
      BGaming: 15,
    });
  });

  it("ships one cover per game, named exactly after the game id", () => {
    for (const slot of DEMO_SLOTS) {
      expect(slot.image).toBe(`/games/demo-slots/${slot.id}.webp`);
      expect(existsSync(join(process.cwd(), "public", slot.image))).toBe(true);
    }
  });

  it("resolves route params through getDemoSlot", () => {
    const first = DEMO_SLOTS[0];
    expect(getDemoSlot(first.id)).toEqual(first);
    expect(getDemoSlot("not-a-game")).toBeUndefined();
  });
});

describe("demo slot lobby", () => {
  it("lists every game as an in-site player link", () => {
    render(<DemoSlotsLobby />);
    const links = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"))
      .filter((href) => href?.startsWith("/games/demo-slots/"));
    expect(links).toHaveLength(100);
    expect(links).toContain(`/games/demo-slots/${DEMO_SLOTS[0].id}`);
    // The lobby never points straight at a provider domain.
    for (const href of links) expect(href).not.toMatch(/^https?:/);
  });

  it("filters by provider chip", () => {
    render(<DemoSlotsLobby />);
    fireEvent.click(screen.getByRole("button", { name: /JILI/ }));
    const links = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href")?.startsWith("/games/demo-slots/"));
    expect(links).toHaveLength(20);
  });

  it("filters by name search", () => {
    render(<DemoSlotsLobby />);
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "fortune" },
    });
    const cards = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href")?.startsWith("/games/demo-slots/"));
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.length).toBeLessThan(100);
    for (const card of cards) {
      expect(card.textContent?.toLowerCase()).toContain("fortune");
    }
  });
});

describe("demo slot player", () => {
  it("launches PG Soft from a direct-link screen by default, with an iframe opt-in", () => {
    const { container } = render(<DemoSlotPlayer game={PG_SOFT_DEMO} />);
    expect(container.querySelector("iframe")).toBeNull();

    const launchLink = container.querySelector(`a[href="${PG_SOFT_DEMO.url}"]`);
    expect(launchLink?.getAttribute("target")).toBe("_blank");
    expect(launchLink?.getAttribute("rel")).toContain("noopener");
    expect(launchLink?.getAttribute("referrerpolicy")).toBe("strict-origin");
    expect(screen.getByRole("button", { name: /ลองเปิดในหน้านี้/ })).toBeTruthy();
    expect(screen.getByText(/ไม่ใช้พอยต์ในกระเป๋าเว็บ/)).toBeTruthy();
  });

  it("lets a player explicitly try the PG Soft iframe when the host supports it", () => {
    const { container } = render(<DemoSlotPlayer game={PG_SOFT_DEMO} />);
    fireEvent.click(screen.getByRole("button", { name: /ลองเปิดในหน้านี้/ }));

    expect(container.querySelector("iframe")?.getAttribute("src")).toBe(PG_SOFT_DEMO.url);
    expect(screen.getByRole("link", { name: /เปิด .* โดยตรงกับผู้ให้บริการ/ })).toBeTruthy();
  });

  it("embeds other provider demo URLs and keeps a safe direct-launch fallback available", () => {
    const game = EMBEDDED_DEMO;
    const { container } = render(<DemoSlotPlayer game={game} />);
    const frame = container.querySelector("iframe");
    expect(frame).toBeTruthy();
    expect(frame?.getAttribute("src")).toBe(game.url);
    expect(frame?.getAttribute("allow")).toContain("fullscreen");
    expect(frame?.hasAttribute("allowfullscreen")).toBe(true);
    expect(frame?.getAttribute("referrerpolicy")).toBe("strict-origin");

    const directLink = container.querySelector(`a[href="${game.url}"]`);
    expect(directLink?.getAttribute("target")).toBe("_blank");
    expect(directLink?.getAttribute("rel")).toContain("noopener");
    expect(directLink?.getAttribute("referrerpolicy")).toBe("strict-origin");
    expect(screen.getByRole("button", { name: /ลองโหลดเกมอีกครั้ง/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /คลังเดโม/ }).getAttribute("href")).toBe(
      "/games/demo-slots",
    );
  });

  it("remounts the provider frame when retry is pressed", () => {
    const { container } = render(<DemoSlotPlayer game={EMBEDDED_DEMO} />);
    const firstFrame = container.querySelector("iframe");

    fireEvent.click(screen.getByRole("button", { name: /ลองโหลดเกมอีกครั้ง/ }));

    expect(container.querySelector("iframe")).not.toBe(firstFrame);
  });

  it("does not mistake the iframe load event for proof that gameplay started", () => {
    const game = EMBEDDED_DEMO;
    const { container } = render(<DemoSlotPlayer game={game} />);
    const frame = container.querySelector("iframe");
    expect(frame).toBeTruthy();

    fireEvent.load(frame!);

    expect(screen.getByRole("status").textContent).toMatch(/ตรวจสอบการเริ่มเล่น.*ไม่ได้/);
    expect(container.querySelector(".dsl-frame-actions")?.className).toContain("is-warning");
    expect(container.querySelector(".dsl-status-dot")?.className).toBe("dsl-status-dot");
    expect(container.querySelector(`a[href="${game.url}"]`)).toBeTruthy();
    expect(container.querySelector(".dsl-loading")).toBeNull();
  });

  it("shows an actionable warning when the provider frame does not respond", () => {
    vi.useFakeTimers();
    const game = EMBEDDED_DEMO;
    const { container } = render(<DemoSlotPlayer game={game} />);

    act(() => vi.advanceTimersByTime(12000));

    expect(screen.getByRole("status").textContent).toMatch(/ยังไม่ได้รับการตอบกลับ/);
    expect(screen.getByText(/ยังไม่ยืนยันว่าเกมแสดงผลได้/)).toBeTruthy();
    expect(container.querySelector(`a[href="${game.url}"]`)).toBeTruthy();
  });
});
