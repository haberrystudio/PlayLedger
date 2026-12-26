export const sessionCookie = "haberry_platform_session";
export const centerSessionCookie = "haberry_center_session";
export const centerResetCookie = "haberry_center_reset";
export const centerGoogleOnboardingCookie = "haberry_center_google_onboarding";

export function getApiOrigin() {
  return process.env.HABERRY_API_URL ?? "http://127.0.0.1:5000";
}

export async function centerAdminRequest(
  path: string,
  options?: RequestInit,
  timeoutMs = 15_000,
) {
  return fetch(`${getApiOrigin()}/v1/center-admin/${path}`, {
    ...options,
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export async function superAdminRequest(
  path: string,
  options?: RequestInit,
  timeoutMs = 10_000,
) {
  return fetch(`${getApiOrigin()}/v1/super-admin/${path}`, {
    ...options,
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export async function extractApiError(res: Response, fallback: string): Promise<string> {
  const err = await res.json().catch(() => ({ message: fallback }));
  const msg = Array.isArray(err?.message) ? err.message.join(", ") : err?.message;
  return msg || fallback;
}

export async function parseJsonOrThrow<T = any>(res: Response, fallback: string): Promise<T> {
  if (!res.ok) {
    throw new Error(await extractApiError(res, fallback));
  }
  return (await res.json()) as T;
}

export function authJsonHeaders(token?: string): HeadersInit {
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}
