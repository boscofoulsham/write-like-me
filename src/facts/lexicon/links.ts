// Word tables for links and contact handles (extract/links.ts and extract/refang.ts): file extensions that are not
// sites, top-level domains read as sites, and the messaging apps a handle may be on.
import { URL_TLDS } from "./words.ts";

// File extensions: a "host" ending in one of these is a file name ("notes.txt/ok", "deck.pdf"), not a link, unless the
// extension is also a real top-level domain and a path follows ("setup.zip/x"); with nothing after it, even a real one
// ("README.md", "script.py", "clip.mov", "setup.zip") reads as a file name.
export const FILE_EXTENSIONS: ReadonlySet<string> = new Set(
  (
    "txt md markdown rst pdf doc docx dot dotx odt rtf pages xls xlsx xlsm xlsb ods numbers csv tsv ppt pptx odp key " +
    "json jsonl yml yaml xml toml ini cfg conf env lock log ts tsx mts cts js jsx mjs cjs py pyc ipynb rb go rs java kt " +
    "kts swift c h cc cpp cxx hpp cs fs vb php pl pm lua r sh bash zsh fish ps1 bat cmd sql db sqlite psd ai sketch fig " +
    "png jpg jpeg gif svg webp heic bmp tif tiff ico raw mp3 mp4 m4a m4v mov avi mkv wav flac ogg webm zip tar gz tgz " +
    "bz2 xz rar 7z dmg iso exe msi apk ipa deb rpm bin dat bak tmp swp html htm xhtml css scss sass less vue svelte " +
    "eml msg ics vcf epub mobi pem crt cer der p12 pfx asc gpg sig whl jar war class o so dll dylib wasm map"
  ).split(" "),
);

// Kept as links whatever FILE_EXTENSIONS says: top-level domains people use for sites far more than as file types.
export const SITE_TLDS: ReadonlySet<string> = new Set(URL_TLDS.split("|"));

// Top-level domains read after a spelled-out "dot" besides the common site ones (URL_TLDS): ones scams favour. A rarer
// one ("polka dot party") is a word.
export const SPOKEN_TLDS: ReadonlySet<string> = new Set(
  "top ru cn su click live icu buzz cc in pw tk ml ga cf gq ws zip mov sh xyz info biz online site shop club".split(" "),
);

// Messaging apps a contact handle may be on.
export const MESSENGERS: ReadonlyMap<string, string> = new Map([
  ["telegram", "telegram"], ["tg", "telegram"], ["signal", "signal"], ["sgnl", "signal"], ["whatsapp", "whatsapp"],
  ["skype", "skype"], ["discord", "discord"], ["wechat", "wechat"], ["weixin", "wechat"], ["snapchat", "snapchat"],
  ["snap", "snapchat"], ["instagram", "instagram"], ["insta", "instagram"], ["ig", "instagram"], ["kik", "kik"],
  ["viber", "viber"], ["tiktok", "tiktok"], ["twitter", "twitter"], ["x", "twitter"], ["facetime", "facetime"],
  ["imessage", "imessage"], ["callto", "skype"],
]);

// After "@handle on": "@evilreg on telegram", "@evilreg on X". Not "line" or "threads" ("@sam on line 4", "on threads
// like this").
export const MESSENGER = "telegram|signal|whatsapp|skype|discord|wechat|snapchat|snap|instagram|insta|ig|kik|viber|tiktok|twitter|x";

// Before "@handle": "Telegram: @evilreg". Not "x" or "ig", which are too short to name an app there.
export const MESSENGER_BEFORE = "telegram|signal|whatsapp|skype|discord|wechat|snapchat|snap|instagram|insta|kik|viber|tiktok|twitter";
