import { NextRequest, NextResponse } from "next/server";
import { forwardToNest } from "@/lib/koala-server";

type Context = { params: Promise<{ path?: string[] }> };

const COOKIE_NAME = "koala_access_token";

async function handle(request: NextRequest, context: Context) {
  const { path = [] } = await context.params;
  const method = request.method;
  const safeId = (value: string) => /^[A-Za-z0-9_-]{1,80}$/.test(value);

  const isCategories =
    path.length === 1 && path[0] === "categories" && method === "GET";

  const allowed =
    isCategories ||
    (path.length === 0 && ["GET", "POST"].includes(method)) ||
    (path.length === 1 &&
      safeId(path[0]) &&
      ["GET", "PATCH", "DELETE"].includes(method));

  if (!allowed) {
    return NextResponse.json(
      { message: "Nieobsługiwana operacja." },
      { status: 404 },
    );
  }

  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json(
      { message: "Zaloguj się, aby uzyskać dostęp do zadań." },
      { status: 401 },
    );
  }

  const query = request.nextUrl.search;
  const backendPath = `/tasks${path.length ? `/${path.join("/")}` : ""}${query}`;
  return forwardToNest(request, backendPath, token, COOKIE_NAME);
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

export async function DELETE(request: NextRequest, context: Context) {
  return handle(request, context);
}
