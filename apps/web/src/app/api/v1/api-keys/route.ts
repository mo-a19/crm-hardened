import { handler } from "@/lib/handler";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, unauthorized, badRequest, success, requireSignedInAdmin } from "@/lib/api-utils";
import { createApiKey, listApiKeys } from "@/services/api-keys";

/** GET /api/v1/api-keys — List all API keys for workspace */
export const GET = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const adminCheck = requireSignedInAdmin(ctx);
  if (adminCheck) return adminCheck;

  const keys = await listApiKeys(ctx.workspaceId);
  return success({ api_keys: keys });
});

/** POST /api/v1/api-keys — Create a new API key (admin only) */
export const POST = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const adminCheck = requireSignedInAdmin(ctx);
  if (adminCheck) return adminCheck;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  if (!body.name || typeof body.name !== "string") {
    return badRequest("name is required");
  }

  const scopes = body.scopes ?? ["*"];
  if (!Array.isArray(scopes) || scopes.length === 0 || scopes.some((s) => s !== "*" && s !== "read")) {
    return badRequest('scopes can only be "*" or "read"');
  }
  const expiresAt = body.expiresAt ? new Date(String(body.expiresAt)) : undefined;
  if (expiresAt && !(expiresAt.getTime() > Date.now())) {
    return badRequest("expiresAt must be a date in the future");
  }

  try {
    const result = await createApiKey(ctx.workspaceId, ctx.userId, {
      name: body.name,
      scopes,
      expiresAt,
    });

    return success(result, 201);
  } catch (err) {
    console.error("Failed to create API key:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to create API key" } },
      { status: 500 }
    );
  }
});
