import { db } from "@/db";
import { messages } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import {
  buildConversationMessages,
  buildSystemPrompt,
  callOpenRouter,
  saveMessage,
  toolHandlers,
  type AIConfig,
  type ToolCall,
  type ToolContext,
} from "./ai-chat";

const MAX_ROUNDS = 10;

export interface PendingToolCall {
  id: string;
  name: string;
  arguments: string;
  status: "pending" | "approved" | "rejected";
}

type Send = (event: Record<string, unknown>) => void;

function parseArguments(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Runs one tool. A failure becomes an answer the assistant can read. */
export async function runTool(name: string, rawArguments: string, ctx: ToolContext): Promise<string> {
  const tool = toolHandlers[name];
  if (!tool) return JSON.stringify({ error: `Unknown tool: ${name}` });
  const args = parseArguments(rawArguments);
  if (!args) return JSON.stringify({ error: "The tool arguments were not valid JSON" });
  try {
    return JSON.stringify((await tool.execute(args, ctx)) ?? null);
  } catch (error) {
    const { InputError } = await import("@/lib/errors");
    if (error instanceof InputError) return JSON.stringify({ error: error.message });
    console.error(`Tool ${name} failed:`, error);
    return JSON.stringify({ error: "The action failed" });
  }
}

/** Reads the model's streamed answer: its text and the tools it wants to use. */
async function readAnswer(res: Response, send: Send) {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  const calls = new Map<number, ToolCall>();
  let buffer = "";
  let content = "";

  const readLine = (line: string) => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    let delta;
    try {
      delta = JSON.parse(data).choices?.[0]?.delta;
    } catch {
      return;
    }
    if (delta?.content) {
      content += delta.content;
      send({ type: "token", content: delta.content });
    }
    for (const part of delta?.tool_calls ?? []) {
      const index = part.index ?? 0;
      const call = calls.get(index) ?? { id: "", type: "function" as const, function: { name: "", arguments: "" } };
      if (part.id) call.id = part.id;
      if (part.function?.name) call.function.name = part.function.name;
      if (part.function?.arguments) call.function.arguments += part.function.arguments;
      calls.set(index, call);
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = done ? "" : (lines.pop() ?? "");
    lines.forEach(readLine);
    if (done) break;
  }
  const toolCalls = [...calls.entries()].sort((a, b) => a[0] - b[0]).map(([, call]) => ({ ...call, id: call.id || crypto.randomUUID() }));
  return { content, toolCalls };
}

/**
 * Talks to the model until it has answered, or until it wants to change data.
 * Reading tools run at once. Tools that change data wait for the person's yes.
 */
export async function runAssistant(config: AIConfig, conversationId: string, ctx: ToolContext, send: Send) {
  const system = { role: "system" as const, content: await buildSystemPrompt(ctx.workspaceId) };

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const history = await buildConversationMessages(conversationId);
    const res = await callOpenRouter(config, [system, ...history], true);
    if (!res.ok || !res.body) {
      send({ type: "error", error: `The AI service answered with an error (${res.status})` });
      return;
    }

    const { content, toolCalls } = await readAnswer(res, send);
    if (toolCalls.length === 0) {
      const saved = content ? await saveMessage(conversationId, "assistant", { content }) : null;
      send({ type: "done", messageId: saved?.id ?? null });
      return;
    }

    const pending: PendingToolCall[] = toolCalls
      .filter((call) => toolHandlers[call.function.name]?.requiresConfirmation)
      .map((call) => ({ id: call.id, name: call.function.name, arguments: call.function.arguments, status: "pending" }));

    const saved = await saveMessage(conversationId, "assistant", {
      content: content || null,
      toolCalls,
      metadata: pending.length > 0 ? { pendingToolCalls: pending } : null,
    });

    for (const call of toolCalls) {
      if (pending.some((p) => p.id === call.id)) continue;
      send({ type: "tool_executing", name: call.function.name });
      await saveMessage(conversationId, "tool", {
        content: await runTool(call.function.name, call.function.arguments, ctx),
        toolCallId: call.id,
        toolName: call.function.name,
      });
    }

    if (pending.length > 0) {
      const first = pending[0];
      send({
        type: "tool_call_pending",
        messageId: saved.id,
        toolCallId: first.id,
        name: first.name,
        arguments: parseArguments(first.arguments) ?? {},
      });
      return;
    }
  }
  send({ type: "error", error: "The assistant needed too many steps. Please ask in smaller parts." });
}

/**
 * Records the person's answer for one waiting action. The row is locked, so
 * the same approval can never run the action twice.
 */
export async function answerPendingCall(conversationId: string, messageId: string, toolCallId: string, approved: boolean) {
  return db.transaction(async (tx) => {
    const [message] = await tx
      .select()
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.conversationId, conversationId)))
      .limit(1)
      .for("update");
    const calls = (message?.metadata as { pendingToolCalls?: PendingToolCall[] } | null)?.pendingToolCalls ?? [];
    const call = calls.find((c) => c.id === toolCallId);
    if (!call || call.status !== "pending") return null;

    const updated = calls.map((c) => (c.id === toolCallId ? { ...c, status: approved ? ("approved" as const) : ("rejected" as const) } : c));
    await tx.update(messages).set({ metadata: { pendingToolCalls: updated } }).where(eq(messages.id, messageId));
    return { call, next: updated.find((c) => c.status === "pending") ?? null };
  });
}

/** Sends events to the browser while `work` runs. */
export function eventStream(work: (send: Send) => Promise<void>) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let open = true;
      const write = (text: string) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`data: ${text}\n\n`));
        } catch {
          open = false; // the person closed the page
        }
      };
      try {
        await work((event) => write(JSON.stringify(event)));
      } catch (error) {
        console.error("Chat failed:", error);
        write(JSON.stringify({ type: "error", error: "The assistant could not finish. Please try again." }));
      }
      write("[DONE]");
      if (open) controller.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" },
  });
}

export { parseArguments };
