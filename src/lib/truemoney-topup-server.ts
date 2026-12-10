import type { SupabaseClient } from "@supabase/supabase-js";
import {
  IdempotencyCompletionUnknown,
  IdempotencyConflict,
  IdempotencyInFlight,
  requireIdempotencyKey,
  withIdempotency,
} from "./idempotency";
import { fingerprintVoucher, redeemAngpao } from "./truemoney-server";

/**
 * HTTP-shaped result of one top-up request. The route serializes `body` with
 * `status` verbatim; `retryable` never reaches the wire.
 */
export type TopupOutcome = {
  status: number;
  body: Record<string, unknown>;
  /**
   * True when the voucher claim state machine allows another attempt later
   * (rate limits, an in-flight claim owned by someone else, a definitive
   * provider refusal that its SQL retry window accepts). Transient outcomes
   * are never durable: the SAME Idempotency-Key must be allowed to run again.
   */
  retryable?: boolean;
};

/** Handler-only signal: the coordinator marks the attempt failed so the same key may retry. */
export class TopupTransientError extends Error {
  readonly outcome: TopupOutcome;
  constructor(outcome: TopupOutcome) {
    super(String(outcome.body.code ?? "TOPUP_TRANSIENT"));
    this.name = "TopupTransientError";
    this.outcome = outcome;
  }
}

type BeginClaim = {
  ok?: boolean;
  already_completed?: boolean;
  claim_id?: string;
  amount_thb?: number | string;
  points?: number;
  topup_id?: string;
  code?: string;
  provider_code?: string;
};

type CreditClaim = {
  ok?: boolean;
  already_completed?: boolean;
  claim_id?: string;
  amount_thb?: number | string;
  points?: number;
  balance?: number;
  topup_id?: string;
};

export type TrueMoneyTopupParams = {
  admin: SupabaseClient;
  userId: string;
  voucher: string;
  baseUrl: string;
  apiKey: string;
  phone: string;
  fingerprintSecret: string;
};

/**
 * Exactly the provider codes for which `tcg_angpao_begin_claim` re-opens a
 * `failed` claim. Anything else is a terminal verdict for that voucher.
 */
const CLAIM_RETRYABLE_PROVIDER_CODES = new Set([
  "RATE_LIMITED",
  "EXTERNAL_SERVER_ERROR",
  "CLAIM_FAILED",
]);

function result(status: number, body: Record<string, unknown>, retryable = false): TopupOutcome {
  return retryable ? { status, body, retryable: true } : { status, body };
}

function beginOutcome(begin: BeginClaim): TopupOutcome {
  switch (begin.code) {
    case "TOPUP_RATE_LIMIT":
      return result(
        429,
        { ok: false, code: begin.code, message: "ทำรายการบ่อยเกินไป กรุณาลองใหม่ภายหลัง" },
        true,
      );
    case "CLAIM_IN_PROGRESS":
      return result(
        409,
        { ok: false, code: begin.code, message: "ซองนี้กำลังถูกตรวจสอบ กรุณารอสักครู่" },
        true,
      );
    case "CLAIM_OUTCOME_UNKNOWN":
      return result(202, {
        ok: false,
        code: begin.code,
        message: "รายการก่อนหน้ายังยืนยันผลไม่ได้ กรุณาตรวจสอบสถานะหรือติดต่อแอดมิน",
      });
    case "VOUCHER_UNAVAILABLE":
      return result(409, {
        ok: false,
        code: begin.code,
        message: "ซองนี้ถูกใช้ไปแล้วหรือไม่สามารถใช้งานได้",
      });
    case "VOUCHER_NOT_ACCEPTED":
      return result(
        400,
        {
          ok: false,
          code: begin.provider_code || begin.code,
          message: "ซองนี้ไม่ผ่านการตรวจสอบ กรุณาตรวจสอบลิงก์หรือติดต่อแอดมิน",
        },
        CLAIM_RETRYABLE_PROVIDER_CODES.has(begin.provider_code ?? ""),
      );
    default:
      return result(
        400,
        {
          ok: false,
          code: begin.code || "CLAIM_FAILED",
          message: "ไม่สามารถเริ่มรายการเติมเงินได้",
        },
        true,
      );
  }
}

function providerFailureStatus(code: string): number {
  if (code === "RATE_LIMITED") return 429;
  if (code === "EXTERNAL_SERVER_ERROR") return 502;
  return 400;
}

/**
 * The voucher-claim state machine: begin claim -> redeem once -> credit or
 * mark unknown. This is the ONLY place that talks to the Angpao provider and
 * the `tcg_angpao_*` RPCs. Every branch below preserves the route's original
 * response codes, Thai messages and unknown-outcome handling byte-for-byte.
 *
 * Money-safety invariants kept here:
 * - `redeemAngpao` is called at most once per claim attempt; there is no retry.
 * - After the redeem call has been sent, every failure path marks the claim
 *   `unknown` (or `failed` for a DEFINITIVE provider refusal) so a later
 *   submission can never blindly redeem again.
 */
async function runTrueMoneyClaim(params: TrueMoneyTopupParams): Promise<TopupOutcome> {
  const { admin, userId, voucher, baseUrl, apiKey, phone, fingerprintSecret } = params;
  let claimId: string | null = null;
  let upstreamAttempted = false;

  try {
    const fingerprint = fingerprintVoucher(voucher, fingerprintSecret);
    const { data: beginData, error: beginErrorResult } = await admin.rpc(
      "tcg_angpao_begin_claim",
      { p_user: userId, p_fingerprint: fingerprint },
    );

    if (beginErrorResult) {
      const message = beginErrorResult.message || "";
      if (message.includes("ACCOUNT_SUSPENDED")) {
        return result(
          403,
          { ok: false, code: "ACCOUNT_SUSPENDED", message: "บัญชีนี้ถูกระงับการใช้งาน" },
          true,
        );
      }
      console.error("truemoney_topup_error", {
        stage: "begin_claim",
        category: "claim_start_failed",
      });
      return result(
        500,
        { ok: false, code: "CLAIM_START_FAILED", message: "ไม่สามารถเริ่มรายการเติมเงินได้" },
        true,
      );
    }

    const begin = beginData as BeginClaim | null;
    if (!begin?.ok) return beginOutcome(begin ?? {});

    if (begin.already_completed && begin.claim_id) {
      return result(200, {
        ok: true,
        already_completed: true,
        claim_id: begin.claim_id,
        topup_id: begin.topup_id ?? null,
        amount_thb: Number(begin.amount_thb ?? 0),
        points: Number(begin.points ?? 0),
      });
    }

    if (!begin.claim_id) {
      return result(
        500,
        { ok: false, code: "CLAIM_START_FAILED", message: "ไม่สามารถเริ่มรายการเติมเงินได้" },
        true,
      );
    }

    claimId = begin.claim_id;
    upstreamAttempted = true;
    const redeemResult = await redeemAngpao({
      baseUrl,
      phone,
      voucher,
      requestId: claimId,
      apiKey,
    });

    if (redeemResult.kind === "success") {
      const { data: creditData, error: creditError } = await admin.rpc(
        "tcg_angpao_complete_claim",
        {
          p_claim_id: claimId,
          p_amount: redeemResult.amount,
          p_provider_code: redeemResult.code,
          p_provider_request_id: redeemResult.requestId,
        },
      );

      const credit = creditData as CreditClaim | null;
      if (creditError || !credit?.ok) {
        // The voucher may already be redeemed. Keep the claim visible for a
        // human to reconcile; never ask the customer to submit it again.
        await admin.rpc("tcg_angpao_mark_claim", {
          p_claim_id: claimId,
          p_status: "unknown",
          p_provider_code: "CREDIT_FAILED",
          p_provider_message: "TrueMoney redeem succeeded but wallet credit needs review",
          p_provider_request_id: redeemResult.requestId,
        });
        console.error("truemoney_topup_error", {
          stage: "wallet_credit",
          category: "credit_failed",
        });
        return result(202, {
          ok: false,
          code: "CREDIT_PENDING",
          claim_id: claimId,
          message: "รับซองแล้ว กำลังตรวจสอบการเพิ่มพอยต์ กรุณาอย่าส่งซองซ้ำ",
        });
      }

      return result(200, {
        ok: true,
        claim_id: claimId,
        topup_id: credit.topup_id ?? null,
        amount_thb: Number(credit.amount_thb ?? redeemResult.amount),
        points: Number(credit.points ?? 0),
        balance: Number(credit.balance ?? 0),
      });
    }

    await admin.rpc("tcg_angpao_mark_claim", {
      p_claim_id: claimId,
      p_status: redeemResult.kind,
      p_provider_code: redeemResult.code,
      p_provider_message: redeemResult.message,
      p_provider_request_id: redeemResult.requestId,
    });

    if (redeemResult.kind === "unknown") {
      return result(202, {
        ok: false,
        code: redeemResult.code,
        claim_id: claimId,
        message: redeemResult.message,
      });
    }

    return result(
      providerFailureStatus(redeemResult.code),
      {
        ok: false,
        code: redeemResult.code,
        claim_id: claimId,
        message: redeemResult.message,
      },
      CLAIM_RETRYABLE_PROVIDER_CODES.has(redeemResult.code),
    );
  } catch {
    if (claimId && upstreamAttempted) {
      try {
        await admin.rpc("tcg_angpao_mark_claim", {
          p_claim_id: claimId,
          p_status: "unknown",
          p_provider_code: "ROUTE_ERROR",
          p_provider_message: "Route stopped after the redeem request was sent",
          p_provider_request_id: claimId,
        });
      } catch {
        // The claim stays auditable; never invent a second redeem to "fix" it.
      }
      console.error("truemoney_topup_error", {
        stage: "claim_flow",
        category: "outcome_unknown",
      });
      return result(202, {
        ok: false,
        code: "CLAIM_OUTCOME_UNKNOWN",
        claim_id: claimId,
        message: "ไม่สามารถยืนยันผลจาก TrueMoney ได้ กรุณาตรวจสอบสถานะก่อนลองใหม่",
      });
    }

    console.error("truemoney_topup_error", {
      stage: "claim_flow",
      category: "dependency_or_settlement",
    });
    return result(500, {
      ok: false,
      code: "INTERNAL_ERROR",
      message: "ระบบเติมเงินขัดข้องชั่วคราว",
    });
  }
}

export type SettleTrueMoneyTopupParams = TrueMoneyTopupParams & {
  /** Raw `Idempotency-Key` header, or null. Required only by the v2 protocol. */
  idempotencyKey: string | null;
};

/**
 * TrueMoney top-up settlement with request-level idempotency.
 *
 * Protocol selection happens ONCE before any money operation and there is NO
 * fallback: the v2 coordinator requires the Task 1 schema
 * (`idempotency_keys` / `tcg_idempotency_*`); with the opt-in off, the existing
 * voucher-claim state machine runs exactly as before and any header is ignored.
 *
 * With the opt-in on, the client's UUID `Idempotency-Key` + a SHA-256 hash of
 * `{ voucher }` coordinate retries:
 * - a completed outcome (success, already credited, unknown-being-reconciled,
 *   terminal voucher verdicts) is durable and replays byte-identically;
 * - a transient outcome (rate limits, in-flight claims, retryable provider
 *   refusals) marks the attempt failed so the SAME key may run again;
 * - the fingerprint state machine still guarantees at most one redeem per
 *   claim, so even a same-key retry after a lost response can never charge the
 *   voucher twice.
 */
export async function settleTrueMoneyTopup(
  params: SettleTrueMoneyTopupParams,
): Promise<TopupOutcome> {
  if (process.env.TOPUP_IDEMPOTENCY_V2_ENABLED !== "true") {
    return runTrueMoneyClaim(params);
  }

  const key = requireIdempotencyKey(params.idempotencyKey);
  let settled: TopupOutcome | null = null;
  try {
    const response = await withIdempotency(
      params.admin,
      {
        key,
        scope: "topup:truemoney",
        userId: params.userId,
        requestBody: { voucher: params.voucher },
      },
      async () => {
        const outcome = await runTrueMoneyClaim(params);
        settled = outcome;
        if (outcome.retryable) throw new TopupTransientError(outcome);
        return outcome;
      },
    );
    return response.result;
  } catch (error) {
    if (error instanceof TopupTransientError) return error.outcome;
    if (error instanceof IdempotencyConflict)
      return result(409, {
        ok: false,
        code: "IDEMPOTENCY_CONFLICT",
        message: "คำขอนี้เคยถูกส่งด้วยข้อมูลที่ต่างกัน กรุณาเริ่มรายการใหม่",
      });
    if (error instanceof IdempotencyInFlight)
      return result(
        409,
        {
          ok: false,
          code: "IDEMPOTENCY_IN_FLIGHT",
          message: "รายการนี้กำลังดำเนินการอยู่ กรุณารอสักครู่แล้วลองใหม่",
        },
        true,
      );
    if (error instanceof IdempotencyCompletionUnknown && settled) {
      // The domain outcome already committed (the claim state machine is
      // authoritative); only the durable response write is unknown. Return the
      // KNOWN result: a retry with the same key either replays it or reports
      // in-flight, and a retry with a fresh key is still fenced by the claim.
      console.error("truemoney_topup_error", {
        stage: "idempotency",
        category: "completion_unknown",
      });
      return settled;
    }
    console.error("truemoney_topup_error", {
      stage: "idempotency",
      category: "dependency_or_settlement",
    });
    return result(
      503,
      {
        ok: false,
        code: "IDEMPOTENCY_UNAVAILABLE",
        message: "ระบบเติมเงินขัดข้องชั่วคราว กรุณาลองใหม่ภายหลัง",
      },
      true,
    );
  }
}
