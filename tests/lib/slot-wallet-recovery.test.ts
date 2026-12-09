// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({
  reads: [] as string[],
  configGate: null as Promise<void> | null,
  historyGate: null as Promise<{
    data: Array<{ detail: unknown }>;
    error?: unknown;
  }> | null,
  auth: {
    profile: {
      id: "00000000-0000-4000-8000-000000000001",
      status: "active",
      age: 25,
    },
    loading: false,
    setBalance: vi.fn(),
    refresh: vi.fn(async () => {}),
  },
}));
vi.mock("../../src/components/providers", () => ({
  useAuth: () => boundary.auth,
}));
vi.mock("../../src/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: {
          session: {
            user: { id: boundary.auth.profile.id },
            access_token: "mock-test-only",
          },
        },
      }),
    },
    from: (table: string) => {
      boundary.reads.push(table);
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: () => builder,
        single: async () => {
          if (boundary.configGate) await boundary.configGate;
          return {
            data: {
              revision: 1,
              enabled: true,
              max_stake: 180,
              payout_percent: 100,
              scatter_weight: 2.4,
            },
            error: null,
          };
        },
        limit: async () =>
          boundary.historyGate
            ? await boundary.historyGate
            : { data: [], error: null },
      };
      if (
        !["tcg_aztec_config", "tcg_solara_config", "tcg_game_rounds"].includes(
          table,
        )
      )
        throw new Error("UNEXPECTED_TABLE");
      return builder;
    },
  },
}));
import { useSlotWallet, type SlotConfig } from "../../src/lib/use-slot-wallet";
const parse = (value: unknown) => value as SlotConfig;
const round = {
  id: "mock-round",
  at: "2026-12-08T00:00:00Z",
  bet: 10,
  payout: 20,
  balance: 1010,
  outcome: { pay: 2 },
  config: { revision: 1 },
};

describe("slot wallet client recovery — never replace an unknown financial key", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    boundary.reads = [];
    boundary.configGate = null;
    boundary.historyGate = null;
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it.each(["aztec", "solara"] as const)(
    "%s keeps same UUID, bet and revision after 503 and recovers after reload",
    async (game) => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          Response.json({ error: "WALLET_UNAVAILABLE" }, { status: 503 }),
        )
        .mockResolvedValueOnce(Response.json(round));
      vi.stubGlobal("fetch", fetchMock);
      const first = renderHook(() => useSlotWallet(game, parse));
      await waitFor(() =>
        expect(
          first.result.current.restored && first.result.current.config !== null,
        ).toBe(true),
      );
      act(() => first.result.current.chooseMode(true));
      await act(async () => {
        await expect(first.result.current.play(10)).rejects.toThrow(
          "WALLET_UNAVAILABLE",
        );
      });
      const storageKey = `${game}_pending_${boundary.auth.profile.id}`;
      const saved = localStorage.getItem(storageKey);
      expect(saved).not.toBeNull();
      const pending = first.result.current.pending;
      expect(pending?.idem).toMatch(/^[a-f0-9-]{36}$/);
      first.unmount();
      const restored = renderHook(() => useSlotWallet(game, parse));
      await waitFor(() =>
        expect(restored.result.current.pending).toEqual(pending),
      );
      await act(async () => {
        // A different wager selection may NOT change the unresolved original bet.
        await expect(restored.result.current.play(20)).resolves.toEqual(round);
      });
      const calls = fetchMock.mock.calls;
      expect(calls).toHaveLength(2);
      expect(calls[0][0]).toBe(`/api/games/${game}`);
      expect(calls[1][1]?.body).toBe(calls[0][1]?.body);
      expect(new Headers(calls[0][1]?.headers).get("Idempotency-Key")).toBe(
        pending?.idem,
      );
      expect(new Headers(calls[1][1]?.headers).get("Idempotency-Key")).toBe(
        pending?.idem,
      );
      expect(localStorage.getItem(storageKey)).toBeNull();
      expect(restored.result.current.pending).toBeNull();
      expect(boundary.auth.setBalance).toHaveBeenCalledTimes(1);
      expect(boundary.auth.setBalance).toHaveBeenCalledWith(1010);
    },
  );

  it("keeps a pending key on network loss and reuses it on the next request", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(Response.json(round));
    vi.stubGlobal("fetch", fetchMock);
    const hook = renderHook(() => useSlotWallet("aztec", parse));
    await waitFor(() =>
      expect(
        hook.result.current.restored && hook.result.current.config !== null,
      ).toBe(true),
    );
    act(() => hook.result.current.chooseMode(true));
    await act(async () => {
      await expect(hook.result.current.play(10)).rejects.toThrow(
        "RESULT_UNKNOWN_RETRY",
      );
    });
    const pending = hook.result.current.pending;
    expect(pending).not.toBeNull();
    await act(async () => {
      await hook.result.current.play(10);
    });
    expect(fetchMock.mock.calls[1][1]?.body).toBe(
      fetchMock.mock.calls[0][1]?.body,
    );
    expect(hook.result.current.pending).toBeNull();
  });
  it("does not reload config/history when the same profile is refreshed, and reconciles only on request", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(round)));
    const hook = renderHook(() => useSlotWallet("aztec", parse));
    await waitFor(() => expect(hook.result.current.config).not.toBeNull());
    // The site-wide real-play gate adds one `tcg_settings` read on mount; this test is about the
    // slot's own config/history reads not repeating, so count only those tables.
    const slotReads = () => boundary.reads.filter((t) => t !== "tcg_settings");
    await waitFor(() => expect(slotReads()).toHaveLength(2));
    boundary.auth.profile = { ...boundary.auth.profile };
    hook.rerender();
    await act(async () => {});
    expect(slotReads()).toHaveLength(2);
    act(() => hook.result.current.chooseMode(true));
    await act(async () => {
      await hook.result.current.play(10);
    });
    expect(boundary.auth.refresh).not.toHaveBeenCalled();
    expect(slotReads()).toHaveLength(2);
    await act(async () => {
      await hook.result.current.reconcile();
    });
    expect(boundary.auth.refresh).toHaveBeenCalledTimes(1);
    expect(slotReads()).toHaveLength(2);
  });

  it("returns API failure while background config reload is still blocked, preserving the unknown key", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ error: "WALLET_UNAVAILABLE" }, { status: 503 }),
        ),
    );
    const hook = renderHook(() => useSlotWallet("solara", parse));
    await waitFor(() => expect(hook.result.current.config).not.toBeNull());
    act(() => hook.result.current.chooseMode(true));
    let release!: () => void;
    boundary.configGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let settled = false;
    let request!: Promise<unknown>;
    act(() => {
      request = hook.result.current.play(10).catch((error) => {
        settled = true;
        return error.message;
      });
    });
    await waitFor(() => expect(settled).toBe(true));
    expect(await request).toBe("WALLET_UNAVAILABLE");
    expect(hook.result.current.pending).not.toBeNull();
    expect(
      localStorage.getItem(`solara_pending_${boundary.auth.profile.id}`),
    ).not.toBeNull();
    await act(async () => {
      release();
    });
  });

  it("does not let an older history response erase a newly settled round", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(round)));
    const hook = renderHook(() => useSlotWallet("aztec", parse));
    await waitFor(() => expect(hook.result.current.config).not.toBeNull());
    act(() => hook.result.current.chooseMode(true));
    let release!: (value: { data: Array<{ detail: unknown }> }) => void;
    boundary.historyGate = new Promise((resolve) => {
      release = resolve;
    });
    let reloading!: Promise<void>;
    act(() => {
      reloading = hook.result.current.reload();
    });
    await waitFor(() =>
      expect(
        boundary.reads.filter((v) => v === "tcg_game_rounds"),
      ).toHaveLength(2),
    );
    await act(async () => {
      await hook.result.current.play(10);
    });
    await act(async () => {
      release({ data: [] });
      await reloading;
    });
    expect(hook.result.current.history).toEqual([round]);
  });
});
