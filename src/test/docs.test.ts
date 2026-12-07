import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("every variable in the environment template is in the configuration reference", () => {
    const template = readFileSync(".env.development.example", "utf8");
    const reference = readFileSync("docs/guides/configuration-reference.md", "utf8");
    // Commented-out assignments (optional variables) count too.
    const declared = new Set([...template.matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1]));

    expect(declared.size).toBeGreaterThan(5);
    expect([...declared].filter((name) => !reference.includes(`\`${name}\``))).toEqual([]);
});
