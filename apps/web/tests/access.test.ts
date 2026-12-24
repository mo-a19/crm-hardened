import { beforeEach, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { call, newCompany } from "./helpers";
import { db } from "@/db";
import { workspaces } from "@/db/schema";
import * as workspace from "@/app/api/v1/workspace/route";
import * as aiSettings from "@/app/api/v1/ai-settings/route";
import * as members from "@/app/api/v1/workspace-members/route";
import * as memberRoute from "@/app/api/v1/workspace-members/[memberId]/route";
import * as keys from "@/app/api/v1/api-keys/route";
import * as objects from "@/app/api/v1/objects/route";
import * as records from "@/app/api/v1/objects/[slug]/records/route";
import * as fields from "@/app/api/v1/objects/[slug]/attributes/route";
import { safeRedirect } from "@/lib/safe-redirect";

let co: Awaited<ReturnType<typeof newCompany>>;
beforeEach(async () => {
  co = await newCompany("Access");
});

const newKey = async (body: object = {}) =>
  (await call(keys.POST, co.admin, { method: "POST", body: { name: "k", ...body } })).data?.key as string;

it("the secret AI key never leaves the server", async () => {
  await call(aiSettings.PATCH, co.admin, { method: "PATCH", body: { apiKey: "sk-very-secret" } });
  for (const who of [co.admin, co.member]) {
    expect((await call(workspace.GET, who)).text).not.toContain("sk-very-secret");
  }
  const renamed = await call(workspace.PATCH, co.admin, { method: "PATCH", body: { name: "New name", settings: {} } });
  expect(renamed.data.name).toBe("New name");
  expect(renamed.text).not.toContain("sk-very-secret");
  const [row] = await db.select().from(workspaces).where(eq(workspaces.id, co.workspaceId));
  expect(row.settings).toMatchObject({ openrouterApiKey: "sk-very-secret" });
});

it("only admins manage people, keys and the workspace", async () => {
  const patch = { method: "PATCH", body: { name: "x" } };
  expect((await call(workspace.PATCH, co.member, patch)).status).toBe(403);
  expect((await call(keys.POST, co.member, { method: "POST", body: { name: "k" } })).status).toBe(403);
  expect((await call(members.POST, co.member, { method: "POST", body: { email: "a@b.co" } })).status).toBe(403);
  const [field] = (await call(fields.GET, co.member, { params: { slug: "people" } })).data;
  expect((await call(fields.DELETE, co.member, { method: "DELETE", params: { slug: "people" }, query: `?attributeId=${field.id}` })).status).toBe(403);
});

it("a workspace always keeps one admin", async () => {
  const all = (await call(members.GET, co.admin)).data;
  const admin = all.find((m: any) => m.role === "admin");
  const params = { memberId: admin.id };
  expect((await call(memberRoute.PATCH, co.admin, { method: "PATCH", params, body: { role: "member" } })).error).toMatch(/at least one admin/);
  expect((await call(memberRoute.DELETE, co.admin, { method: "DELETE", params })).error).toMatch(/at least one admin/);
});

it("an unknown role is refused", async () => {
  const res = await call(members.POST, co.admin, { method: "POST", body: { email: co.member.email, role: "owner" } });
  expect(res.status).toBe(400);
});

it("a removed member's key stops working", async () => {
  const all = (await call(members.GET, co.admin)).data;
  const other = all.find((m: any) => m.userId === co.member.id);
  await call(memberRoute.PATCH, co.admin, { method: "PATCH", params: { memberId: other.id }, body: { role: "admin" } });
  const key = (await call(keys.POST, co.member, { method: "POST", body: { name: "k" } })).data.key;
  expect((await call(objects.GET, { key })).status).toBe(200);
  await call(memberRoute.DELETE, co.admin, { method: "DELETE", params: { memberId: other.id } });
  expect((await call(objects.GET, { key })).status).toBe(401);
});

it("a read-only key can look but not change", async () => {
  const key = await newKey({ scopes: ["read"] });
  expect((await call(objects.GET, { key })).status).toBe(200);
  const write = await call(records.POST, { key }, { method: "POST", params: { slug: "companies" }, body: { values: { name: "x" } } });
  expect(write.status).toBe(401);
});

it("a key cannot make more keys, and wrong settings for a key are refused", async () => {
  const key = await newKey();
  expect((await call(keys.POST, { key }, { method: "POST", body: { name: "more" } })).status).toBe(403);
  expect(await newKey({ scopes: ["everything"] })).toBeUndefined();
  expect(await newKey({ expiresAt: "tomorrow" })).toBeUndefined();
  expect(await newKey({ expiresAt: "2001-01-01" })).toBeUndefined();
});

it("sign-in only sends people to pages of this app", () => {
  expect(safeRedirect("/objects/people?x=1")).toBe("/objects/people?x=1");
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "/\t/evil.example", null]) {
    expect(safeRedirect(bad)).toBe("/home");
  }
});
