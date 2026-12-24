import { dbErrorCode } from "@/lib/errors";
import { handler } from "@/lib/handler";
import { NextRequest } from "next/server";
import { getAuthContext, unauthorized, badRequest, success } from "@/lib/api-utils";
import { listObjects, createObject } from "@/services/objects";

export const GET = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const data = await listObjects(ctx.workspaceId);
  return success(data);
});

export const POST = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const body = await req.json();
  const { slug, singularName, pluralName, icon } = body;

  if (!slug || !singularName || !pluralName) {
    return badRequest("slug, singularName, and pluralName are required");
  }

  try {
    const obj = await createObject(ctx.workspaceId, { slug, singularName, pluralName, icon });
    return success(obj, 201);
  } catch (e: any) {
    if (dbErrorCode(e) === "23505") {
      return badRequest("An object with this slug already exists");
    }
    throw e;
  }
});
