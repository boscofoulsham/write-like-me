import { describe, expect, it } from "vitest";
import { hasSecret, looksRandom, redactSecrets, secretSpans } from "../../src/onboarding/secrets.ts";

const r = (text: string) => redactSecrets(text, "{handle}");

describe("secretSpans: key-value secrets", () => {
  it.each([
    ["pw is Hunter22 for now", "pw is {handle} for now"],
    ["the wifi is Netgear55 ok", "the wifi is {handle} ok"],
    ["password: correcthorse99", "password: {handle}"],
    ["PIN = 4719 thanks", "PIN = {handle} thanks"],
    ["router is purple-tiger-77 ok", "router is {handle} ok"],
    ["my pass for the admin panel is CorrectHorseBatteryStaple so", "my pass for the admin panel is {handle} so"],
    ["secret is wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY.", "secret is {handle}."],
    ["login is jamie and pw is Hunter22", "login is jamie and pw is {handle}"],
    // After a keyword that only ever names a password, any value of four or more characters is one.
    ["pw is sunshine, order whatever you need", "pw is {handle}, order whatever you need"],
    ["the pwd is tulips ok", "the pwd is {handle} ok"],
    ["passwd: marigold", "passwd: {handle}"],
    ["my password is lemon", "my password is {handle}"],
    ["the passcode is blue whale", "the passcode is {handle} whale"],
  ])("%s", (input, output) => {
    expect(r(input)).toBe(output);
  });

  it.each([
    "the key is to start early",
    "the code is on GitHub",
    "the token is expired, ask for a new one",
    "the secret is out now",
    "Key: 2026-27 plan",
    "my sort code is 12-34-56",
    "the post code is on the letter",
    "login page ships on Friday",
    "The gate prints `RESULT: PASS` or `RESULT: FAIL` per claim",
  ])("leaves ordinary text: %s", (text) => {
    expect(hasSecret(text)).toBe(false);
  });
});

describe("secretSpans: prefixes, shapes and links", () => {
  it.each([
    "ya29.a0AfH6SMBx3abcdefghijklmnop",
    "sk-ant-api03-abcdefghijklmnop",
    "sk-abcdefghijklmnop1234",
    "ghp_abcdefghijklmnopqrstuvwxyz",
    "gho_abcdefghijklmnopqrstuvwxyz",
    "xoxb-123456789012-abcdef",
    "xoxp-123456789012-abcdef",
    "AKIAIOSFODNN7EXAMPLE",
    "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    "Zx81kQ0pLm2Nb7Vc9XyT4wE6rU",
    "https://hooks.slack.com/services/T000/B000/XXXXXXXXXXXXXXXX",
    "https://app.example.com/login?token=eyJhbGciOiJIUzI1NiJ9",
    "zoom.us/j/123456789?pwd=abcDEF123",
  ])("finds %s", (secret) => {
    expect(r(`here: ${secret} ok`)).toBe("here: {handle} ok");
  });

  it("leaves document links, paths, file names, versions and IBANs to other rules", () => {
    for (const text of [
      "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/edit?usp=sharing",
      "www.figma.com/file/AbC123xyZ456defGHI789/Homepage?node-id=12-34",
      "src/onboarding/sources/index.ts",
      "2026-12-09_report_final_v2.pdf",
      "v2.3.1 and commit 3f2a9c1",
      "GB29NWBK60161331926819",
    ]) {
      expect(secretSpans(text), text).toEqual([]);
    }
  });

  it("looksRandom needs length, letters and digits mixed in one run", () => {
    expect(looksRandom("a0AfH6SMBx3abcdefghijklmnop")).toBe(true);
    expect(looksRandom("quarterly-report-2026-final")).toBe(false);
    expect(looksRandom("short1A")).toBe(false);
  });

  it("is linear on long hostile input", () => {
    const MB = 1024 * 1024;
    for (const unit of ["a", "a1", "pw is ", "key: ", "https://x.io/", "A1/", "= "]) {
      const text = unit.repeat(Math.ceil(MB / unit.length));
      const t0 = performance.now();
      secretSpans(text);
      expect(performance.now() - t0, JSON.stringify(unit)).toBeLessThan(1500);
    }
  });
});
