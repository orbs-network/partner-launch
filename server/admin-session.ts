import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createRemoteJWKSet, errors, jwtVerify, SignJWT } from "jose";
import { ADMIN_GOOGLE_CLIENT_ID, ADMIN_GOOGLE_DOMAIN } from "../src/config/admin-google.js";

const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const nonceCookie = "portal_google_nonce";
const sessionCookie = "portal_google_admin";
const lifetime = 7 * 24 * 60 * 60;
const randomToken = () => randomBytes(32).toString("hex");
const sessionIssuer = "partner-portal-admin";
// Previously issued tokens required a live database row and may have been revoked.
const sessionType = "admin-session-v2+jwt";

function isWorkspaceEmail(email: unknown): email is string {
  if (typeof email !== "string") return false;
  const [local, domain, extra] = email.split("@");
  return !!local && domain === ADMIN_GOOGLE_DOMAIN && extra === undefined;
}

export class AdminServiceError extends Error {
  constructor(readonly reason: "signing_key" | "google_keys_timeout" | "google_keys_unavailable") { super(reason); }
}

function sessionKey() {
  const key = process.env.ADMIN_SESSION_SIGNING_KEY;
  if (!key || !/^[0-9a-f]{64}$/i.test(key)) throw new AdminServiceError("signing_key");
  return Buffer.from(key, "hex");
}

function readCookie(request: IncomingMessage, name: string) {
  const entry = request.headers.cookie?.split(";").map(part => part.trim()).find(part => part.startsWith(name + "="));
  const value = entry?.slice(name.length + 1);
  if (name === nonceCookie) return value && /^[0-9a-f]{64}$/.test(value) ? value : undefined;
  return value && value.length <= 3072 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(value) ? value : undefined;
}
function cookie(name: string, value: string, seconds: number, origin: string) {
  return `${name}=${value}; Path=/api/admin-requests; HttpOnly; SameSite=Strict; Max-Age=${seconds}${origin.startsWith("https://") ? "; Secure" : ""}`;
}
export function signInChallenge(request: IncomingMessage, response: ServerResponse, origin: string) {
  const nonce = readCookie(request, nonceCookie) ?? randomToken();
  response.setHeader("Set-Cookie", cookie(nonceCookie, nonce, 600, origin));
  return { email: null, nonce };
}
export class AdminLoginError extends Error {}

export async function verifyGoogleAdmin(credential: unknown, nonce: string | undefined) {
  if (typeof credential !== "string" || !nonce) throw new AdminLoginError("Your sign-in expired. Try again.");
  const claims = await jwtVerify(credential, keys, {
    algorithms: ["RS256"], audience: ADMIN_GOOGLE_CLIENT_ID,
    issuer: ["accounts.google.com", "https://accounts.google.com"], requiredClaims: ["sub", "exp", "iat", "nonce"],
  }).then(result => result.payload).catch(error => {
    if (error instanceof errors.JOSEError && [errors.JWKSNoMatchingKey.code, errors.JWTClaimValidationFailed.code, errors.JWTExpired.code, errors.JWSInvalid.code, errors.JWTInvalid.code, errors.JWSSignatureVerificationFailed.code, errors.JOSEAlgNotAllowed.code].includes(error.code))
      throw new AdminLoginError("Google sign-in could not be verified. Try again.");
    throw new AdminServiceError(error instanceof errors.JWKSTimeout ? "google_keys_timeout" : "google_keys_unavailable");
  });
  if (claims.nonce !== nonce) throw new AdminLoginError("Your sign-in expired. Try again.");
  const email = typeof claims.email === "string" ? claims.email.toLowerCase() : "";
  if (!claims.sub || claims.email_verified !== true || claims.hd !== ADMIN_GOOGLE_DOMAIN || !isWorkspaceEmail(email))
    throw new AdminLoginError("Sign in with your Orbs Google Workspace account.");
  return { email, subject: claims.sub };
}
export async function createGoogleAdminSession(request: IncomingMessage, response: ServerResponse, origin: string, credential: unknown) {
  const identity = await verifyGoogleAdmin(credential, readCookie(request, nonceCookie));
  const expiration = Math.floor(Date.now() / 1000) + lifetime;
  const token = await new SignJWT({ email: identity.email })
    .setProtectedHeader({ alg: "HS256", typ: sessionType })
    .setJti(randomToken()).setIssuer(sessionIssuer).setAudience(origin).setSubject(identity.subject)
    .setIssuedAt().setExpirationTime(expiration)
    .sign(sessionKey());
  response.setHeader("Set-Cookie", [cookie(sessionCookie, token, lifetime, origin), cookie(nonceCookie, "", 0, origin)]);
  return { email: identity.email, expiresAt: expiration * 1000 };
}

export async function readAdminSession(request: IncomingMessage, origin: string) {
  const token = readCookie(request, sessionCookie);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionKey(), {
      algorithms: ["HS256"], typ: sessionType, issuer: sessionIssuer, audience: origin,
      requiredClaims: ["sub", "email", "iat", "exp"], maxTokenAge: lifetime,
    });
    return isWorkspaceEmail(payload.email) && typeof payload.exp === "number"
      ? { email: payload.email, expiresAt: payload.exp * 1000 } : null;
  } catch (error) {
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}

export function endAdminSession(response: ServerResponse, origin: string): void {
  response.setHeader("Set-Cookie", [cookie(sessionCookie, "", 0, origin), cookie(nonceCookie, "", 0, origin)]);
}
