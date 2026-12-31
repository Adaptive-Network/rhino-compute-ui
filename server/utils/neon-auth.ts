import { type NeonAuthServerApiError, NEON_AUTH_SESSION_COOKIE_NAME, handleAuthProxyRequest, resolveNeonAuthLogging } from "@neon/auth/server";
import type { H3Event } from "h3";
import type { AuthSettings } from "./access";

/** Warnings and errors only. */
const log = resolveNeonAuthLogging({});

/**
 * Asks Neon Auth, and passes its cookies on to the browser. They are for the app's own address, because browsers don't
 * send cookies of another site along. A session is kept for five minutes in a signed cookie, so most requests stay here.
 */
// @lat: [[accounts#Accounts#Signing in]]
export async function askNeonAuth<T>(event: H3Event, { url, secret }: AuthSettings, path: string, body?: Record<string, unknown>) {
  const { origin } = getRequestURL(event);
  const request = new Request(`${origin}/api/auth/${path}`, {
    method: body ? "POST" : "GET",
    // Neon only accepts requests from the addresses in its list of trusted domains.
    headers: { origin, cookie: getHeader(event, "cookie") ?? "", "user-agent": getHeader(event, "user-agent") ?? "", ...(body && { "content-type": "application/json" }) },
    body: body && JSON.stringify(body),
  });
  const response = await handleAuthProxyRequest({ request, path, baseUrl: url, cookieSecret: secret, log });
  for (const cookie of response.headers.getSetCookie()) appendResponseHeader(event, "set-cookie", cookie);
  const data = await response.json().catch(() => null);
  if (response.ok) return data as T;
  const { message, code } = (data ?? {}) as Partial<NeonAuthServerApiError>;
  throw createError({ statusCode: response.status >= 500 ? 502 : response.status, statusMessage: message ?? "Neon Auth didn't answer", data: { code } });
}

export async function readSession(event: H3Event, settings: AuthSettings) {
  if (!getCookie(event, NEON_AUTH_SESSION_COOKIE_NAME)) return null;
  const session = await askNeonAuth<{ user: { id: string; email: string; emailVerified: boolean } | null } | null>(event, settings, "get-session");
  return session?.user ?? null;
}
