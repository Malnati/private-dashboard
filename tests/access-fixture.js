import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { randomBytes } from "node:crypto";

export const config = {
  PROVIDER_NAME: "Equipe central",
  TOPIC_ORIGIN: "https://api.central.test",
  READER_ORIGIN: "https://reader.central.test",
  ACCESS_TEAM_DOMAIN: "example.cloudflareaccess.com",
  ACCESS_AUD: randomBytes(32).toString("hex"),
};
export const header = "Cf-Access-Jwt-Assertion";
const { publicKey, privateKey } = await generateKeyPair("RS256");
const kid = "test-key";
const issuer = "https://" + config.ACCESS_TEAM_DOMAIN;
const key = { ...(await exportJWK(publicKey)), kid, alg: "RS256" };
export const certs = (url) =>
  String(url) === issuer + "/cdn-cgi/access/certs"
    ? Response.json({ keys: [key] })
    : new Response(null, { status: 404 });

export function issue(overrides = {}, signingKey = privateKey) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    type: "app",
    iss: issuer,
    aud: [config.ACCESS_AUD],
    sub: "operator",
    email: "user@example.test",
    iat: now,
    nbf: now - 1,
    exp: now + 86400,
    ...overrides,
  })
    .setProtectedHeader({ alg: "RS256", kid })
    .sign(signingKey);
}
export const assertion = await issue();
