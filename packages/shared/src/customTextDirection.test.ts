import { describe, expect, it } from "vite-plus/test";

import {
  markdownProseDirection,
  textDirection,
  textDirectionIsolate,
  withTextDirectionMark,
} from "./textDirection.ts";

describe("mixed title direction", () => {
  it.each([
    "سفارشی‌سازی T3 Code",
    "ADEهای جایگزین برای T3 Code",
    "ثبت‌نام All Hands با پروفایل Shard Browser",
    "T3 Code سفارشی‌سازی",
    "GitHub Actions CI بیلد",
    "نصب Docker Compose Desktop روی Linux",
    "نصب Docker Compose Desktop",
    "إعداد GitHub Actions CI",
    "MCPها",
    "APIهای",
    "PRهای",
    "123 — ADEهای for the next T3 Code release",
    "T3 Code API build logs بررسی",
    "API یک دو سه چهار five six seven",
  ])("reads %s as RTL", (text) => {
    expect(textDirection(text)).toBe("rtl");
  });

  it.each([
    "V2Ray Tuning and Config",
    "Repairing Corrupted Database",
    "API؟",
    "Version۲",
    "How do I translate سلام into English in a formal email?",
    "T3 Code API build logs review بررسی",
  ])("reads %s as LTR", (text) => {
    expect(textDirection(text)).toBe("ltr");
  });

  it.each(["", "   ", "123", "۱۲۳", "١٢٣", "...!?", "،؛؟"])("ignores %s", (text) => {
    expect(textDirection(text)).toBeUndefined();
  });
});

describe("sentence votes", () => {
  it("lets two short RTL sentences outweigh a long English one", () => {
    expect(
      textDirection(
        "Run the complete test suite before deploying the new version. آماده؟\nT3 Code نصب شد.",
      ),
    ).toBe("rtl");
  });

  it("lets two English sentences outweigh an RTL opening", () => {
    expect(textDirection("نصب Docker Compose Desktop. Done!\nIt works.")).toBe("ltr");
  });

  it("breaks ties by applying the same rules to the whole text", () => {
    expect(textDirection("T3 Code. سفارشی‌سازی")).toBe("rtl");
    expect(textDirection("Run the complete test suite before deploying. آماده")).toBe("ltr");
  });

  it("ignores neutral sentences when counting votes", () => {
    expect(textDirection("سلام. 123. ...! Ready. Done.")).toBe("ltr");
  });
});

describe("direction helpers", () => {
  it("marks only titles whose first letter would give the wrong direction", () => {
    expect(withTextDirectionMark("ADEهای جایگزین برای T3 Code")).toBe(
      "\u200fADEهای جایگزین برای T3 Code",
    );
    expect(withTextDirectionMark("سفارشی‌سازی T3 Code")).toBe("سفارشی‌سازی T3 Code");
    expect(withTextDirectionMark("سلام. Ready. Done.")).toBe("\u200eسلام. Ready. Done.");
  });

  it("chooses RTL, LTR and neutral isolates", () => {
    expect(textDirectionIsolate("T3 Code سفارشی‌سازی")).toBe("\u2067");
    expect(textDirectionIsolate("Repairing Corrupted Database")).toBe("\u2066");
    expect(textDirectionIsolate("123")).toBe("\u2068");
  });

  it("excludes code and URLs before counting prose words", () => {
    expect(
      markdownProseDirection("GitHub Actions CI `run all tests` بیلد https://example.com"),
    ).toBe("rtl");
    expect(markdownProseDirection("Review `MCPها`")).toBe("ltr");
    expect(markdownProseDirection("`سلام`")).toBeUndefined();
  });
});
