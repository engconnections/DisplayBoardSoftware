let jwksCache = { keys: null, fetchedAt: 0 };

function b64urlToBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

function decodeJson(part) {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(part)));
}

// Cloudflare's public keys, cached for an hour. Refetch on demand only if a
// token names a key we don't have, and no more than once a minute.
async function getKeys(env, forceRefresh = false) {
  const age = Date.now() - jwksCache.fetchedAt;
  if (jwksCache.keys && !(forceRefresh && age > 60_000) && age < 3_600_000) {
    return jwksCache.keys;
  }
  const res = await fetch(`${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error("Could not load Access keys");
  const { keys } = await res.json();
  jwksCache = { keys, fetchedAt: Date.now() };
  return keys;
}

async function verifyAccessJwt(request, env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  try {
    const header = decodeJson(parts[0]);
    const payload = decodeJson(parts[1]);
    if (header.alg !== "RS256") return null;

    let jwk = (await getKeys(env)).find((k) => k.kid === header.kid);
    if (!jwk) jwk = (await getKeys(env, true)).find((k) => k.kid === header.kid);
    if (!jwk) return null;

    const key = await crypto.subtle.importKey(
      "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
    );
    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5", key,
      b64urlToBytes(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    );
    if (!valid) return null;

    const now = Math.floor(Date.now() / 1000);
    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audiences.includes(env.ACCESS_AUD)) return null;
    if (payload.iss !== env.ACCESS_TEAM_DOMAIN) return null;
    if (typeof payload.exp !== "number" || payload.exp < now) return null;
    if (payload.nbf && payload.nbf > now) return null;
    if (!payload.email) return null;

    return { email: payload.email };
  } catch {
    return null; // any parsing or crypto failure means "not authenticated"
  }
}

// Used in front of every admin route
export async function requireAdmin(request, env) {
  // Local development only: set DEV_BYPASS_EMAIL in .dev.vars, never anywhere else
  if (env.DEV_BYPASS_EMAIL) return { email: env.DEV_BYPASS_EMAIL };
  return verifyAccessJwt(request, env);
}