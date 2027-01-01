import assert from "node:assert/strict";
import { test } from "vitest";
import { HttpError } from "@openclapper/service-kit";
import { assertRole, assertWorkspace, roleIn, roleOf, type ProjectRole, type Role, type Tenant } from "../../src/tenancy.ts";

const status = (fn: () => unknown) => { try { fn(); return 200; } catch (e) { return e instanceof HttpError ? e.status : -1; } };

/** Every combination, written out: the role in the workspace, then what the project says: nothing, viewer, editor, admin, none. */
const HERE: (ProjectRole | null)[] = [null, "viewer", "editor", "admin", "none"];
const TABLE: [Role | null, boolean, (Role | null)[]][] = [
  // No member of the workspace: only what the project says, and "none" lets nobody in.
  [null, true, [null, "viewer", "editor", "admin", null]],
  [null, false, [null, "viewer", "editor", "admin", null]],
  // A member whose role reaches every project: it holds unless the project says otherwise, narrower or wider.
  ["viewer", true, ["viewer", "viewer", "editor", "admin", null]],
  ["editor", true, ["editor", "viewer", "editor", "admin", null]],
  // One who reaches only what they are added to.
  ["viewer", false, [null, "viewer", "editor", "admin", null]],
  ["editor", false, [null, "viewer", "editor", "admin", null]],
  // Admins and the owner are never narrowed.
  ["admin", true, ["admin", "admin", "admin", "admin", "admin"]],
  ["admin", false, ["admin", "admin", "admin", "admin", "admin"]],
  ["owner", true, ["owner", "owner", "owner", "owner", "owner"]],
  ["owner", false, ["owner", "owner", "owner", "owner", "owner"]],
];
test("what an account is in a project, in every combination", () => {
  for (const [workspace, all, want] of TABLE) for (const [i, here] of HERE.entries()) assert.equal(roleIn({ workspace, all, here }), want[i], `${workspace ?? "nobody"}${all ? "" : ", added only"}, the project says ${here ?? "nothing"}`);
});

const t: Tenant = {
  userId: "u", workspaces: new Map([["ws-view", { role: "viewer", all: true }], ["ws-edit", { role: "editor", all: true }], ["ws-own", { role: "owner", all: true }]]),
  projects: new Map([["p-none", "none"], ["p-look", "viewer"], ["p-alone", "editor"]]),
};
const may = (id: string, workspace_id: string, min: Role) => status(() => assertRole(t, { id, workspace_id }, min));

test("a project out of reach looks like a missing one; a role too low is said", () => {
  assert.equal(status(() => assertRole(t, null, "viewer")), 404);
  assert.equal(may("p", "ws-other", "viewer"), 404);
  assert.equal(may("p-none", "ws-edit", "viewer"), 404);
  assert.equal(may("p", "ws-view", "viewer"), 200);
  assert.equal(may("p", "ws-view", "editor"), 403);
  assert.equal(may("p-look", "ws-edit", "editor"), 403);
  assert.equal(may("p", "ws-edit", "admin"), 403);
  assert.equal(may("p-none", "ws-own", "owner"), 200);
});

test("the workspace a project is in now decides: moved to another one, its members go by that", () => {
  assert.equal(roleOf(t, { id: "p", workspace_id: "ws-edit" }), "editor");
  assert.equal(roleOf(t, { id: "p", workspace_id: "ws-other" }), null);
  assert.equal(roleOf(t, { id: "p-alone", workspace_id: "ws-other" }), "editor");
});

test("a workspace itself asks the role in it, never what a project says", () => {
  assert.equal(status(() => assertWorkspace(t, "ws-other", "viewer")), 404);
  assert.equal(status(() => assertWorkspace(t, "ws-edit", "admin")), 403);
  assert.equal(status(() => assertWorkspace(t, "ws-own", "owner")), 200);
});
