import { beforeAll, describe, expect, it } from "vitest";
import { call, newCompany } from "./helpers";
import * as records from "@/app/api/v1/objects/[slug]/records/route";
import * as record from "@/app/api/v1/objects/[slug]/records/[recordId]/route";
import * as fields from "@/app/api/v1/objects/[slug]/attributes/route";
import * as options from "@/app/api/v1/objects/[slug]/attributes/options/route";
import * as lists from "@/app/api/v1/lists/route";
import * as list from "@/app/api/v1/lists/[listId]/route";
import * as listFields from "@/app/api/v1/lists/[listId]/attributes/route";
import * as entries from "@/app/api/v1/lists/[listId]/entries/route";
import * as entry from "@/app/api/v1/lists/[listId]/entries/[entryId]/route";
import * as notes from "@/app/api/v1/notes/route";
import * as note from "@/app/api/v1/notes/[noteId]/route";
import * as tasks from "@/app/api/v1/tasks/route";
import * as search from "@/app/api/v1/search/route";
import { runTool } from "@/services/ai-stream";

let ours: Awaited<ReturnType<typeof newCompany>>;
let theirs: Awaited<ReturnType<typeof newCompany>>;
let theirCompany: string;
let ourCompany: string;
let theirList: string;
let ourList: string;

const post = (body: unknown, params = {}) => ({ method: "POST", body, params });

beforeAll(async () => {
  ours = await newCompany("Ours");
  theirs = await newCompany("Theirs");
  const make = async (who: typeof ours, name: string) =>
    (await call(records.POST, who.admin, post({ values: { name } }, { slug: "companies" }))).data.id;
  ourCompany = await make(ours, "Our customer");
  theirCompany = await make(theirs, "Secret customer");
  ourList = (await call(lists.POST, ours.admin, post({ name: "Ours", objectSlug: "companies" }))).data.id;
  theirList = (await call(lists.POST, theirs.admin, post({ name: "Theirs", objectSlug: "companies" }))).data.id;
});

describe("one company never reaches another company's data", () => {
  it("cannot open the other record", async () => {
    const res = await call(record.GET, ours.admin, { params: { slug: "companies", recordId: theirCompany } });
    expect(res.status).toBe(404);
  });

  it("cannot attach a note, a task or a list entry to the other record", async () => {
    expect((await call(notes.POST, ours.admin, post({ recordId: theirCompany, title: "x" }))).status).toBe(400);
    expect((await call(tasks.POST, ours.admin, post({ content: "x", recordIds: [theirCompany] }))).status).toBe(400);
    expect((await call(entries.POST, ours.admin, post({ recordId: theirCompany }, { listId: ourList }))).status).toBe(400);
  });

  it("cannot learn a stranger's name and email through a task", async () => {
    const res = await call(tasks.POST, ours.admin, post({ content: "x", assigneeIds: [theirs.admin.id] }));
    expect(res.status).toBe(400);
    expect(res.text).not.toContain(theirs.admin.email);
  });

  it("cannot link a record to the other record", async () => {
    const res = await call(records.POST, ours.admin, post({ values: { name: "Ann", company: theirCompany } }, { slug: "people" }));
    expect(res.status).toBe(400);
    expect(res.text).not.toContain("Secret");
  });

  it("cannot change or delete the other company's fields and stages", async () => {
    const all = (await call(fields.GET, theirs.admin, { params: { slug: "deals" } })).data;
    const stage = all.find((f: any) => f.slug === "stage");
    const params = { slug: "deals" };
    const status = stage.statuses[0];

    expect((await call(options.GET, ours.admin, { params, query: `?attributeId=${stage.id}` })).status).toBe(404);
    expect((await call(options.POST, ours.admin, post({ attributeId: stage.id, title: "Hacked" }, params))).status).toBe(404);
    expect((await call(options.PATCH, ours.admin, { method: "PATCH", params, body: { optionId: status.id, attributeType: "status", title: "Hacked" } })).status).toBe(404);
    expect((await call(options.DELETE, ours.admin, { method: "DELETE", params, query: `?optionId=${status.id}&attributeType=status` })).status).toBe(404);
    expect((await call(fields.PATCH, ours.admin, { method: "PATCH", params, body: { attributeId: stage.id, title: "Hacked" } })).status).toBe(404);
    expect((await call(fields.DELETE, ours.admin, { method: "DELETE", params, query: `?attributeId=${stage.id}` })).status).toBe(404);

    const after = (await call(fields.GET, theirs.admin, { params })).data.find((f: any) => f.slug === "stage");
    expect(after.title).toBe("Stage");
    expect(after.statuses).toHaveLength(stage.statuses.length);
  });

  it("cannot reach the other list's fields and entries through its own list", async () => {
    const field = (await call(listFields.POST, theirs.admin, post({ slug: "score", title: "Score", type: "number" }, { listId: theirList }))).data;
    const row = (await call(entries.POST, theirs.admin, post({ recordId: theirCompany }, { listId: theirList }))).data;
    const params = { listId: ourList };
    expect((await call(listFields.PATCH, ours.admin, { method: "PATCH", params, body: { id: field.id, title: "Hacked" } })).status).toBe(404);
    expect((await call(listFields.DELETE, ours.admin, { method: "DELETE", params, query: `?id=${field.id}` })).status).toBe(404);
    expect((await call(entry.DELETE, ours.admin, { method: "DELETE", params: { listId: ourList, entryId: row.id } })).status).toBe(404);
    expect((await call(entries.GET, theirs.admin, { params: { listId: theirList } })).data.entries).toHaveLength(1);
  });

  it("cannot move a note to the other company", async () => {
    const made = (await call(notes.POST, ours.admin, post({ recordId: ourCompany, title: "Mine" }))).data;
    const res = await call(note.PATCH, ours.admin, { method: "PATCH", params: { noteId: made.id }, body: { title: "New", recordId: theirCompany } });
    expect(res.data).toMatchObject({ title: "New", recordId: ourCompany });
    expect((await call(notes.GET, theirs.admin)).data.notes).toHaveLength(0);
  });

  it("the AI assistant follows the same rule", async () => {
    const ctx = { workspaceId: ours.workspaceId, userId: ours.admin.id };
    expect(await runTool("get_notes_for_record", JSON.stringify({ record_id: theirCompany }), ctx)).toContain("Record not found");
    expect(await runTool("create_note", JSON.stringify({ record_id: theirCompany, title: "x" }), ctx)).toContain("Record not found");
    expect(await runTool("list_list_entries", JSON.stringify({ list_id: theirList }), ctx)).toContain("List not found");
  });
});

it("a private list is only for the person who made it", async () => {
  const made = (await call(lists.POST, ours.admin, post({ name: "Private targets", objectSlug: "companies", isPrivate: true }))).data;
  expect((await call(list.GET, ours.admin, { params: { listId: made.id } })).status).toBe(200);
  expect((await call(list.GET, ours.member, { params: { listId: made.id } })).status).toBe(404);
  expect((await call(lists.GET, ours.member)).text).not.toContain("Private targets");
  expect((await call(search.GET, ours.member, { query: "?q=targets" })).text).not.toContain("Private targets");
});

it("adding the same record to a list twice keeps one entry", async () => {
  const add = () => call(entries.POST, ours.admin, post({ recordId: ourCompany }, { listId: ourList }));
  const [a, b] = await Promise.all([add(), add()]);
  expect(a.data.id).toBe(b.data.id);
  expect((await call(entries.GET, ours.admin, { params: { listId: ourList } })).data.pagination.total).toBe(1);
});
