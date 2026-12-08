export const centerSessionCookie = "haberry_center_session";
export const centerResetCookie = "haberry_center_reset";

export async function centerAdminRequest(
  path: string,
  options?: RequestInit,
  timeoutMs = 15_000
) {
  const origin = process.env.HABERRY_API_URL ?? "http://127.0.0.1:5000";
  return fetch(`${origin}/v1/center-admin/${path}`, {
    ...options,
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
}
