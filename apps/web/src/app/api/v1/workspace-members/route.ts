import { handler } from "@/lib/handler";
import { NextRequest } from "next/server";
import { getAuthContext, unauthorized, requireSignedInAdmin, success, badRequest } from "@/lib/api-utils";
import { listMembers, addMemberByEmail } from "@/services/workspace";

export const GET = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const members = await listMembers(ctx.workspaceId);
  return success(members);
});

export const POST = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const adminCheck = requireSignedInAdmin(ctx);
  if (adminCheck) return adminCheck;

  const body = await req.json();
  const { email, role } = body;

  if (typeof email !== "string" || !email.trim()) return badRequest("email is required");
  if (role !== undefined && role !== "admin" && role !== "member") {
    return badRequest("role must be 'admin' or 'member'");
  }

  const member = await addMemberByEmail(
    ctx.workspaceId,
    email,
    role ?? "member"
  );
  return success(member, 201);
});
