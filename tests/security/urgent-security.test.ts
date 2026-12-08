import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import {
  securityDatabase,
  asUser,
  CUSTOMER,
  OTHER,
  STAFF,
  STAFF2,
  PAYOUT,
  TOPUP,
} from "./database";

let db: PGlite;
beforeAll(async () => {
  db = await securityDatabase();
});
afterAll(async () => {
  await db?.close();
});

describe("urgent account boundaries — real migration SQL", () => {
  it.each([
    "role",
    "status",
    "username",
    "adult_confirmed_at",
    "id",
    "created_at",
  ])("denies customer UPDATE privilege on %s", async (column) => {
    await db.exec("reset role");
    const r = await db.query<{ allowed: boolean }>(
      "select has_column_privilege('authenticated','tcg_profiles',$1,'UPDATE') as allowed",
      [column],
    );
    expect(r.rows[0].allowed).toBe(false);
  });
  it("blocks role escalation, including the old explicit column grant", async () => {
    await asUser(db, CUSTOMER);
    await expect(
      db.exec(`update tcg_profiles set role='admin' where id='${CUSTOMER}'`),
    ).rejects.toThrow(/permission denied/);
    await db.exec(
      "update tcg_profiles set display_name='Safe change' where id=auth.uid()",
    );
    const r = await db.query<{ role: string; display_name: string }>(
      "select role,display_name from tcg_profiles where id=auth.uid()",
    );
    expect(r.rows[0]).toEqual({
      role: "customer",
      display_name: "Safe change",
    });
    await db.exec(
      `update tcg_profiles set display_name='cross-user' where id='${OTHER}'`,
    );
    await db.exec("reset role");
    expect(
      (
        await db.query<{ display_name: null }>(
          `select display_name from tcg_profiles where id='${OTHER}'`,
        )
      ).rows[0].display_name,
    ).toBeNull();
  });
  it("invoker guard still blocks escalation if a column grant is accidentally reintroduced", async () => {
    await db.exec(
      "reset role; grant update(role) on tcg_profiles to authenticated",
    );
    await asUser(db, CUSTOMER);
    await expect(
      db.exec(`update tcg_profiles set role='admin' where id='${CUSTOMER}'`),
    ).rejects.toThrow(/PROFILE_FIELD_FORBIDDEN/);
    await db.exec(
      "reset role; revoke update(role) on tcg_profiles from authenticated",
    );
  });
  it.each(["anon", "authenticated"])(
    "%s cannot read emails/private settings or invoke legacy top-up/withdrawal cores",
    async (role) => {
      await asUser(db, CUSTOMER, role);
      for (const sql of [
        "select tcg_resolve_email('customer')",
        "select tcg_setting_text('private','secret')",
        "select tcg_create_topup_internal_core(20,100000)",
        `select tcg_approve_topup_internal_core('${TOPUP}',null)`,
        "select tcg_request_withdrawal_internal_core(100,'bank','12345678','name','test-idem')",
      ])
        await expect(db.exec(sql)).rejects.toThrow(/permission denied/);
    },
  );
  it("rejects customer-controlled bonus; normal top-up remains available", async () => {
    await asUser(db, CUSTOMER);
    for (const bonus of [1, 100000, -1])
      await expect(
        db.exec(`select tcg_create_topup(20,${bonus})`),
      ).rejects.toThrow(/CLIENT_BONUS_FORBIDDEN/);
    expect(
      (
        await db.query<{ r: { bonus_points: number } }>(
          "select tcg_create_topup(20,0) as r",
        )
      ).rows[0].r.bonus_points,
    ).toBe(0);
  });
  it("blocks existing hidden bonuses, nonstaff approval and missing slips", async () => {
    await asUser(db, CUSTOMER);
    await expect(
      db.exec(`select tcg_approve_topup('${TOPUP}',null)`),
    ).rejects.toThrow(/FORBIDDEN/);
    await db.exec(
      `reset role; update tcg_topups set bonus_points=100000 where id='${TOPUP}'`,
    );
    await asUser(db, STAFF);
    await expect(
      db.exec(`select tcg_approve_topup('${TOPUP}',null)`),
    ).rejects.toThrow(/BONUS_REQUIRES_REVIEW/);
    await db.exec(
      `reset role; update tcg_topups set bonus_points=0,slip_path='missing.jpg' where id='${TOPUP}'`,
    );
    await asUser(db, STAFF);
    await expect(
      db.exec(`select tcg_approve_topup('${TOPUP}',null)`),
    ).rejects.toThrow(/VALID_SLIP_REQUIRED/);
    await db.exec(
      `reset role; update tcg_topups set slip_path='${CUSTOMER}/slip.jpg' where id='${TOPUP}'`,
    );
    await asUser(db, STAFF);
    expect(
      (
        await db.query<{ r: { credited: number } }>(
          `select tcg_approve_topup('${TOPUP}',null) as r`,
        )
      ).rows[0].r.credited,
    ).toBe(20);
  });
  it("isolates avatar INSERT/UPDATE/DELETE by uid and preserves public legacy reads", async () => {
    await db.exec(
      `reset role; insert into storage.objects(bucket_id,name) values ('site-assets','avatars/legacy.jpg'),('site-assets','avatars/${OTHER}/photo.jpg')`,
    );
    await asUser(db, CUSTOMER);
    await db.exec(
      `insert into storage.objects(bucket_id,name) values ('site-assets','avatars/${CUSTOMER}/photo.jpg')`,
    );
    await expect(
      db.exec(
        `insert into storage.objects(bucket_id,name) values ('site-assets','avatars/${OTHER}/attack.jpg')`,
      ),
    ).rejects.toThrow(/row-level security/);
    await db.exec(
      `update storage.objects set name='avatars/${CUSTOMER}/stolen.jpg' where name='avatars/${OTHER}/photo.jpg'; delete from storage.objects where name in ('avatars/legacy.jpg','avatars/${OTHER}/photo.jpg')`,
    );
    await expect(
      db.exec(
        `update storage.objects set name='avatars/${OTHER}/moved.jpg' where name='avatars/${CUSTOMER}/photo.jpg'`,
      ),
    ).rejects.toThrow(/row-level security/);
    const r = await db.query<{ name: string }>(
      "select name from storage.objects where bucket_id='site-assets' order by name",
    );
    expect(r.rows.map((r) => r.name)).toContain(`avatars/${OTHER}/photo.jpg`);
    expect(r.rows.map((r) => r.name)).toContain("avatars/legacy.jpg");
    await db.exec(
      `delete from storage.objects where name='avatars/${CUSTOMER}/photo.jpg'`,
    );
  });
});

describe("payout claim boundary", () => {
  it("does not let customers claim or bypass the old pay RPC", async () => {
    await asUser(db, CUSTOMER);
    await expect(
      db.exec(`select tcg_admin_claim_withdrawal('${PAYOUT}')`),
    ).rejects.toThrow(/FORBIDDEN/);
    await asUser(db, STAFF);
    await expect(
      db.exec(`select tcg_admin_pay_withdrawal('${PAYOUT}',null,null)`),
    ).rejects.toThrow(/PAYOUT_WORKFLOW_UPDATED/);
    await expect(
      db.exec(
        `select tcg_admin_complete_withdrawal('${PAYOUT}',null,null,'BANK-123456')`,
      ),
    ).rejects.toThrow(/PAYOUT_NOT_OWNED/);
  });
  it("claims once and blocks another operator, cancellation and a new withdrawal", async () => {
    await asUser(db, STAFF);
    const first = await db.query<{ r: { already_claimed: boolean } }>(
      `select tcg_admin_claim_withdrawal('${PAYOUT}') as r`,
    );
    expect(first.rows[0].r.already_claimed).toBe(false);
    expect(
      (
        await db.query<{ r: { already_claimed: boolean } }>(
          `select tcg_admin_claim_withdrawal('${PAYOUT}') as r`,
        )
      ).rows[0].r.already_claimed,
    ).toBe(true);
    await asUser(db, STAFF2);
    await expect(
      db.exec(`select tcg_admin_claim_withdrawal('${PAYOUT}')`),
    ).rejects.toThrow(/PAYOUT_ALREADY_CLAIMED/);
    await expect(
      db.exec(
        `select tcg_admin_complete_withdrawal('${PAYOUT}',null,null,'BANK-123456')`,
      ),
    ).rejects.toThrow(/PAYOUT_NOT_OWNED/);
    await asUser(db, CUSTOMER);
    await expect(
      db.exec(`select tcg_cancel_withdrawal('${PAYOUT}')`),
    ).rejects.toThrow(/BAD_STATUS/);
    await expect(
      db.exec(
        "select tcg_request_withdrawal(100,'bank','12345678','customer','new-command')",
      ),
    ).rejects.toThrow(/WITHDRAWAL_IN_PROGRESS/);
  });
  it("requires the matching stored slip and reference; completion retry is idempotent", async () => {
    await db.exec(
      `reset role; insert into storage.objects(bucket_id,name) values ('slips','withdrawals/${PAYOUT}/paid.jpg'),('slips','withdrawals/another/paid.jpg')`,
    );
    await asUser(db, STAFF);
    await expect(
      db.exec(
        `select tcg_admin_complete_withdrawal('${PAYOUT}','withdrawals/another/paid.jpg',null,'BANK-123456')`,
      ),
    ).rejects.toThrow(/VALID_SLIP_REQUIRED/);
    await expect(
      db.exec(
        `select tcg_admin_complete_withdrawal('${PAYOUT}','withdrawals/${PAYOUT}/paid.jpg',null,'')`,
      ),
    ).rejects.toThrow(/TRANSFER_REFERENCE_REQUIRED/);
    const call = `select tcg_admin_complete_withdrawal('${PAYOUT}','withdrawals/${PAYOUT}/paid.jpg',null,'BANK-123456') as r`;
    expect(
      (await db.query<{ r: { status: string } }>(call)).rows[0].r.status,
    ).toBe("paid");
    expect(
      (await db.query<{ r: { already_completed: boolean } }>(call)).rows[0].r
        .already_completed,
    ).toBe(true);
    await db.exec("reset role");
    expect(
      Number(
        (
          await db.query<{ n: number }>(
            "select count(*) as n from tcg_audit_logs where action='pay_withdrawal'",
          )
        ).rows[0].n,
      ),
    ).toBe(1);
  });
  it("blocks suspended accounts from new withdrawal commands", async () => {
    await db.exec(
      `reset role; update tcg_profiles set status='suspended' where id='${CUSTOMER}'`,
    );
    await asUser(db, CUSTOMER);
    await expect(
      db.exec(
        "select tcg_request_withdrawal(100,'bank','12345678','customer','new-command')",
      ),
    ).rejects.toThrow(/ACCOUNT_SUSPENDED/);
  });
});
