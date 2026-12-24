import { listHasAttribute } from "@/services/ownership";
import { ATTRIBUTE_TYPES } from "@crm/shared";
import { handler } from "@/lib/handler";
import { NextRequest } from "next/server";
import { getAuthContext, unauthorized, badRequest, notFound, success } from "@/lib/api-utils";
import {
  getListAttributes,
  createListAttribute,
  updateListAttribute,
  deleteListAttribute,
  verifyListWorkspace,
} from "@/services/lists";

/** GET /api/v1/lists/[listId]/attributes */
export const GET = handler(async (
  req: NextRequest,
  { params }: { params: Promise<{ listId: string }> }
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const { listId } = await params;
  if (!(await verifyListWorkspace(listId, ctx.workspaceId, ctx.userId))) {
    return notFound("List not found");
  }

  const attrs = await getListAttributes(listId);
  return success(attrs);
});

/** POST /api/v1/lists/[listId]/attributes */
export const POST = handler(async (
  req: NextRequest,
  { params }: { params: Promise<{ listId: string }> }
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const { listId } = await params;
  if (!(await verifyListWorkspace(listId, ctx.workspaceId, ctx.userId))) {
    return notFound("List not found");
  }

  const body = await req.json();

  if (!body.slug || !body.title || !body.type) {
    return badRequest("slug, title, and type are required");
  }

  if (!ATTRIBUTE_TYPES.includes(body.type)) return badRequest("Unknown attribute type");

  const attr = await createListAttribute(listId, body);
  return success(attr, 201);
});

/** PATCH /api/v1/lists/[listId]/attributes — Update attribute (pass id in body) */
export const PATCH = handler(async (
  req: NextRequest,
  { params }: { params: Promise<{ listId: string }> }
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const { listId } = await params;
  if (!(await verifyListWorkspace(listId, ctx.workspaceId, ctx.userId))) {
    return notFound("List not found");
  }

  const body = await req.json();
  if (!body.id) return badRequest("id is required");

  if (!(await listHasAttribute(listId, String(body.id)))) return notFound("Attribute not found");
  const attr = await updateListAttribute(body.id, body);
  if (!attr) return notFound("Attribute not found");
  return success(attr);
});

/** DELETE /api/v1/lists/[listId]/attributes — Delete attribute (pass id in body) */
export const DELETE = handler(async (
  req: NextRequest,
  { params }: { params: Promise<{ listId: string }> }
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const { listId } = await params;
  if (!(await verifyListWorkspace(listId, ctx.workspaceId, ctx.userId))) {
    return notFound("List not found");
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return badRequest("id query param is required");

  if (!(await listHasAttribute(listId, id))) return notFound("Attribute not found");
  const attr = await deleteListAttribute(id);
  if (!attr) return notFound("Attribute not found");
  return success({ deleted: true });
});
