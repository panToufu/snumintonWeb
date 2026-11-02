import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = ts.transpileModule(readFileSync(new URL("../app/api/admin/applications/[id]/route.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function route({ eventType = "normal", missing = false, missingUpdate = false, unauthorized = false, failUpdate = false } = {}) {
  const writes = [];
  const reads = [];
  const application = { id: "one", event_id: "event", user_name: "test", user_type: "member" };
  const db = { from: (table) => ({
    select: (fields) => ({ eq: () => ({ maybeSingle: async () => {
      reads.push({ table, fields });
      return { data: missing ? null : { event_id: "event", event: { type: eventType } }, error: null };
    } }) }),
    update: (patch) => ({ eq: () => ({ select: () => ({ maybeSingle: async () => {
      writes.push(patch);
      return { data: missingUpdate ? null : { ...application, ...patch }, error: failUpdate ? Error("database failure") : null };
    } }) }) }),
  }) };
  const modules = {
    "next/server": { NextResponse: Response },
    "@/lib/admin-api": {
      requireAdminApi: async () => unauthorized ? Response.json({}, { status: 401 }) : null,
      databaseError: () => Response.json({}, { status: 500 }),
    },
    "@/lib/supabase/admin": { getSupabaseAdmin: () => db },
  };
  const exports = {};
  vm.runInNewContext(source, { exports, require: (name) => {
    if (!(name in modules)) throw Error("Unexpected import: " + name);
    return modules[name];
  } });
  return { writes, reads, patch: (body) => exports.PATCH(new Request("https://test.invalid/api/admin/applications/one", {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }), { params: Promise.resolve({ id: "one" }) }) };
}

test("attendance saves return the confirmed row and validate the event with one joined read", async () => {
  for (const eventType of ["normal", "lesson"]) {
    const api = route({ eventType });
    const response = await api.patch({ attendance_status: "present" });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).application.attendance_status, "present");
    assert.equal(api.reads.length, 1);
    assert.equal(api.reads[0].fields, "event_id,event:events(type)");
    assert.equal(api.writes.length, 1);
  }
});

test("special events and lightning workouts still reject attendance without writing", async () => {
  for (const eventType of ["special", "lightning"]) {
    const api = route({ eventType });
    assert.equal((await api.patch({ attendance_status: "present" })).status, 400);
    assert.equal(api.writes.length, 0);
  }
});

test("payment changes return saved values without an attendance validation read", async () => {
  const api = route();
  const response = await api.patch({ is_paid: true });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).application.is_paid, true);
  assert.equal(api.reads.length, 0);
});

test("missing applications return 404 instead of a false save success", async () => {
  assert.equal((await route({ missing: true }).patch({ attendance_status: "present" })).status, 404);
  assert.equal((await route({ missingUpdate: true }).patch({ is_paid: true })).status, 404);
});

test("unauthorized requests and invalid updates do not reach the database", async () => {
  const unauthorized = route({ unauthorized: true });
  assert.equal((await unauthorized.patch({ is_paid: true })).status, 401);
  assert.equal(unauthorized.writes.length, 0);
  const api = route();
  assert.equal((await api.patch({ attendance_status: "invalid" })).status, 400);
  assert.equal(api.reads.length, 0);
  assert.equal(api.writes.length, 0);
});

test("database save failures return an error for the optimistic UI to roll back", async () => {
  assert.equal((await route({ failUpdate: true }).patch({ is_paid: true })).status, 500);
});
