import { NextRequest, NextResponse } from "next/server";

type Context = { params: Promise<{ path?: string[] }> };

const COOKIE_NAME = "koala_student_token";

function isAccountDeactivated(data: unknown): boolean {
  return (
    data !== null &&
    typeof data === "object" &&
    (data as Record<string, unknown>).code === "ACCOUNT_DEACTIVATED"
  );
}

async function handle(request: NextRequest, context: Context) {
  const { path = [] } = await context.params;
  const method = request.method;
  const safeId = (value: string) => /^[A-Za-z0-9_-]{1,80}$/.test(value);

  const origin = request.headers.get("origin");
  if (method !== "GET" && origin && origin !== request.nextUrl.origin) {
    return NextResponse.json(
      { message: "Nieprawidłowe źródło żądania." },
      { status: 403 },
    );
  }

  const allowed =
    (path.length === 0 && method === "GET") ||
    (path.length === 1 && safeId(path[0]) && method === "GET") ||
    (path.length === 2 &&
      safeId(path[0]) &&
      path[1] === "submissions" &&
      ["GET", "POST"].includes(method));

  if (!allowed) {
    return NextResponse.json(
      { message: "Nieobsługiwana operacja." },
      { status: 404 },
    );
  }

  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json(
      { message: "Zaloguj się jako uczeń." },
      { status: 401 },
    );
  }

  const base = process.env.BACKEND_API_URL?.replace(/\/$/, "");
  if (!base) {
    return NextResponse.json(
      { message: "Brak BACKEND_API_URL w pliku .env.local." },
      { status: 503 },
    );
  }

  const query = request.nextUrl.search;
  const backendPath = `/tasks${path.length ? `/${path.join("/")}` : ""}${query}`;
  const incomingContentType = request.headers.get("content-type");

  try {
    const body =
      method === "GET" ? undefined : await request.arrayBuffer();

    const response = await fetch(`${base}${backendPath}`, {
      method,
      headers: {
        ...(incomingContentType ? { "Content-Type": incomingContentType } : {}),
        Authorization: `Bearer ${token}`,
      },
      body,
      cache: "no-store",
    });

    if (response.status === 204) {
      return new NextResponse(null, {
        status: 204,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const raw = await response.text();
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      data = {
        message: response.ok ? "OK" : "Błąd odpowiedzi backendu.",
      };
    }

    const nextResponse = NextResponse.json(data, {
      status: response.status,
      headers: { "Cache-Control": "no-store" },
    });

    if (
      response.status === 401 ||
      (response.status === 403 && isAccountDeactivated(data))
    ) {
      nextResponse.cookies.delete(COOKIE_NAME);
    }

    return nextResponse;
  } catch {
    return NextResponse.json(
      { message: "Nie można połączyć się z backendem NestJS." },
      { status: 502 },
    );
  }
}

export async function GET(request: NextRequest, context: Context) {
  return handle(request, context);
}

export async function POST(request: NextRequest, context: Context) {
  return handle(request, context);
}
