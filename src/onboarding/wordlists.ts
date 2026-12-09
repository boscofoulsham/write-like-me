// Word lists used by the anonymiser. All entries are lower case. These lists decide what is NOT a name: anything
// capitalised that is missing from them is treated as a name or a company (false redactions are fine, leaks are not).

function set(words: string): ReadonlySet<string> {
  return new Set(words.split(/\s+/).filter((w) => w.length > 0));
}

/** Common English words that are often capitalised (sentence starts, greetings, days, months, titles). */
export const COMMON_WORDS = set(`
a about above across actually after again against ah all almost already also although always am among an and
another any anyone anything anyway apologies are around as ask asked at attached attaching away awesome
back based basically be because been before being below best better between big both brilliant but by bye
can cannot cant can't cheers could couldn't congrats congratulations cool course
day days dear definitely did didn't do does doesn't doing done don't down during
each early edit either else enjoy enjoyed especially even evening ever every everyone everything exactly excited
fab fair few final finally find first five for found four from fun further
glad go going good got great guys
ha haha had happy has have having he hello help her here hers hey hi hiya him his hmm honestly hope hoped hopefully
hoping how however huge
i if i'd i'll i'm i've in indeed into is isn't it it's its
just
keen kind kindly know
last later least less let let's lets like liked likewise lol look looking lots love loved lovely
made main make many may maybe me meanwhile might mine more morning most much must my myself
need needed neither never new next nice night nine no none nope nor not note noted nothing now
of off oh ok okay old on once one only or other others our ours out over
p.s part per perhaps please pleased pm post proud ps
quick quite
rather re really regards reply right
said same saw say second see seen send sent seven several shall she should since sincerely six so some someone
something sometimes soon sorry speak still such super sure
take talk team ten thank thanks that that's the their theirs them then there these they thing things think
this those though thought three through thrilled thus to today together tomorrow tonight too totally two
under unfortunately unless until up update us
very via
want wanted warm warmest was we we'd we'll we're we've welcome well went were what what's whatever when where
whether which while who whoever whole whom whose why will wish wishes with within without won't wonderful
would wow
yeah yep yes yesterday yet yo you you'd you'll you're you've your yours yourself
monday tuesday wednesday thursday friday saturday sunday
mon tue tues wed thu thur thurs fri sat sun
january february march april june july august september october november december
jan feb mar apr jun jul aug sep sept oct nov dec
christmas xmas easter eid diwali hanukkah halloween ramadan
english british french german spanish italian european american
mr mrs ms miss mx dr prof sir madam
mum dad mom mummy daddy nan gran grandma grandad grandpa
internet web email e-mail
`);

/** Platform names so common in everyday writing that they do not identify anyone. */
export const PLATFORM_WORDS = set(`
linkedin gmail whatsapp zoom chatgpt github iphone youtube instagram twitter tiktok excel powerpoint google
`);

/** All-caps tokens that are ordinary abbreviations, not organisations. */
export const ACRONYMS = new Set([
  "I", "A", "OK", "PS", "NB", "AI", "CV", "UK", "US", "USA", "EU", "CEO", "CTO", "COO", "CFO", "CMO", "CPO", "VP",
  "PM", "AM", "MVP", "API", "APIs", "B2B", "B2C", "FYI", "ASAP", "ETA", "TBC", "TBD", "IMO", "BTW", "LOL", "OMG",
  "DM", "DMs", "PR", "PRs", "HR", "QA", "UX", "UI", "IT", "ID", "PDF", "URL", "FAQ", "KPI", "KPIs", "OKR", "OKRs",
  "ROI", "LLM", "LLMs", "ML", "NLP", "GPU", "GMT", "BST", "UTC", "MBA", "PHD", "BA", "MA", "MSC", "BSC", "TL", "DR",
  "CSV", "JSON", "SQL", "HTML", "CSS", "JS", "TS", "SDK", "CLI", "MCP", "RE", "FW", "FWD", "NO", "YES", "THE", "AND",
  "ARR", "MRR", "GMV", "CAC", "LTV", "SEO", "GTM", "IPO", "VC", "VCs", "YC", "NPS", "P&L", "R&D", "Q1", "Q2", "Q3", "Q4",
  "WFH", "OOO", "EOD", "EOW", "ICYMI", "TLDR", "IRL", "ASAP", "RSVP", "AKA",
]);

/** Words that make the following capitalised word a name even at the start of a sentence ("cc: Max"). */
export const NAME_TRIGGERS = set(`
with from to thanks thank cc bcc attn ft and hi hey hello dear met meet meeting call ask told tell introduce intro
via by
`);

/** Words after which a capitalised word is more likely an organisation. */
export const COMPANY_TRIGGERS = set(`at joined joining join`);

/** Greeting targets that are not names ("Hi all,"). */
export const GREETING_STOP = set(`
all there everyone everybody team guys folks both again you y'all friends gang lovely mate mates sir madam
`);

/** Words that end a company name. Case-sensitive in matching. */
export const COMPANY_SUFFIXES = [
  "Ltd", "Limited", "Inc", "LLC", "LLP", "plc", "PLC", "GmbH", "Labs", "Lab", "Robotics", "AI", "Capital", "Ventures",
  "Health", "Studios", "Studio", "Partners", "Group", "Technologies", "Holdings", "Corp", "Corporation", "Co",
  "Software", "Systems", "Solutions", "Analytics", "Bio", "Therapeutics", "Fund", "Media", "Agency", "Consulting",
  "Associates", "Foundation", "Bank", "Insurance", "Pharma",
];

/** Lower-case versions of the suffixes, for deciding whether a known name is a company. */
export const COMPANY_SUFFIX_LOWER = new Set(COMPANY_SUFFIXES.map((s) => s.toLowerCase()));
