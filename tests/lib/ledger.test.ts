import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildDoubleEntry,
  ledgerMicros,
  validateLedger,
  postLedger,
  adjustWalletAtomic,
  adjustWalletWithRetry,
  HOUSE_POINTS_ACCOUNT_ID,
  type LedgerEntry,
} from "../../src/lib/ledger";
const USER = "00000000-0000-4000-8000-000000000001";
const TX = "00000000-0000-4000-8000-000000000002";
const entries = () =>
  buildDoubleEntry({ betId: TX, userId: USER, betAmount: 1.25, winAmount: 0 });
const mockClient = (rpc: ReturnType<typeof vi.fn>) =>
  ({ rpc }) as unknown as SupabaseClient;

describe("balanced POINTS double entry", () => {
  it("builds two stake legs and four stake/win legs with exact micros", () => {
    expect(entries()).toHaveLength(2);
    expect(entries()[0]).toMatchObject({
      accountId: USER,
      direction: "debit",
      amount: 1.25,
      currency: "POINTS",
    });
    expect(entries()[1]).toMatchObject({
      accountId: HOUSE_POINTS_ACCOUNT_ID,
      direction: "credit",
    });
    const winning = buildDoubleEntry({
      betId: TX,
      userId: USER,
      betAmount: 0.1,
      winAmount: 0.3,
    });
    expect(winning).toHaveLength(4);
    expect(() => validateLedger(winning)).not.toThrow();
    expect(ledgerMicros(0.000001)).toBe(BigInt(1));
    expect(ledgerMicros(1.25)).toBe(BigInt(1250000));
  });
  it.each([0, -1, NaN, Infinity, 1.0000001, 1e12])(
    "rejects invalid precision/range %s",
    (amount) => {
      expect(() => ledgerMicros(amount)).toThrow("INVALID_LEDGER_AMOUNT");
    },
  );
  it("rejects invalid transactions before I/O", () => {
    for (const changes of [
      { userId: HOUSE_POINTS_ACCOUNT_ID },
      { userId: "invalid" },
      { betId: "bad" },
      { winAmount: -1 },
      { winAmount: NaN },
    ]) {
      expect(() =>
        buildDoubleEntry({
          betId: TX,
          userId: USER,
          betAmount: 1,
          winAmount: 0,
          ...changes,
        }),
      ).toThrow();
    }
    expect(() => validateLedger([])).toThrow("INVALID_LEDGER");
    expect(() =>
      validateLedger([...entries(), ...entries(), ...entries()]),
    ).toThrow("INVALID_LEDGER");
    expect(() =>
      validateLedger(entries().map((e, i) => (i ? { ...e, amount: 2 } : e))),
    ).toThrow("UNBALANCED_LEDGER");
    expect(() => validateLedger([entries()[0], entries()[0]])).toThrow(
      "DUPLICATE_LEDGER_LEG",
    );
    for (const patch of [
      { txId: USER },
      { accountId: "bad" },
      { direction: "oops" },
      { currency: "THB" },
      { refType: "unknown" },
      { refId: "" },
      { refId: "x".repeat(257) },
    ]) {
      expect(() =>
        validateLedger([
          { ...entries()[0], ...patch },
          entries()[1],
        ] as LedgerEntry[]),
      ).toThrow("INVALID_LEDGER");
    }
  });
  it("posts one RPC and distinguishes DB errors from invalid payloads", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: { ok: true }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "SQL_FAILURE" } })
      .mockResolvedValueOnce({ data: [], error: null });
    const db = mockClient(rpc);
    expect(await postLedger(db, entries())).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("tcg_post_ledger", {
      p_entries: entries(),
    });
    expect(await postLedger(db, entries())).toEqual({
      ok: false,
      error: "SQL_FAILURE",
    });
    expect(await postLedger(db, entries())).toEqual({
      ok: false,
      error: "INVALID_LEDGER_RESPONSE",
    });
    await expect(postLedger(db, [])).rejects.toThrow("INVALID_LEDGER");
    expect(rpc).toHaveBeenCalledTimes(3);
  });
});

describe("optimistic wallet concurrency", () => {
  it("validates owner/delta/version and server response", async () => {
    const rpc = vi.fn();
    const params = {
      supabase: mockClient(rpc),
      userId: USER,
      delta: -10,
      expectedVersion: 0,
    };
    for (const patch of [
      { userId: "bad" },
      { delta: 0.5 },
      { expectedVersion: -1 },
      { expectedVersion: NaN },
    ])
      await expect(adjustWalletAtomic({ ...params, ...patch })).rejects.toThrow(
        "INVALID_WALLET_ADJUSTMENT",
      );
    expect(rpc).not.toHaveBeenCalled();
    for (const result of [
      null,
      [],
      { ok: true, newVersion: -1 },
      { ok: true, newVersion: "1" },
      { ok: false, reason: "other" },
    ]) {
      rpc.mockResolvedValueOnce({ data: result, error: null });
      await expect(adjustWalletAtomic(params)).rejects.toThrow(
        "INVALID_WALLET_RESPONSE",
      );
    }
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "TRANSPORT_UNKNOWN" },
    });
    await expect(adjustWalletAtomic(params)).rejects.toThrow(
      "TRANSPORT_UNKNOWN",
    );
  });
  it("uses precisely 50/100/200ms, rereads versions and stops after three retries", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValue({
        data: { ok: false, reason: "version_mismatch" },
        error: null,
      });
    const wait = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined);
    const readVersion = vi
      .fn()
      .mockResolvedValueOnce(5)
      .mockResolvedValueOnce(6)
      .mockResolvedValueOnce(7)
      .mockResolvedValueOnce(8);
    const result = await adjustWalletWithRetry({
      supabase: mockClient(rpc),
      userId: USER,
      delta: -1,
      readVersion,
      wait,
    });
    expect(result).toEqual({ ok: false, reason: "version_mismatch" });
    expect(wait.mock.calls.map((call) => call[0])).toEqual([50, 100, 200]);
    expect(rpc.mock.calls.map((call) => call[1].p_expected_version)).toEqual([
      5, 6, 7, 8,
    ]);
  });
  it("stops on first success and never retries an ambiguous outcome", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: { ok: false, reason: "version_mismatch" },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { ok: true, newVersion: 3 },
        error: null,
      });
    const wait = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined);
    const params = {
      supabase: mockClient(rpc),
      userId: USER,
      delta: 1,
      readVersion: async () => 2,
      wait,
    };
    expect(await adjustWalletWithRetry(params)).toEqual({
      ok: true,
      newVersion: 3,
    });
    expect(wait).toHaveBeenCalledTimes(1);
    expect(wait).toHaveBeenCalledWith(50);
    rpc
      .mockReset()
      .mockResolvedValue({ data: null, error: { message: "TIMEOUT" } });
    wait.mockClear();
    await expect(adjustWalletWithRetry(params)).rejects.toThrow("TIMEOUT");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(wait).not.toHaveBeenCalled();
  });
  it("uses the real scheduler for a confirmed conflict when no test clock is supplied", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: { ok: false, reason: "version_mismatch" },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { ok: true, newVersion: 2 },
        error: null,
      });
    expect(
      await adjustWalletWithRetry({
        supabase: mockClient(rpc),
        userId: USER,
        delta: 1,
        readVersion: async () => 1,
      }),
    ).toEqual({ ok: true, newVersion: 2 });
  });
});
