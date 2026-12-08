import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterEach, expect, test } from "vitest";

let db: PGlite;
afterEach(async () => { await db?.close(); });
async function setup() {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create table tcg_settings(key text primary key, value jsonb not null);
    create table tcg_shipping_requests(id int primary key, status text default 'requested');
    create table test_wallet(balance int);
    insert into test_wallet values(100);
    create function test_request_shipping() returns void language plpgsql security definer as $$
    begin
      update test_wallet set balance=balance-20;
      insert into tcg_shipping_requests(id) values(1);
    end $$;
    grant execute on function test_request_shipping() to authenticated;
  `);
  await db.exec(readFileSync("supabase/migrations/20261208230854_shipping_availability.sql", "utf8"));
}

test("closed by default; an API request cannot charge a fee or insert a shipment", async () => {
  await setup();
  await db.exec("set role authenticated");
  expect((await db.query<{ enabled: boolean }>("select tcg_shipping_available() as enabled")).rows[0].enabled).toBe(false);
  await expect(db.exec("select test_request_shipping()" )).rejects.toThrow("SHIPPING_UNAVAILABLE");
  await db.exec("reset role");
  expect((await db.query("select balance from test_wallet")).rows).toEqual([{ balance: 100 }]);
  expect((await db.query("select * from tcg_shipping_requests")).rows).toHaveLength(0);
});

test("reopening accepts requests and closing does not prevent fulfillment", async () => {
  await setup();
  await db.exec(`update tcg_settings set value='"1"'; set role authenticated; select test_request_shipping(); reset role; update tcg_settings set value='"0"'; update tcg_shipping_requests set status='shipped' where id=1;`);
  expect((await db.query("select * from tcg_shipping_requests")).rows).toEqual([{id:1,status:"shipped"}]);
  expect((await db.query("select balance from test_wallet")).rows).toEqual([{balance:80}]);
});

test("invalid flags rejected; a missing setting fails closed; customers cannot change settings", async () => {
  await setup();
  await expect(db.exec(`update tcg_settings set value='"yes"'`)).rejects.toThrow("SHIPPING_ENABLED_MUST_BE_0_OR_1");
  await db.exec("set role authenticated");
  await expect(db.exec(`update tcg_settings set value='"1"'`)).rejects.toThrow("permission denied");
  await db.exec("reset role; delete from tcg_settings; set role authenticated");
  await expect(db.exec("select test_request_shipping()" )).rejects.toThrow("SHIPPING_UNAVAILABLE");
});
