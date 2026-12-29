import { createRemoteJWKSet, jwtVerify } from "jose";

/**
 * GET /api/me — who am I?
 *
 * Verifies the caller's Supabase access token (sent as
 * `Authorization: Bearer <token>`) against the project's public JWKS and
 * returns the token's subject + email. This is the server-side counterpart
 * to the client sign-in flow: no secret key needed, signatures are checked
 * against Supabase's published signing keys.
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

export async function GET(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) {
    return Response.json({ error: "missing_token" }, { status: 401 });
  }
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: `${SUPABASE_URL}/auth/v1`,
    });
    return Response.json({
      id: payload.sub,
      email: typeof payload.email === "string" ? payload.email : null,
    });
  } catch {
    return Response.json({ error: "invalid_token" }, { status: 401 });
  }
}
