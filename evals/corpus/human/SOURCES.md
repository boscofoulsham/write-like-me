# Human-written corpus: sources

Purpose: real, pre-2020 human texts for measuring the false-positive rate of the AI tell checker. Nothing here was written or paraphrased by a model or by the repo authors. Em dashes and other punctuation inside the texts are left exactly as the authors wrote them.

Raw downloads were kept outside the repo in /tmp/corpus-raw. Processing scripts were kept in /tmp/corpus-scripts (common.py, enron.py, gut.py) and are not part of the repo.

## 1. Enron email corpus (CMU distribution)

- Files: enron-sent.jsonl (260 texts, kind work-email), enron-personal.jsonl (45 texts, kind personal-email)
- URL: https://www.cs.cmu.edu/~enron/enron_mail_20150507.tar.gz (landing page: https://www.cs.cmu.edu/~enron/)
- Legal basis: the emails were made public by the US Federal Energy Regulatory Commission during its Enron investigation and are in the public record. The CMU page distributes the dataset for research and asks users to respect the privacy of the people involved. There is no formal licence text, so the basis is public release by a US federal agency plus widespread research redistribution. If you need a stricter basis, drop these two files and rely on the Gutenberg files.
- Date range: 1999 to 2002 (filtered on the Date header; most are 2000 and 2001).
- Selection: only messages from the sent mail folders (_sent_mail, sent_items, sent) for enron-sent, and from the "personal" folders for enron-personal. Those folders hold the mailbox owner's own writing, mostly. The "personal" folder label is the owner's own, so some texts in it are still about work. Up to 8 (sent) or 6 (personal) texts per mailbox, taken round robin, with a fixed random seed, so no single person dominates.
- Cleaning: single-part plain text messages only; subjects starting Fw/Fwd dropped. Everything from the first quoted-reply or forward marker onwards was cut (Original Message, Forwarded by, lines starting ">", "On ... wrote:", "X on date time" lines, From:/To:/Sent:/Subject: lines). Header fields were never included. Signature blocks after a sign-off word (Thanks, Regards, Best, and similar) were cut after the name line. Trailing date/time lines, calendar invitations, and texts containing disclaimer or confidentiality wording, attachment notices, URLs, fax or password mentions were dropped. Texts that were mostly numbers, symbols, tables or upper case were dropped. Texts outside 20 to 400 words were dropped. Hard-wrapped paragraphs (lines of about 50 to 80 characters) were rejoined into single lines; other line breaks are kept. Near-duplicates were removed (4-word shingle Jaccard above 0.5).
- Anonymisation: every email address became {email}; every phone number became {phone}. A heuristic replaced names in the greeting line ("Name,", "Hi Name,", "Dear Name,") and a short final name or initials line (or the name after a sign-off word) with {name}. This is not complete: names, companies and places that appear inside the body text were not removed, and a name written in lower case or in an unusual layout may survive. Treat the files as research data, not as clean of personal names.
- Known biases: US corporate email from 1999 to 2002, mostly energy trading, legal, finance and admin staff in Houston; informal, often terse, mixed capitalisation, lots of "Thanks" sign-offs; no recent register (no text speak after 2002, no emoji). The sample is of the senders who wrote messages short enough to pass the filters.

## 2. Project Gutenberg letters

All Gutenberg files are kind letter. The works are in the public domain in the United States (published long ago; authors died before 1930 or the collections are 19th or early 20th century editions). Gutenberg licence header and footer were removed (text between the START and END markers only), and only letters were kept. Names are kept as published because these are published books. Email and phone scrubbing was still run (it changed nothing). Editors' notes, footnote marks and illustration tags were stripped from within letters; underscores used for italics were removed.

Extraction method: a letter was taken when a paragraph began with a salutation (My dear, Dear, Dearest) and a closing phrase (Yours, Ever, Affectionately, Believe me and similar) was found within about 14 paragraphs. Only letters of 20 to 400 words were kept, near-duplicates removed, hard-wrapped lines rejoined, and a random sample (fixed seed) taken per book. The extractor can cut a letter slightly short or long, and a few endings are missing a signature. Year is null where the nearest year in the preceding text could not be found reliably.

| File | Work and Gutenberg URL | Count | Dates |
|---|---|---|---|
| gutenberg-twain-letters.jsonl | Mark Twain's Letters, Volumes 1 to 5 (ed. Albert Bigelow Paine): https://www.gutenberg.org/ebooks/3193 , 3194 , 3195 , 3196 , 3197 | 60 | 1853 to 1906 |
| gutenberg-austen-letters.jsonl | The Letters of Jane Austen (ed. Brabourne, 1884; selection 1892): https://www.gutenberg.org/ebooks/42078 | 23 | 1796 to 1817 |
| gutenberg-keats-letters.jsonl | Letters of John Keats to His Family and Friends: https://www.gutenberg.org/ebooks/35698 ; Letters of John Keats to Fanny Brawne: https://www.gutenberg.org/ebooks/60433 | 40 | 1816 to 1820 |
| gutenberg-adams-letters.jsonl | Familiar Letters of John Adams and His Wife Abigail Adams During the Revolution: https://www.gutenberg.org/ebooks/34123 | 11 | 1770s |
| gutenberg-eden-letters.jsonl | Miss Eden's Letters: https://www.gutenberg.org/ebooks/41400 | 30 | 1820s to 1840s |

Legal basis: public domain in the US; see https://www.gutenberg.org/policy/permission.html . Gutenberg's trademark conditions apply only to the "Project Gutenberg" name and the licence text, which are not included.

Known biases: 18th and 19th century letters by educated writers, formal salutations and closings, long sentences, period spelling and punctuation (Twain and Adams use "--"; some editions use real dashes). Twain is the only one close to the modern informal voice. These texts will behave very differently from modern email on rules such as em dashes and formal openers, so report their false positives separately from Enron.

## Totals

| Kind | Count |
|---|---|
| work-email | 260 |
| personal-email | 45 |
| letter | 164 |
| post | 0 |
| Total | 469 |

No forum posts or social media posts are included. No source with a clearly acceptable licence was found and fetched for that register, so this gap is open.

## Checks run

- Every text is 20 to 400 words.
- No email-address pattern remains in any file.
- Every file is under 1 MB (largest is about 116 KB).
- Ids are unique within each file.
