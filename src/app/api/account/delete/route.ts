import { createRemoteJWKSet, jwtVerify } from "jose";

/**
 * POST /api/account/delete — permanently delete the caller's Supabase user.
 *
 * The caller's access token is verified against the project JWKS (same as
 * /api/me); only then is the Supabase Admin API called with the server-only
 * SUPABASE_SECRET_KEY. That key is read exclusively from the server
 * environment — never from NEXT_PUBLIC_*, never shipped to the browser.
 *
 * If SUPABASE_SECRET_KEY is not set on the deployment, returns 503 so the
 * UI can tell the user deletion isn't configured.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SUPABASE_URL = (
  process.env.SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://xfvhvdedxnrikolakdle.supabase.co"
).replace(/\/$/, "");

const JWKS_URL =
  process.env.SUPABASE_JWKS_URL || `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`;

const jwks = createRemoteJWKSet(new URL(JWKS_URL));

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) {
    return Response.json({ error: "missing_token" }, { status: 401 });
  }

  let userId: string;
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: `${SUPABASE_URL}/auth/v1`,
    });
    if (typeof payload.sub !== "string" || !payload.sub) throw new Error("no sub");
    userId = payload.sub;
  } catch {
    return Response.json({ error: "invalid_token" }, { status: 401 });
  }

  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) {
    return Response.json(
      {
        error: "not_configured",
        hint: "Account deletion isn't enabled on this deployment yet (server SUPABASE_SECRET_KEY is not set).",
      },
      { status: 503 },
    );
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
      method: "DELETE",
      headers: {
        apikey: secret,
        Authorization: `Bearer ${secret}`,
      },
    });
    if (!res.ok) {
      return Response.json(
        { error: "delete_failed", status: res.status },
        { status: 502 },
      );
    }
  } catch {
    return Response.json({ error: "delete_failed" }, { status: 502 });
  }

  return Response.json({ ok: true });
}
