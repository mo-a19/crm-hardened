import { handler } from "@/lib/handler";
import { NextRequest } from "next/server";
import { getAuthContext, unauthorized, requireSignedInAdmin, notFound, badRequest, success } from "@/lib/api-utils";
import { updateMemberRole, removeMember } from "@/services/workspace";

export const PATCH = handler(async (
  req: NextRequest,
  { params }: { params: Promise<{ memberId: string }> }
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const adminCheck = requireSignedInAdmin(ctx);
  if (adminCheck) return adminCheck;

  const { memberId } = await params;
  const body = await req.json();
  const { role } = body;

  if (!role || !["admin", "member"].includes(role)) {
    return badRequest("role must be 'admin' or 'member'");
  }

  const updated = await updateMemberRole(ctx.workspaceId, memberId, role);
  if (!updated) return notFound("Member not found");

  return success(updated);
});

export const DELETE = handler(async (
  req: NextRequest,
  { params }: { params: Promise<{ memberId: string }> }
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const adminCheck = requireSignedInAdmin(ctx);
  if (adminCheck) return adminCheck;

  const { memberId } = await params;

  const removed = await removeMember(ctx.workspaceId, memberId);
  if (!removed) return notFound("Member not found");
  return success(removed);
});
