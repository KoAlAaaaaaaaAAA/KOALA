export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export async function apiJson<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(url, {
    ...options,
    cache: "no-store",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  const text = await response.text();
  let data: unknown = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new ApiError("Serwer zwrócił nieprawidłową odpowiedź.", response.status);
    }
  }

  if (!response.ok) {
    const error = data as { message?: string | string[]; code?: string } | null;
    const message = error?.message;

    throw new ApiError(
      Array.isArray(message)
        ? message.join(" ")
        : message || `Błąd żądania (HTTP ${response.status}).`,
      response.status,
      typeof error?.code === "string" ? error.code : undefined,
    );
  }

  return data as T;
}

export async function apiFormData<T>(
  url: string,
  formData: FormData,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(url, {
    ...options,
    method: options.method ?? "POST",
    cache: "no-store",
    credentials: "same-origin",
    body: formData,
  });

  const text = await response.text();
  let data: unknown = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new ApiError(
        "Serwer zwrócił nieprawidłową odpowiedź.",
        response.status,
      );
    }
  }

  if (!response.ok) {
    const error = data as { message?: string | string[]; code?: string } | null;
    const message = error?.message;

    throw new ApiError(
      Array.isArray(message)
        ? message.join(" ")
        : message || `Błąd żądania (HTTP ${response.status}).`,
      response.status,
      typeof error?.code === "string" ? error.code : undefined,
    );
  }

  return data as T;
}