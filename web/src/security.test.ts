import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Guard rail: feed content must never be rendered as HTML anywhere in the UI. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|jsx?)$/.test(f) && !f.endsWith(".test.ts") ? [p] : [];
  });
}

describe("no raw HTML sinks", () => {
  it("source never uses dangerouslySetInnerHTML / innerHTML / outerHTML / insertAdjacentHTML / document.write", () => {
    const offenders = files(join(__dirname))
      .filter((f) => /dangerouslySetInnerHTML|\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write/.test(readFileSync(f, "utf8")))
      .map((f) => f.replace(__dirname, "src"));
    expect(offenders).toEqual([]);
  });
});
