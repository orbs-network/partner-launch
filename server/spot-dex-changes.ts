import { XMLParser, XMLValidator } from "fast-xml-parser";
import { SPOT_COMMITS_URL } from "../src/config/links.js";
import { fetchRead } from "../src/lib/fetch-read.js";
import { readBoundedText } from "./bounded-json.js";

export async function fetchSpotDexChanges() {
  const response = await fetchRead(`${SPOT_COMMITS_URL}.atom`, { redirect: "error" });
  if (!response.ok) throw new Error("Could not load Spot commits.");
  const xml = await readBoundedText(response, 512 * 1024);
  if (XMLValidator.validate(xml) !== true) throw new Error("Invalid Spot commit feed.");
  const parser = new XMLParser({ parseTagValue: false, isArray: (_name, path) => path === "feed.entry" });
  const entries: unknown = parser.parse(xml)?.feed?.entry;
  if (!Array.isArray(entries)) return [];
  const changes = [];
  for (const entry of entries) {
    const id = typeof entry?.id === "string" && /Commit\/([0-9a-f]{40})$/i.exec(entry.id)?.[1];
    const title = typeof entry?.title === "string" && entry.title.trim();
    const timestamp = typeof entry?.updated === "string" ? Date.parse(entry.updated) : NaN;
    if (!id || !title || !Number.isFinite(timestamp)) throw new Error("Invalid Spot commit.");
    if (title === "a") continue;
    changes.push({ id, title, description: "", date: new Date(timestamp).toISOString().slice(0, 10) });
    if (changes.length === 8) break;
  }
  return changes;
}
