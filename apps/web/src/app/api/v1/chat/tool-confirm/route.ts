import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { handler } from "@/lib/handler";
import { getAuthContext, unauthorized, badRequest } from "@/lib/api-utils";
import { getAIConfig, getConversation, saveMessage } from "@/services/ai-chat";
import { answerPendingCall, eventStream, parseArguments, runAssistant, runTool } from "@/services/ai-stream";
import { db } from "@/db";
import { conversations } from "@/db/schema";

export const maxDuration = 60;

export const POST = handler(async (req: NextRequest) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const { conversationId, messageId, toolCallId, approved } = await req.json();
  if ([conversationId, messageId, toolCallId].some((v) => typeof v !== "string") || typeof approved !== "boolean") {
    return badRequest("conversationId, messageId, toolCallId and approved are required");
  }

  const conversation = await getConversation(conversationId, ctx.userId, ctx.workspaceId);
  if (!conversation) return badRequest("Conversation not found");

  const config = await getAIConfig(ctx.workspaceId);
  if (!config) return badRequest("AI is not set up");

  const answer = await answerPendingCall(conversationId, messageId, toolCallId, approved);
  if (!answer) return badRequest("This action was already answered");

  const toolCtx = { workspaceId: ctx.workspaceId, userId: ctx.userId };
  await saveMessage(conversationId, "tool", {
    content: approved
      ? await runTool(answer.call.name, answer.call.arguments, toolCtx)
      : JSON.stringify({ rejected: true, message: "The user said no to this action." }),
    toolCallId,
    toolName: answer.call.name,
  });
  await db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, conversationId));

  return eventStream(async (send) => {
    if (answer.next) {
      // The assistant asked for several changes. Ask about the next one first.
      send({
        type: "tool_call_pending",
        messageId,
        toolCallId: answer.next.id,
        name: answer.next.name,
        arguments: parseArguments(answer.next.arguments) ?? {},
      });
      return;
    }
    await runAssistant(config, conversationId, toolCtx, send);
  });
});
