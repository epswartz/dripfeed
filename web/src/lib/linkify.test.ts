import { describe, expect, it } from "vitest";
import { linkify, trimUrlCandidate } from "./linkify";
import { safeHttpUrl } from "./url";

const links = (t: string) => linkify(t).filter((s) => s.type === "link").map((s) => (s.type === "link" ? s.href : ""));

describe("linkify", () => {
  it("returns a single text segment when there are no URLs", () => {
    expect(linkify("just words")).toEqual([{ type: "text", value: "just words" }]);
  });

  it("links http and https URLs and preserves surrounding text exactly", () => {
    const text = "see https://example.com/a?b=1&c=2#x and http://foo.test/ ok";
    const segs = linkify(text);
    expect(segs.map((s) => s.value).join("")).toBe(text);
    expect(links(text)).toEqual(["https://example.com/a?b=1&c=2#x", "http://foo.test/"]);
  });

  it("strips trailing punctuation but keeps balanced parentheses", () => {
    expect(links("Read https://example.com/notes.")).toEqual(["https://example.com/notes"]);
    expect(links("(see https://en.wikipedia.org/wiki/Foo_(bar))")).toEqual(["https://en.wikipedia.org/wiki/Foo_(bar)"]);
    expect(links("wow https://example.com/!?")).toEqual(["https://example.com/"]);
    expect(trimUrlCandidate("https://x.test/a)")).toBe("https://x.test/a");
  });

  it("never links other schemes, bare domains or protocol-relative URLs", () => {
    for (const t of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,<b>x</b>",
      "vbscript:msgbox(1)",
      "ftp://files.example.net/a.zip",
      "example.com",
      "//evil.test/x",
      "https://",
    ]) {
      expect(links(t), t).toEqual([]);
    }
  });

  it("does not let HTML in text turn into anything but text", () => {
    const t = "<img src=x onerror=alert(1)> https://ok.test/<script>";
    const segs = linkify(t);
    expect(segs[0]).toEqual({ type: "text", value: "<img src=x onerror=alert(1)> " });
    expect(links(t)).toEqual(["https://ok.test/"]);
    expect(segs.map((s) => s.value).join("")).toBe(t);
  });

  it("rejects URLs with embedded credentials", () => {
    expect(links("https://good.com@evil.test/login")).toEqual([]);
  });

  it("handles RTL text and emoji around URLs", () => {
    const t = "أنصح به بشدة: https://example.org/ar?ref=bsky\n#خط_عربي 👩🏽‍🌾";
    expect(links(t)).toEqual(["https://example.org/ar?ref=bsky"]);
    expect(linkify(t).map((s) => s.value).join("")).toBe(t);
  });

  it("stops at full-width / ideographic spaces", () => {
    expect(links("見て https://example.jp/a　です")).toEqual(["https://example.jp/a"]);
  });
});

describe("safeHttpUrl", () => {
  it("accepts http(s) only", () => {
    expect(safeHttpUrl("https://a.test/x")).toBe("https://a.test/x");
    expect(safeHttpUrl(" http://a.test ")).toBe("http://a.test/");
    expect(safeHttpUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeHttpUrl("/relative")).toBeUndefined();
    expect(safeHttpUrl(undefined)).toBeUndefined();
  });
});
