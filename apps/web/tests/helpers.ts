import { NextRequest } from "next/server";
import { vi } from "vitest";
import { db } from "@/db";
import { users } from "@/db/schema";
import { addMemberByEmail, createWorkspace } from "@/services/workspace";

// The sign-in library has its own tests. Here the header "x-user" says who is signed in.
vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = headers.get("x-user");
        return id ? { user: { id } } : null;
      },
    },
  },
}));

export interface Person {
  id: string;
  email: string;
  workspaceId: string;
}

let count = 0;

export async function newUser() {
  const n = ++count;
  const email = `user${n}-${Date.now()}@example.com`;
  const [user] = await db.insert(users).values({ id: crypto.randomUUID(), name: `User ${n}`, email }).returning();
  return { id: user.id, email };
}

/** A company with one admin and one member. */
export async function newCompany(name: string) {
  const admin = await newUser();
  const member = await newUser();
  const workspace = await createWorkspace(name, admin.id);
  await addMemberByEmail(workspace.id, member.email);
  return {
    workspaceId: workspace.id,
    admin: { ...admin, workspaceId: workspace.id } as Person,
    member: { ...member, workspaceId: workspace.id } as Person,
  };
}

type Who = Person | { key: string } | null;
type Route = (req: NextRequest, extra: { params: Promise<any> }) => Promise<Response>;

/** Calls a route the way the browser or a program does. */
export async function call(
  route: unknown,
  who: Who,
  { method = "GET", body, params = {}, query = "" }: { method?: string; body?: unknown; params?: object; query?: string } = {},
) {
  const headers: Record<string, string> = {};
  if (who && "key" in who) headers.authorization = `Bearer ${who.key}`;
  else if (who) {
    headers["x-user"] = who.id;
    headers.cookie = `active-workspace-id=${who.workspaceId}`;
  }
  const req = new NextRequest(`http://localhost:3000/api${query}`, {
    method,
    headers,
    ...(body !== undefined && { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
  const res = await (route as Route)(req, { params: Promise.resolve(params) });
  const text = await res.text();
  const isJson = res.headers.get("content-type")?.includes("json");
  const json = isJson ? JSON.parse(text) : null;
  return { status: res.status, data: json?.data, error: json?.error?.message as string | undefined, text };
}
