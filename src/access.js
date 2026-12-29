import { createRemoteJWKSet, jwtVerify } from "jose";

// Only the operator's configured Access team can supply verification keys.
let cached;
export async function accessSubject(request, env) {
  const { ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: audience } = env;
  if (
    typeof team !== "string" ||
    !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team) ||
    typeof audience !== "string" ||
    !/^[a-f0-9]{64}$/.test(audience)
  )
    throw new Error("Confira ACCESS_TEAM_DOMAIN e ACCESS_AUD no Worker.");
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return null;
  const issuer = "https://" + team;
  if (cached?.issuer !== issuer) {
    cached = {
      issuer,
      keys: createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer)),
    };
  }
  try {
    const { payload } = await jwtVerify(token, cached.keys, {
      issuer,
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "sub"],
    });
    return payload.type === "app" &&
      typeof payload.sub === "string" &&
      payload.sub
      ? payload.sub
      : null;
  } catch (error) {
    // Authentication failures and JWKS outages both fail closed.
    if (
      ["ERR_JOSE_GENERIC", "ERR_JWKS_TIMEOUT", "ERR_JWKS_INVALID"].includes(
        error.code,
      ) ||
      error instanceof TypeError
    )
      throw error;
    return null;
  }
}
