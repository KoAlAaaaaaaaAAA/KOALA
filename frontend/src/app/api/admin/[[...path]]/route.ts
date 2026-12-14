import { NextRequest, NextResponse } from "next/server";
import { forwardToNest } from "@/lib/koala-server";

type Context = { params: Promise<{ path?: string[] }> };

const COOKIE_NAME = "koala_access_token";

async function handle(request: NextRequest, context: Context) {
  const { path = [] } = await context.params;
  const method = request.method;
  const safeId = (value: string) => /^[A-Za-z0-9_-]{1,80}$/.test(value);

  const allowed =
    (path.length === 1 &&
      ["categories", "editions", "schools", "teachers", "teams", "users"].includes(
        path[0],
      ) &&
      method === "GET") ||
    (path.length === 2 &&
      path[0] === "users" &&
      safeId(path[1]) &&
      method === "GET") ||
    (path.length === 3 &&
      path[0] === "users" &&
      safeId(path[1]) &&
      ["deactivate", "reactivate"].includes(path[2]) &&
      method === "POST") ||
    (path.length === 3 &&
      path[0] === "users" &&
      safeId(path[1]) &&
      path[2] === "roles" &&
      ["PATCH", "PUT"].includes(method));

  if (!allowed) {
    return NextResponse.json(
      { message: "Nieobsługiwana operacja." },
      { status: 404 },
    );
  }

  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json(
      { message: "Zaloguj się jako administrator." },
      { status: 401 },
    );
  }

  const query = request.nextUrl.search;
  return forwardToNest(
    request,
    `/admin/${path.join("/")}${query}`,
    token,
    COOKIE_NAME,
  );
}

export async function GET(request: NextRequest, context: Context) {
  return handle(request, context);
}

export async function POST(request: NextRequest, context: Context) {
  return handle(request, context);
}

export async function PATCH(request: NextRequest, context: Context) {
  return handle(request, context);
}

export async function PUT(request: NextRequest, context: Context) {
  return handle(request, context);
}
