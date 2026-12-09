// Curated British/American spelling pairs, [british, american]. Words where both spellings are valid in both
// varieties (program, license, practise) are left out on purpose.
const PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["colour", "color"], ["favour", "favor"], ["honour", "honor"], ["behaviour", "behavior"], ["neighbour", "neighbor"],
  ["labour", "labor"], ["humour", "humor"], ["flavour", "flavor"], ["rumour", "rumor"], ["harbour", "harbor"],
  ["centre", "center"], ["metre", "meter"], ["theatre", "theater"], ["fibre", "fiber"], ["litre", "liter"],
  ["organise", "organize"], ["realise", "realize"], ["recognise", "recognize"], ["apologise", "apologize"],
  ["analyse", "analyze"], ["prioritise", "prioritize"], ["summarise", "summarize"], ["specialise", "specialize"],
  ["emphasise", "emphasize"], ["minimise", "minimize"], ["maximise", "maximize"], ["optimise", "optimize"],
  ["customise", "customize"], ["finalise", "finalize"], ["authorise", "authorize"], ["criticise", "criticize"],
  ["memorise", "memorize"], ["utilise", "utilize"], ["familiarise", "familiarize"], ["standardise", "standardize"],
  ["organisation", "organization"], ["realisation", "realization"], ["cancelled", "canceled"],
  ["travelling", "traveling"], ["travelled", "traveled"], ["traveller", "traveler"], ["modelling", "modeling"],
  ["labelled", "labeled"], ["counsellor", "counselor"], ["fulfil", "fulfill"], ["enrol", "enroll"],
  ["defence", "defense"], ["offence", "offense"], ["grey", "gray"], ["catalogue", "catalog"],
  ["dialogue", "dialog"], ["jewellery", "jewelry"], ["mum", "mom"], ["pyjamas", "pajamas"],
  ["aluminium", "aluminum"], ["sceptical", "skeptical"], ["ageing", "aging"], ["judgement", "judgment"],
  ["acknowledgement", "acknowledgment"], ["plough", "plow"], ["mould", "mold"], ["sulphur", "sulfur"],
  ["artefact", "artifact"], ["manoeuvre", "maneuver"], ["paediatric", "pediatric"], ["anaesthetic", "anesthetic"],
  ["cosy", "cozy"], ["speciality", "specialty"],
];

function forms(word: string): string[] {
  const stem = word.endsWith("e") ? word.slice(0, -1) : word;
  return [word, `${word}s`, `${word}d`, `${word}ed`, `${word}ing`, `${stem}ing`, `${word}ly`, `${word}er`, `${word}ers`];
}

const BRITISH = new Set<string>();
const AMERICAN = new Set<string>();
for (const [b, a] of PAIRS) {
  for (const f of forms(b)) BRITISH.add(f);
  for (const f of forms(a)) AMERICAN.add(f);
}
// A form that both lists produce says nothing about the writer.
for (const f of [...BRITISH]) {
  if (AMERICAN.has(f)) {
    BRITISH.delete(f);
    AMERICAN.delete(f);
  }
}

export const SPELLING_PAIR_COUNT = PAIRS.length;

/** Counts British and American spellings in a text (whole words, case-insensitive). */
export function countSpelling(text: string): { british: number; american: number } {
  let british = 0;
  let american = 0;
  for (const m of text.toLowerCase().matchAll(/[\p{L}]+/gu)) {
    const w = m[0];
    if (BRITISH.has(w)) british++;
    else if (AMERICAN.has(w)) american++;
  }
  return { british, american };
}
