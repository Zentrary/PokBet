// @vitest-environment jsdom
import { afterEach, describe, expect, it, beforeEach, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { SlotUI } from "@/features/naga-fortune/components/SlotUI";
import { useGame } from "@/features/naga-fortune/lib/fsm";

vi.mock("@/features/naga-fortune/lib/audio-manager", () => ({
  audio: {
    unlock: () => {},
    play: () => {},
    switchMusic: () => {},
    duck: () => {},
    setMuted: () => {},
    scheduleReelStop: () => {},
    suspend: () => {},
  },
}));

afterEach(cleanup);

describe("naga fortune · cabinet shell", () => {
  beforeEach(() => {
    useGame.setState({ balance: 5_000, bet: 10, modal: null, toast: null, isFreeRun: false, autoSpins: 0 });
  });

  it("renders the deck and fires spin / buy handlers", () => {
    const onSpin = vi.fn();
    const onBuy = vi.fn();
    render(
      <SlotUI onSpin={onSpin} onBuy={onBuy} busy={false} booted>
        <div data-testid="canvas" />
      </SlotUI>,
    );
    expect(screen.getByTestId("canvas")).toBeTruthy();
    expect(screen.getByText("นาคาธารทรัพย์")).toBeTruthy();

    fireEvent.click(screen.getByText("หมุน"));
    expect(onSpin).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getAllByText(/ซื้อฟีเจอร์/)[0]);
    expect(useGame.getState().modal).toBe("buy");
    fireEvent.click(screen.getByText(/ยืนยันซื้อ/));
    expect(onBuy).toHaveBeenCalledTimes(1);
  });

  it("opens the paytable with every paying symbol and closes on Escape", () => {
    render(
      <SlotUI onSpin={() => {}} onBuy={() => {}} busy={false} booted>
        <div />
      </SlotUI>,
    );
    fireEvent.click(screen.getByLabelText("paytable"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    for (const label of ["พญานาคทอง", "เสือศักดิ์สิทธิ์", "แก้วมณี"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText(/Naga Wild/)).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useGame.getState().modal).toBeNull();
  });

  it("disables spin when the balance cannot cover the stake", () => {
    useGame.setState({ balance: 1, bet: 100 });
    render(
      <SlotUI onSpin={() => {}} onBuy={() => {}} busy={false} booted>
        <div />
      </SlotUI>,
    );
    const spin = screen.getByText("หมุน").closest("button");
    expect(spin?.disabled).toBe(true);
  });
});
