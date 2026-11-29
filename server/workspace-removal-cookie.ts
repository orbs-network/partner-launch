import type { IncomingMessage, ServerResponse } from "node:http";
import { servingOrigin } from "./request-origin.js";

const path = "/api/cancel-partnership";

export function setRemovalCookie(req: IncomingMessage, res: ServerResponse, id: string, token: string) {
  const secure = servingOrigin(req)?.startsWith("https:") ? "; Secure" : "";
  const existing = res.getHeader?.("Set-Cookie");
  const cookie = `portal_remove_${id}=${token}; Path=${path}; HttpOnly; SameSite=Strict; Max-Age=${token ? 31536000 : 0}${secure}`;
  res.setHeader("Set-Cookie", existing ? [...(Array.isArray(existing) ? existing : [String(existing)]), cookie] : cookie);
}

export function removalToken(req: IncomingMessage, id: string) {
  const prefix = `portal_remove_${id}=`;
  const token = req.headers.cookie?.split(";").map(value => value.trim()).find(value => value.startsWith(prefix))?.slice(prefix.length);
  return token && /^[a-f\d]{64}$/i.test(token) ? token : undefined;
}
