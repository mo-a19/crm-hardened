import { beforeAll, describe, expect, it } from "vitest";
import { call, newCompany } from "./helpers";
import * as records from "@/app/api/v1/objects/[slug]/records/route";
import * as record from "@/app/api/v1/objects/[slug]/records/[recordId]/route";
import * as query from "@/app/api/v1/objects/[slug]/records/query/route";
import * as importer from "@/app/api/v1/objects/[slug]/records/import/route";
import * as activity from "@/app/api/v1/objects/[slug]/records/[recordId]/activity/route";
import * as fields from "@/app/api/v1/objects/[slug]/attributes/route";
import * as tasks from "@/app/api/v1/tasks/route";
import { generateCSV, parseCSV } from "@/lib/csv-utils";

let co: Awaited<ReturnType<typeof newCompany>>;
beforeAll(async () => {
  co = await newCompany("Records");
});

const create = (slug: string, values: object) => call(records.POST, co.member, { method: "POST", params: { slug }, body: { values } });
const change = (slug: string, recordId: string, values: object) =>
  call(record.PATCH, co.member, { method: "PATCH", params: { slug, recordId }, body: { values } });
const find = async (slug: string, attribute: string, operator: string, value?: unknown) => {
  const body = { filter: { operator: "and", conditions: [{ attribute, operator, value }] } };
  return call(query.POST, co.member, { method: "POST", params: { slug }, body });
};
const names = (res: { data: any }) => res.data.records.map((r: any) => r.values.name?.fullName ?? r.values.name).sort();

it("a wrong value changes nothing, so the old value is not lost", async () => {
  const deal = (await create("deals", { name: "Big deal", expected_close_date: "2026-05-01" })).data;
  const res = await change("deals", deal.id, { name: "Renamed", expected_close_date: "2026-02-31" });
  expect(res.status).toBe(400);
  expect(res.error).toMatch(/Expected Close Date/);
  const after = (await call(record.GET, co.member, { params: { slug: "deals", recordId: deal.id } })).data.values;
  expect(after).toMatchObject({ name: "Big deal", expected_close_date: "2026-05-01" });
});

it("required fields are required, and a new deal starts in the first stage", async () => {
  expect((await create("companies", { description: "no name" })).error).toBe("Name is required");
  const deal = (await create("deals", { name: "No stage" })).data;
  const stage = (await call(fields.GET, co.member, { params: { slug: "deals" } })).data.find((f: any) => f.slug === "stage");
  expect(deal.values.stage).toBe(stage.statuses[0].id);
  expect((await change("deals", deal.id, { name: "  " })).error).toBe("Name is required");
});

it("a stage can be given by its name, and an unknown one is refused", async () => {
  const stage = (await call(fields.GET, co.member, { params: { slug: "deals" } })).data.find((f: any) => f.slug === "stage");
  const last = stage.statuses.at(-1);
  expect((await create("deals", { name: "By title", stage: last.title.toUpperCase() })).data.values.stage).toBe(last.id);
  expect((await create("deals", { name: "Bad", stage: "Nowhere" })).error).toMatch(/not one of the choices/);
});

it("two people cannot have the same email, also when saved at the same moment", async () => {
  const add = (email: string) => create("people", { name: "Twin", email_addresses: [email] });
  const results = await Promise.all([add("twin@example.com"), add("TWIN@example.com")]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
});

it("saving a record again with its own unique value works", async () => {
  const acme = (await create("companies", { name: "Acme" })).data;
  expect((await change("companies", acme.id, { name: "Acme" })).status).toBe(200);
});

it("an import saves the good rows and names the bad ones, without empty records", async () => {
  const before = (await call(records.GET, co.member, { params: { slug: "people" } })).data.pagination.total;
  const rows = [
    { name: "Good One", email_addresses: "good@example.com" },
    { name: "Bad Mail", email_addresses: "not an email" },
    { name: "Same Mail", email_addresses: "good@example.com" },
  ];
  const res = await call(importer.POST, co.member, { method: "POST", params: { slug: "people" }, body: { rows } });
  expect(res.data.created).toBe(1);
  expect(res.data.errors.map((e: any) => e.row)).toEqual([1, 2]);
  const after = (await call(records.GET, co.member, { params: { slug: "people" } })).data.pagination.total;
  expect(after).toBe(before + 1);
});

describe("filters", () => {
  let shop: Awaited<ReturnType<typeof newCompany>>;
  beforeAll(async () => {
    shop = await newCompany("Filters");
    co = shop;
    await create("deals", { name: "Small", value: { amount: 90, currency: "USD" } });
    await create("deals", { name: "Large", value: { amount: 1000, currency: "USD" } });
    await create("deals", { name: "100% sure" });
    await create("people", { name: "Maria Lopez" });
  });

  it("compare money by amount, which used to fail", async () => {
    expect(names(await find("deals", "value", "greater_than", 100))).toEqual(["Large"]);
    expect(names(await find("deals", "value", "less_than", "100"))).toEqual(["Small"]);
  });
  it('"is not" also finds records where the field is empty', async () => {
    expect(names(await find("deals", "value", "not_equals", 90))).toEqual(["100% sure", "Large"]);
  });
  it("search inside a person's name", async () => {
    expect(names(await find("people", "name", "contains", "lopez"))).toEqual(["Maria Lopez"]);
  });
  it("treat % as a normal character", async () => {
    expect(names(await find("deals", "name", "contains", "%"))).toEqual(["100% sure"]);
  });
  it("answer clearly when the filter is wrong", async () => {
    expect((await find("deals", "value", "greater_than", "lots")).error).toMatch(/number/);
    expect((await find("deals", "nothing", "equals", 1)).error).toMatch(/Unknown field/);
  });
  it("sort by amount, with empty ones last", async () => {
    const body = { sorts: [{ attribute: "value", direction: "desc" }] };
    const res = await call(query.POST, co.member, { method: "POST", params: { slug: "deals" }, body });
    expect(res.data.records.map((r: any) => r.values.name)).toEqual(["Large", "Small", "100% sure"]);
  });
});

it("the history of a record shows all its tasks", async () => {
  const acme = (await create("companies", { name: "History Inc" })).data;
  for (const content of ["Call", "Email", "Visit"]) {
    await call(tasks.POST, co.member, { method: "POST", body: { content, recordIds: [acme.id] } });
  }
  const feed = (await call(activity.GET, co.member, { params: { slug: "companies", recordId: acme.id } })).data;
  expect(feed.filter((a: any) => a.type === "task")).toHaveLength(3);
});

it("broken requests get a clear answer without database details", async () => {
  const broken = await call(records.POST, co.member, { method: "POST", params: { slug: "people" }, body: "{oops" });
  expect(broken).toMatchObject({ status: 400, error: "The request is not valid JSON" });
  expect((await call(records.GET, co.member, { params: { slug: "people" }, query: "?limit=abc&offset=-5" })).status).toBe(200);
  expect((await call(tasks.POST, co.member, { method: "POST", body: { content: "x", deadline: "soon" } })).error).toMatch(/deadline/);
});

it("an exported CSV cannot run a formula in Excel, and comes back the same", () => {
  const attrs = [{ slug: "name", title: "Name", type: "text" }];
  const csv = generateCSV([{ id: "1", values: { name: '=HYPERLINK("http://evil")' } }, { id: "2", values: { name: "+92 300 1234567" } }], attrs);
  expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
  expect(csv).toContain("\n+92 300 1234567");
  expect(parseCSV("\uFEFFName,Note\r\nAnn,\"a, b\"\r\n")).toEqual({ headers: ["Name", "Note"], rows: [["Ann", "a, b"]] });
});
