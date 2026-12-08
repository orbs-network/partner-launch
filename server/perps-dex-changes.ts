import { createHash } from "node:crypto";
import { fetchRead } from "../src/lib/fetch-read.js";
import { readBoundedText } from "./bounded-json.js";

const changelogUrl = "https://raw.githubusercontent.com/orbs-network/perpetual-hub-frontend/main/docs/changelog.md";

export async function fetchPerpsDexChanges() {
  const response = await fetchRead(changelogUrl, { redirect: "error" });
  if (!response.ok) throw new Error("Could not load the Perps frontend changelog.");
  const markdown = await readBoundedText(response, 2 * 1024 * 1024);
  const lines = markdown.split(/\r?\n/);
  const header = lines.findIndex(line => /^\|\s*Date\s*\|\s*Change\s*\|\s*Invariant and coverage\s*\|\s*$/i.test(line));
  if (header < 0 || !/^\|(?:\s*:?-{3,}:?\s*\|){3}\s*$/.test(lines[header + 1] ?? ""))
    throw new Error("Unrecognized Perps changelog table.");

  const changes = [];
  for (const line of lines.slice(header + 2)) {
    if (!line.startsWith("|")) break;
    const row = /^\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*((?:\\\||[^|])+?)\s*\|\s*(.+?)\s*\|\s*$/.exec(line);
    if (!row) throw new Error("Invalid Perps changelog entry.");
    const [, date, rawTitle, description] = row;
    const timestamp = Date.parse(date);
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date)
      throw new Error("Invalid Perps changelog date.");
    const title = rawTitle.replaceAll("\\|", "|");
    if (title === "a") continue;
    const id = createHash("sha256").update(line).digest("hex");
    changes.push({ id, date, title, description: description.replaceAll("\\|", "|") });
  }
  return changes.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
}
