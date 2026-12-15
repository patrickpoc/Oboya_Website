import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOTS = ["src", "messages/en"];
const PATTERN = ["lorem", "ipsum"].join("\\s+");
const SELF = join("src", "lib", "__tests__", "no-lorem-ipsum.test.ts");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(tsx?|jsx?|json|mdx?|css)$/.test(name) && path !== SELF) out.push(path);
  }
  return out;
}

describe("placeholder copy guard", () => {
  it("has no lorem ipsum in src/** or messages/en/**", () => {
    const re = new RegExp(PATTERN, "i");
    const offenders = ROOTS.flatMap((root) => walk(root)).filter((file) =>
      re.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
