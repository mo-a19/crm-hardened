import { handler } from "@/lib/handler";
import { NextRequest } from "next/server";
import { getAuthContext, unauthorized, badRequest, success } from "@/lib/api-utils";
import { listLists, createList } from "@/services/lists";
import { getObjectBySlug } from "@/services/objects";

/** GET /api/v1/lists — List all lists in workspace */
export const GET = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const result = await listLists(ctx.workspaceId, ctx.userId);
  return success(result);
});

/** POST /api/v1/lists — Create a new list */
export const POST = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const body = await req.json();
  const { name, objectSlug, isPrivate } = body;

  if (typeof name !== "string" || !name.trim() || typeof objectSlug !== "string") {
    return badRequest("name and objectSlug are required");
  }

  const obj = await getObjectBySlug(ctx.workspaceId, objectSlug);
  if (!obj) return badRequest("Object not found");

  const list = await createList(obj.id, name.trim(), ctx.userId, isPrivate === true);
  return success(list, 201);
});
