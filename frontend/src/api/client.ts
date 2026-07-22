import type { ApiErrorResponse } from "./types";

export class ApiError extends Error {
  status: number;
  errorName: string;
  detail: string;

  constructor(status: number, errorName: string, detail: string) {
    super(`${errorName}: ${detail}`);
    this.status = status;
    this.errorName = errorName;
    this.detail = detail;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

const BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${BASE_URL}${cleanPath}`;

  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    let errorName = "HttpError";
    let detail = `Request failed with status ${response.status}`;

    try {
      const errorJson = (await response.json()) as ApiErrorResponse;
      if (errorJson && typeof errorJson === "object") {
        errorName = errorJson.error || errorName;
        detail = errorJson.detail || detail;
      }
    } catch {
      // Fail back to defaults if response body is not JSON
    }

    throw new ApiError(response.status, errorName, detail);
  }

  return response.json() as Promise<T>;
}
