export type PastedArticleLink = { url: string; label?: string };

/**
 * Parses copied artist link sheets such as:
 *
 * Music
 * Spotify: https://...
 * Social
 * Instagram: https://...
 * Music Videos
 * CHRIS ROCC (Official Video): https://...
 *
 * Headings are ignored; every labeled or unlabeled URL is preserved.
 */
export function parsePastedArticleLinks(value: string): PastedArticleLink[] {
  const results: PastedArticleLink[] = [];
  for (const rawLine of value.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const pipeParts = line.split("|");
    const explicitLabel = pipeParts.length > 1
      ? pipeParts.find(part => !/https?:\/\//i.test(part))?.trim() || ""
      : "";
    const matches = Array.from(line.matchAll(/https?:\/\/[^\s<>()|]+/gi));
    if (!matches.length) continue;
    for (const match of matches) {
      const url = match[0].replace(/[),.;!?]+$/, "");
      const before = line.slice(0, match.index ?? 0).trim().replace(/[|\-–—:]+$/, "").trim();
      const after = line.slice((match.index ?? 0) + match[0].length).trim().replace(/^[|\-–—:]+/, "").trim();
      const label = explicitLabel || before || after || undefined;
      results.push(label ? { url, label } : { url });
    }
  }
  return results;
}
