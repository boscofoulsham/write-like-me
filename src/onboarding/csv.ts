// RFC 4180 CSV parser: quoted fields, doubled quotes, embedded newlines, CRLF, LF or CR line endings, a leading BOM.
// It never throws: an unterminated quote takes the rest of the input as the field. Linear time.

export function parseCsv(input: string): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const n = text.length;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let fieldStarted = false;
  let i = 0;
  while (i < n) {
    const c = text[i];
    if (c === '"' && !fieldStarted) {
      // Quoted field.
      fieldStarted = true;
      i++;
      for (;;) {
        const q = text.indexOf('"', i);
        if (q < 0) {
          field += text.slice(i);
          i = n;
          break;
        }
        field += text.slice(i, q);
        if (text[q + 1] === '"') {
          field += '"';
          i = q + 2;
        } else {
          i = q + 1;
          break;
        }
      }
      continue;
    }
    if (c === ",") {
      row.push(field);
      field = "";
      fieldStarted = false;
      i++;
      continue;
    }
    if (c === "\n" || c === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      fieldStarted = false;
      i += c === "\r" && text[i + 1] === "\n" ? 2 : 1;
      continue;
    }
    // Unquoted run up to the next special character. A stray quote inside an unquoted field is kept literally.
    let j = i + 1;
    while (j < n) {
      const d = text[j];
      if (d === "," || d === "\n" || d === "\r") break;
      j++;
    }
    field += text.slice(i, j);
    fieldStarted = true;
    i = j;
  }
  if (fieldStarted || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

/** Rows as records keyed by lower-case, trimmed header names. The first row is the header. */
export function csvRecords(input: string): Record<string, string>[] {
  const rows = parseCsv(input);
  const header = rows[0];
  if (!header) return [];
  const keys = header.map((h) => h.trim().toLowerCase());
  const out: Record<string, string>[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const rec: Record<string, string> = Object.create(null) as Record<string, string>;
    keys.forEach((k, idx) => {
      if (k !== "" && !(k in rec)) rec[k] = row[idx] ?? "";
    });
    out.push(rec);
  }
  return out;
}
