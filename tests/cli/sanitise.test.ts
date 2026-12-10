import { describe, expect, it } from "vitest";
import { sanitise, sanitiseOneLine } from "../../src/cli/sanitise.ts";

const ESC = String.fromCharCode(27);
const BEL = String.fromCharCode(7);

describe("sanitise", () => {
  it("keeps plain text, newlines and tabs", () => {
    expect(sanitise("Hey Sam!\n\tCan I send you my CV?")).toBe("Hey Sam!\n\tCan I send you my CV?");
  });

  it("removes ANSI colour and cursor sequences", () => {
    expect(sanitise(`${ESC}[31mred${ESC}[0m ok`)).toBe("red ok");
    expect(sanitise(`a${ESC}[2J${ESC}[Hb`)).toBe("ab");
  });

  it("removes OSC sequences such as window titles and hyperlinks", () => {
    expect(sanitise(`x${ESC}]0;evil title${BEL}y`)).toBe("xy");
    expect(sanitise(`x${ESC}]8;;http://a${ESC}\\link${ESC}]8;;${ESC}\\y`)).toBe("xlinky");
  });

  it("removes C0 and C1 controls, DEL and carriage returns", () => {
    expect(sanitise("a\u0000b\u0007c\rd\u007fe\u0085f\u009b")).toBe("abcdef");
  });

  it("removes bidi overrides and isolates", () => {
    expect(sanitise("a‪b‮c⁦d⁩e")).toBe("abcde");
  });

  it("removes the bidi marks U+200E, U+200F and U+061C", () => {
    expect(sanitise("a\u200Eb\u200Fc\u061Cd")).toBe("abcd");
  });

  it("does not remove ordinary non-ASCII text", () => {
    expect(sanitise("café £170k ✓")).toBe("café £170k ✓");
  });

  it("keeps only the first line for one-line messages", () => {
    expect(sanitiseOneLine(`first${ESC}[31m\nsecond`)).toBe("first");
  });
});
