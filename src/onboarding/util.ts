// Small helpers shared by the readers.

/** YYYY-MM-DD for a date string in any common mail or export format, or undefined. */
export function parseDateLoose(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const s = value.trim().slice(0, 100);
  if (s === "") return undefined;
  let ms = Date.parse(s);
  if (Number.isNaN(ms)) {
    // LinkedIn: "2026-12-01 10:15:42 UTC".
    ms = Date.parse(s.replace(/ UTC$/, "Z").replace(" ", "T"));
  }
  if (Number.isNaN(ms)) return undefined;
  const d = new Date(ms);
  const year = d.getUTCFullYear();
  if (year < 1971 || year > 2100) return undefined;
  return d.toISOString().slice(0, 10);
}

/** The lower-case address in a From header: "Name <addr>", "<addr>" or a bare "addr". Empty string if none. */
export function extractAddress(from: string): string {
  const s = from.slice(0, 2000);
  const close = s.lastIndexOf(">");
  const open = close >= 0 ? s.lastIndexOf("<", close) : -1;
  let addr: string;
  if (open >= 0 && close > open) {
    addr = s.slice(open + 1, close);
  } else {
    addr = s.split(/[\s,;]+/).find((p) => p.includes("@")) ?? "";
  }
  addr = addr.trim().replace(/^mailto:/i, "").replace(/^["'(]+|["')]+$/g, "");
  return addr.includes("@") ? addr.toLowerCase() : "";
}

/** A set of the person's own addresses, lower-cased and trimmed. */
export function addressSet(me: string[]): Set<string> {
  const out = new Set<string>();
  for (const m of me) {
    if (typeof m !== "string") continue;
    const a = extractAddress(m) || m.trim().toLowerCase();
    if (a) out.add(a);
  }
  return out;
}

/** A safe id fragment: letters, digits, "_" and "-", at most 64 characters. */
export function safeIdPart(value: unknown): string {
  const s = typeof value === "string" || typeof value === "number" ? String(value) : "";
  return s.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
}

/** Compare people's names: case-insensitive, whitespace squeezed, Unicode NFC. */
export function sameName(a: string, b: string): boolean {
  const norm = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  const na = norm(a);
  return na !== "" && na === norm(b);
}
