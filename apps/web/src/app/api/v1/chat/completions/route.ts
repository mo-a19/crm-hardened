import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { handler } from "@/lib/handler";
import { getAuthContext, unauthorized, badRequest } from "@/lib/api-utils";
import { generateTitle, getAIConfig, getConversation, saveMessage, updateConversation } from "@/services/ai-chat";
import { eventStream, runAssistant } from "@/services/ai-stream";
import { db } from "@/db";
import { conversations, messages } from "@/db/schema";

export const maxDuration = 60;

export const POST = handler(async (req: NextRequest) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const { conversationId, message } = await req.json();
  if (typeof conversationId !== "string" || typeof message !== "string" || !message.trim()) {
    return badRequest("conversationId and message are required");
  }

  const conversation = await getConversation(conversationId, ctx.userId, ctx.workspaceId);
  if (!conversation) return badRequest("Conversation not found");

  const config = await getAIConfig(ctx.workspaceId);
  if (!config) return badRequest("AI is not set up yet. An admin can add an OpenRouter key in Settings, AI Agent.");

  const [earlier] = await db
    .select({ id: messages.id })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .limit(1);

  await saveMessage(conversationId, "user", { content: message.trim() });
  await db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, conversationId));

  return eventStream(async (send) => {
    const title = earlier ? null : generateTitle(config.apiKey, config.model, message.trim());
    await runAssistant(config, conversationId, { workspaceId: ctx.workspaceId, userId: ctx.userId }, send);
    if (title) await updateConversation(conversationId, ctx.userId, ctx.workspaceId, { title: await title });
  });
});
