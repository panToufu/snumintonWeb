import assert from "node:assert/strict";
import test from "node:test";
import { ActionLocks, LatestRequest } from "../lib/async-state.ts";
import { ApplicationRoster, withApplicationQueue } from "../lib/application-roster.ts";

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

const row = (id, event_id = "event-a") => ({ id, event_id, user_name: id, user_type: "member", attendance_status: "none", is_paid: false });
const setup = async () => {
  const roster = new ApplicationRoster();
  await roster.load("event-a", async () => [row("one"), row("two")]);
  return roster;
};

test("attendance changes before a slow save finishes, without refetching the roster", async () => {
  const roster = await setup();
  const save = deferred();
  const pending = roster.update("one", { attendance_status: "present" }, () => save.promise);
  assert.equal(roster.getSnapshot().rows[0].attendance_status, "present");
  assert.equal(roster.getSnapshot().pending.has("one"), true);
  save.resolve({ ...row("one"), attendance_status: "present" });
  assert.equal(await pending, true);
  assert.equal(roster.getSnapshot().pending.size, 0);
  assert.equal(roster.getSnapshot().rows[0].attendance_status, "present");
});

test("duplicate clicks and conflicting actions on the same applicant send no second write", async () => {
  const roster = await setup();
  const save = deferred();
  const pending = roster.update("one", { attendance_status: "late" }, () => save.promise);
  const unexpected = () => { throw Error("duplicate write"); };
  assert.equal(await roster.update("one", { attendance_status: "absent" }, unexpected), false);
  assert.equal(await roster.remove("one", unexpected), false);
  save.resolve({ ...row("one"), attendance_status: "late" });
  await pending;
});

test("one failed save rolls back only that applicant, preserving another successful save", async () => {
  const roster = await setup();
  const first = deferred(), second = deferred();
  const a = roster.update("one", { attendance_status: "present" }, () => first.promise);
  const b = roster.update("two", { attendance_status: "late" }, () => second.promise);
  second.resolve({ ...row("two"), attendance_status: "late" });
  await b;
  const rejection = assert.rejects(a, /offline/);
  first.reject(Error("offline"));
  await rejection;
  assert.deepEqual(roster.getSnapshot().rows.map((app) => app.attendance_status), ["none", "late"]);
  assert.equal(roster.getSnapshot().pending.size, 0);
});

test("payment checkbox immediately updates and reverts on failure", async () => {
  const roster = await setup();
  const save = deferred();
  const pending = roster.update("one", { is_paid: true }, () => save.promise);
  assert.equal(roster.getSnapshot().rows[0].is_paid, true);
  const rejection = assert.rejects(pending);
  save.reject(Error("database error"));
  await rejection;
  assert.equal(roster.getSnapshot().rows[0].is_paid, false);
});

test("late response from the previously selected event cannot replace the new roster", async () => {
  const roster = new ApplicationRoster();
  const a = deferred(), b = deferred();
  const first = roster.load("event-a", () => a.promise);
  const second = roster.load("event-b", () => b.promise);
  assert.deepEqual(roster.getSnapshot().rows, []);
  b.resolve([row("new", "event-b")]);
  await second;
  a.resolve([row("old")]);
  await first;
  assert.equal(roster.getSnapshot().eventId, "event-b");
  assert.equal(roster.getSnapshot().rows[0].id, "new");
});

test("late error from an old event does not change the new event's state", async () => {
  const roster = new ApplicationRoster();
  const a = deferred();
  const first = roster.load("event-a", () => a.promise);
  await roster.load("event-b", async () => [row("new", "event-b")]);
  a.reject(Error("old request failed"));
  await first;
  assert.equal(roster.getSnapshot().status, "loaded");
  assert.equal(roster.getSnapshot().error, null);
});

test("finishing an old event's save does not affect the currently selected event", async () => {
  const roster = await setup();
  const save = deferred();
  const pending = roster.update("one", { attendance_status: "present" }, () => save.promise);
  await roster.load("event-b", async () => [row("new", "event-b")]);
  save.resolve({ ...row("one"), attendance_status: "present" });
  await pending;
  assert.deepEqual(roster.getSnapshot().rows, [row("new", "event-b")]);
});

test("read started before a save finishes cannot undo the saved attendance", async () => {
  const roster = await setup();
  const save = deferred(), staleRead = deferred();
  const pending = roster.update("one", { attendance_status: "present" }, () => save.promise);
  await roster.load("event-b", async () => []);
  let reads = 0;
  const reading = roster.load("event-a", () => ++reads === 1 ? staleRead.promise : Promise.resolve([{ ...row("one"), attendance_status: "present" }]));
  save.resolve({ ...row("one"), attendance_status: "present" });
  await pending;
  staleRead.resolve([row("one")]);
  await reading;
  assert.equal(reads, 2);
  assert.equal(roster.getSnapshot().rows[0].attendance_status, "present");
});

test("returning to an event while its save is pending preserves the optimistic change", async () => {
  const roster = await setup();
  const save = deferred();
  const pending = roster.update("one", { attendance_status: "present" }, () => save.promise);
  await roster.load("event-b", async () => []);
  await roster.load("event-a", async () => [row("one")]);
  assert.equal(roster.getSnapshot().rows[0].attendance_status, "present");
  save.resolve({ ...row("one"), attendance_status: "present" });
  await pending;
  assert.equal(roster.getSnapshot().rows[0].attendance_status, "present");
});

test("successful edit uses saved values; successful deletion recalculates the queue", async () => {
  const roster = await setup();
  await roster.update("one", { level: "C" }, async () => ({ ...row("one"), level: "C" }));
  assert.equal(roster.getSnapshot().rows[0].level, "C");
  await roster.remove("one", async () => {});
  const queued = withApplicationQueue(roster.getSnapshot().rows, 1);
  assert.equal(queued[0].queueNumber, 1);
  assert.equal(queued[0].waitlisted, false);
  assert.equal(withApplicationQueue([row("one")], 0)[0].waitlisted, true);
  assert.equal(withApplicationQueue([{ ...row("ob"), user_type: "ob" }], 0)[0].waitlisted, false);
});

test("load errors are visible and can be retried", async () => {
  const roster = await setup();
  await roster.load("event-b", async () => { throw Error("offline"); });
  assert.equal(roster.getSnapshot().status, "error");
  assert.equal(roster.getSnapshot().error, "offline");
  await roster.load("event-b", async () => []);
  assert.equal(roster.getSnapshot().status, "loaded");
  assert.equal(roster.getSnapshot().error, null);
});

test("report request guard accepts only the latest month/period and invalidates on close", () => {
  const requests = new LatestRequest();
  const oldMonth = requests.begin();
  const newPeriod = requests.begin();
  assert.equal(oldMonth(), false);
  assert.equal(newPeriod(), true);
  requests.invalidate();
  assert.equal(newPeriod(), false);
});

test("synchronous action lock prevents a second submit before a render and permits retry", () => {
  const locks = new ActionLocks();
  assert.equal(locks.acquire("registration"), true);
  assert.equal(locks.acquire("registration"), false);
  assert.equal(locks.acquire("settings"), true);
  locks.release("registration");
  assert.equal(locks.acquire("registration"), true);
});
