import { getAuthStore, type AuthStore } from "./auth/database.ts";
import { isSameOrigin, readSessionToken } from "./auth/http.ts";

export async function requireAdmin(request: Request, store: () => AuthStore = getAuthStore): Promise<Response | null> {
  const token = readSessionToken(request);
  const user = token ? await store().findSession(token) : null;
  const status = !user ? 401 : user.role !== "admin" || !isSameOrigin(request) ? 403 : null;
  if (!status) return null;
  return Response.json({ error: status === 401 ? "Sign in as an administrator to edit the map." : "Administrator access from FanMap is required." }, {
    status,
    headers: { "Cache-Control": "no-store", Vary: "Cookie" },
  });
}
