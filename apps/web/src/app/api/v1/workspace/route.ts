import { handler } from "@/lib/handler";
import { NextRequest } from "next/server";
import { getAuthContext, unauthorized, requireAdmin, success, badRequest } from "@/lib/api-utils";
import { getWorkspace, renameWorkspace } from "@/services/workspace";

export const GET = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const workspace = await getWorkspace(ctx.workspaceId);
  return success(workspace);
});

export const PATCH = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const adminCheck = requireAdmin(ctx);
  if (adminCheck) return adminCheck;

  const body = await req.json();
  if (typeof body?.name !== "string" || !body.name.trim()) return badRequest("name is required");
  const updated = await renameWorkspace(ctx.workspaceId, body.name.trim());
  return success(updated);
});
