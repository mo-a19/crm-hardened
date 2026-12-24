import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { call, newCompany } from "./helpers";
import * as conversations from "@/app/api/v1/chat/conversations/route";
import * as conversation from "@/app/api/v1/chat/conversations/[conversationId]/route";
import * as completions from "@/app/api/v1/chat/completions/route";
import * as confirm from "@/app/api/v1/chat/tool-confirm/route";
import * as aiSettings from "@/app/api/v1/ai-settings/route";
import * as records from "@/app/api/v1/objects/[slug]/records/route";

let co: Awaited<ReturnType<typeof newCompany>>;
beforeAll(async () => {
  co = await newCompany("Assistant");
  await call(aiSettings.PATCH, co.admin, { method: "PATCH", body: { apiKey: "sk-test" } });
});
afterEach(() => vi.unstubAllGlobals());

type Tool = { name: string; args: object };
const sent: any[] = [];

/** Plays the AI service: every request gets the next answer. */
function playModel(...answers: (string | Tool[])[]) {
  sent.length = 0;
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (!body.stream) return Response.json({ choices: [{ message: { content: "A title" } }] });
    sent.push(body.messages);
    const answer = answers.shift() ?? "The end";
    const deltas =
      typeof answer === "string"
        ? [{ content: answer }]
        : answer.map((t, index) => ({ tool_calls: [{ index, id: `${t.name}-${index}-${sent.length}`, function: { name: t.name, arguments: JSON.stringify(t.args) } }] }));
    return new Response(deltas.map((delta) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`).join("") + "data: [DONE]\n\n");
  });
}

const events = (text: string) => text.split("\n\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6)));
const newChat = async (who = co.member) => (await call(conversations.POST, who, { method: "POST", body: {} })).data.id as string;
const ask = async (conversationId: string, message: string) =>
  events((await call(completions.POST, co.member, { method: "POST", body: { conversationId, message } })).text);
const answer = (conversationId: string, e: any, approved: boolean) =>
  call(confirm.POST, co.member, { method: "POST", body: { conversationId, messageId: e.messageId, toolCallId: e.toolCallId, approved } });
const companies = async () => (await call(records.GET, co.member, { params: { slug: "companies" } })).data.pagination.total;
const makeCompany = (name: string): Tool => ({ name: "create_record", args: { object_slug: "companies", values: { name } } });

/** The rule of the AI service: each tool request is followed at once by its answers. */
function expectValidHistory(messages: any[]) {
  messages.forEach((m, i) => {
    const ids = (m.tool_calls ?? []).map((c: any) => c.id);
    expect(messages.slice(i + 1, i + 1 + ids.length).map((a) => a.tool_call_id)).toEqual(ids);
  });
}

it("several questions to the data at once give one correct history", async () => {
  playModel([{ name: "list_objects", args: {} }, { name: "list_tasks", args: {} }], "You have three kinds of records");
  const chat = await newChat();
  expect((await ask(chat, "What is here?")).at(-1).type).toBe("done");
  expect(sent[1].filter((m: any) => m.role === "assistant")).toHaveLength(1);
  expectValidHistory(sent[1]);
});

it("each change waits for its own yes, and a no is respected", async () => {
  playModel([makeCompany("Yes Inc"), makeCompany("No Inc")], "Done");
  const chat = await newChat();
  const before = await companies();
  const first = (await ask(chat, "Add two companies")).at(-1);
  expect(first).toMatchObject({ type: "tool_call_pending", arguments: { values: { name: "Yes Inc" } } });
  expect(await companies()).toBe(before);

  const second = events((await answer(chat, first, true)).text).at(-1);
  expect(second).toMatchObject({ type: "tool_call_pending", arguments: { values: { name: "No Inc" } } });
  await answer(chat, second, false);
  expect(await companies()).toBe(before + 1);
  expectValidHistory(sent.at(-1));
});

it("one yes never runs the action twice", async () => {
  playModel([makeCompany("Once Inc")]);
  const chat = await newChat();
  const before = await companies();
  const pending = (await ask(chat, "Add it")).at(-1);
  const results = await Promise.all([answer(chat, pending, true), answer(chat, pending, true)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  expect(await companies()).toBe(before + 1);
});

it("nobody can approve an action from another person's chat", async () => {
  playModel([makeCompany("Stolen Inc")]);
  const pending = (await ask(await newChat(), "Add it")).at(-1);
  const res = await call(confirm.POST, co.admin, {
    method: "POST",
    body: { conversationId: await newChat(co.admin), messageId: pending.messageId, toolCallId: pending.toolCallId, approved: true },
  });
  expect(res.status).toBe(400);
});

it("a chat stays in the workspace where it was made", async () => {
  const other = await newCompany("Other");
  const { addMemberByEmail } = await import("@/services/workspace");
  await addMemberByEmail(other.workspaceId, co.member.email);
  const chat = await newChat();
  const elsewhere = { ...co.member, workspaceId: other.workspaceId };
  expect((await call(conversation.GET, elsewhere, { params: { conversationId: chat } })).status).toBe(404);
  expect((await call(conversations.GET, elsewhere)).data).toHaveLength(0);
});
