// Builds regex source from the word tables in this folder. Entries are regex source used as written (so an entry
// may hold "authori[sz]ed" or "coffees?"), except that a space outside a character class stands for one or more
// spaces or tabs.

/** One or more spaces or tabs: the gap between two words of a phrase. */
export const SP = String.raw`[ \t]+`;

/** The entry with each space outside a character class read as SP ("go to" is "go[ \t]+to"; "[ \t]?" is kept). */
function withGaps(entry: string): string {
  let out = "";
  let inClass = false;
  for (let i = 0; i < entry.length; i++) {
    const c = entry[i] as string;
    if (c === "\\") {
      out += c + (entry[i + 1] ?? "");
      i++;
      continue;
    }
    if (c === "[") inClass = true;
    else if (c === "]") inClass = false;
    out += c === " " && !inClass ? SP : c;
  }
  return out;
}

/** A non-capturing group of the entries, in table order: ["go to", "via"] is "(?:go[ \t]+to|via)". */
export function anyOf(entries: readonly string[]): string {
  return `(?:${entries.map(withGaps).join("|")})`;
}
