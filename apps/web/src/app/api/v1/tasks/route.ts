import { handler, wholeNumber } from "@/lib/handler";
import { NextRequest } from "next/server";
import { getAuthContext, unauthorized, badRequest, success } from "@/lib/api-utils";
import { listTasks, createTask } from "@/services/tasks";

/** GET /api/v1/tasks — All tasks for current user in active workspace */
export const GET = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const { searchParams } = new URL(req.url);
  const showCompleted = searchParams.get("showCompleted") === "true";
  const limit = wholeNumber(searchParams.get("limit"), 50, 1, 200);
  const offset = wholeNumber(searchParams.get("offset"), 0, 0);

  const result = await listTasks(ctx.workspaceId, ctx.userId, { showCompleted, limit, offset });

  return success({
    tasks: result.tasks,
    pagination: { limit, offset, total: result.total },
  });
});

/** POST /api/v1/tasks — Create task */
export const POST = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  if (!body.content) return badRequest("content is required");

  const task = await createTask(body.content as string, ctx.userId, ctx.workspaceId, {
    deadline: body.deadline as string | undefined,
    recordIds: body.recordIds as string[] | undefined,
    assigneeIds: body.assigneeIds as string[] | undefined,
  });

  return success(task, 201);
});
