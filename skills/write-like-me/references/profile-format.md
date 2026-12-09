# Profile format

A profile is one Markdown file. The YAML frontmatter holds the rules; the body below it holds "Notes for the agent".

| Field | Meaning |
|---|---|
| `schema` | Always `write-like-me/v1`. |
| `name` | The first name the person signs with. |
| `person` | `first` (I, me, my) or `first-plural` (we, our) for someone who writes for a team. |
| `spelling` | `british` or `american`. |
| `register` | A few plain words on tone, such as "warm, informal, direct". |
| `sentences` | `target_words` (typical sentence length) and `max_words` (longest they write). |
| `punctuation` | `exclamation_marks`, `semicolons` and `emoji` as `never`, `rarely`, `sometimes` or `often`; `em_dashes` as `never` or `allowed`. |
| `lowercase_channels` | Channels where they write without capitals. |
| `channels` | Per channel (`email`, `linkedin-note`, `linkedin-dm`, `dm`, `post`, `application-answer`, `cover-note`, `other`): `greeting` (with `{first_name}`, or `none`), `sign_off` (or `none`), `max_words`, `max_chars`, `notes`. |
| `templates` | Approved texts: `id`, `channel`, `when` to use it, and `text` with `{placeholders}`. Use them word for word. |
| `banned_phrases` | Phrases they never use. |
| `own_phrases` | Phrases they really use. Evidence of voice; never force them in. |
| `pairs` | `bad` (what an agent wrote), `good` (what they would write) and `why`. |
| `samples` | Real messages, anonymised: `channel`, optional `context`, `text`. Style examples only. |
| `provenance` | `sources`, `anonymised`, `reviewed_by_person`, `built` date. |

Placeholders such as `{number}`, `{name}`, `{company}` and `{link}` in samples stand for details that were removed. Never fill them from a sample; use the facts for the message in hand.
