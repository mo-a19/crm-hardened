import { handler } from "@/lib/handler";
import { NextRequest } from "next/server";
import { getAuthContext, unauthorized, success } from "@/lib/api-utils";
import { markAllAsRead } from "@/services/notifications";

export const POST = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  await markAllAsRead(ctx.workspaceId, ctx.userId);
  return success({ ok: true });
});
