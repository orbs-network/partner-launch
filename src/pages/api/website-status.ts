import type { NextApiRequest, NextApiResponse } from "next";
import { isCorsOriginAllowed } from "../../../server/affiliate-availability";
import { validateDexUrl } from "@/lib/dex-url";

import { sharedSnapshot } from "../../../server/shared-snapshot";
import { allowAttempt } from "../../../server/setup-notification";

const cachedStatus = sharedSnapshot<boolean>(20_000);

export default async function websiteStatus(request: NextApiRequest, response: NextApiResponse) {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).end();
  }
  const { origin } = request.query;
  if (typeof origin !== "string" || validateDexUrl(origin, true) || new URL(origin).origin !== origin) {
    return response.status(400).json({ error: "Enter a valid website origin." });
  }
  if (!allowAttempt(request, "website-status", 30)) return response.status(429).json({ error: "Too many requests. Try again shortly." });
  try {
    const allowed = await cachedStatus(origin, () => isCorsOriginAllowed(origin));
    return response.status(200).json({ allowed });
  } catch {
    return response.status(503).json({ error: "Website approval could not be checked." });
  }
}
