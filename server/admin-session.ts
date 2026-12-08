import { requestDatabase } from "./request-database.js";
import { createHash, randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createRemoteJWKSet, errors, jwtVerify, SignJWT } from "jose";
import { ADMIN_GOOGLE_CLIENT_ID, ADMIN_GOOGLE_DOMAIN } from "../src/config/admin-google.js";

const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const nonceCookie = "portal_google_nonce";
const sessionCookie = "portal_google_admin";
const lifetime = 8 * 60 * 60;
const randomToken = () => randomBytes(32).toString("hex");
const sessionIssuer = "partner-portal-admin";
const sessionType = "admin-session+jwt";

function allowedAdmin(email: string) {
  return (process.env.PORTAL_ADMIN_EMAILS ?? "").split(",").some(entry => entry.trim().toLowerCase() === email);
}

function sessionHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function sessionKey() {
  const key = process.env.ADMIN_SESSION_SIGNING_KEY;
  if (!key || !/^[0-9a-f]{64}$/i.test(key)) throw new Error("Admin session signing is not configured.");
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
    if (error instanceof errors.JOSEError && !(error instanceof errors.JWKSTimeout))
      throw new AdminLoginError("Google sign-in could not be verified. Try again.");
    throw error;
  });
  if (claims.nonce !== nonce) throw new AdminLoginError("Your sign-in expired. Try again.");
  const email = typeof claims.email === "string" ? claims.email.toLowerCase() : "";
  const [local, domain, extra] = email.split("@");
  if (!claims.sub || claims.email_verified !== true || claims.hd !== ADMIN_GOOGLE_DOMAIN ||
    !local || domain !== ADMIN_GOOGLE_DOMAIN || extra !== undefined)
    throw new AdminLoginError("Sign in with your Orbs Google Workspace account.");
  if (!allowedAdmin(email)) throw new AdminLoginError("This account does not have portal admin access.");
  return { email, subject: claims.sub };
}
export async function createGoogleAdminSession(request: IncomingMessage, response: ServerResponse, origin: string, credential: unknown) {
  const identity = await verifyGoogleAdmin(credential, readCookie(request, nonceCookie));
  const token = await new SignJWT({ email: identity.email })
    .setProtectedHeader({ alg: "HS256", typ: sessionType })
    .setJti(randomToken()).setIssuer(sessionIssuer).setAudience(origin).setSubject(identity.subject)
    .setIssuedAt().setExpirationTime(Math.floor(Date.now() / 1000) + lifetime)
    .sign(sessionKey());
  const db = requestDatabase();
  await db.query("DELETE FROM admin_sessions WHERE expires_at <= now()");
  await db.query("INSERT INTO admin_sessions (token_hash, expires_at) VALUES ($1, now() + interval '8 hours')", [sessionHash(token)]);
  response.setHeader("Set-Cookie", [cookie(sessionCookie, token, lifetime, origin), cookie(nonceCookie, "", 0, origin)]);
  return { email: identity.email };
}

export async function adminEmail(request: IncomingMessage, origin: string) {
  const token = readCookie(request, sessionCookie);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionKey(), {
      algorithms: ["HS256"], typ: sessionType, issuer: sessionIssuer, audience: origin,
      requiredClaims: ["sub", "email", "iat", "exp"], maxTokenAge: lifetime,
    });
    if (typeof payload.email !== "string" || !allowedAdmin(payload.email)) return null;
    const session = await requestDatabase().query("SELECT 1 FROM admin_sessions WHERE token_hash = $1 AND expires_at > now()", [sessionHash(token)]);
    return session.rowCount ? payload.email : null;
  } catch (error) {
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}

export async function endAdminSession(request: IncomingMessage, response: ServerResponse, origin: string) {
  const token = readCookie(request, sessionCookie);
  if (token) await requestDatabase().query("DELETE FROM admin_sessions WHERE token_hash = $1", [sessionHash(token)]);
  response.setHeader("Set-Cookie", [cookie(sessionCookie, "", 0, origin), cookie(nonceCookie, "", 0, origin)]);
}
