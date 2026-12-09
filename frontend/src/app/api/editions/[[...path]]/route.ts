import { NextRequest, NextResponse } from "next/server";
import { forwardToNest } from "@/lib/koala-server";

type Context = { params: Promise<{ path?: string[] }> };

const COOKIE_NAME = "koala_access_token";

async function handle(request: NextRequest, context: Context) {
  const { path = [] } = await context.params;
  const method = request.method;
  const safeId = (value: string) => /^[A-Za-z0-9_-]{1,80}$/.test(value);

  const isPublicActive =
    path.length === 1 && path[0] === "active" && method === "GET";

  const allowed =
    isPublicActive ||
    (path.length === 0 && ["GET", "POST"].includes(method)) ||
    (path.length === 1 &&
      safeId(path[0]) &&
      ["GET", "PATCH", "DELETE"].includes(method)) ||
    (path.length === 2 &&
      safeId(path[0]) &&
      ["activate", "finish"].includes(path[1]) &&
      method === "POST");

  if (!allowed) {
    return NextResponse.json(
      { message: "Nieobsługiwana operacja." },
      { status: 404 },
    );
  }

  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!isPublicActive && !token) {
    return NextResponse.json(
      { message: "Zaloguj się jako organizator lub administrator." },
      { status: 401 },
    );
  }

  const query = request.nextUrl.search;
  const backendPath = `/editions${path.length ? `/${path.join("/")}` : ""}${query}`;
  return forwardToNest(
    request,
    backendPath,
    token,
    token ? COOKIE_NAME : undefined,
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

export async function DELETE(request: NextRequest, context: Context) {
  return handle(request, context);
}
