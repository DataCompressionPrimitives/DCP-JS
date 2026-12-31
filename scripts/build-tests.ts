import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const tsc = require.resolve("typescript/bin/tsc");
execFileSync(process.execPath, [tsc, "-p", "tsconfig.tests.json"], { stdio: "inherit" });

function rewrite(directory: string): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const target = join(directory, entry.name);
    if (entry.isDirectory()) {
      rewrite(target);
    } else if (entry.name.endsWith(".js")) {
      const source = readFileSync(target, "utf8");
      const rewritten = source.split('"../dist/').join('"../../dist/').split("'../dist/").join("'../../dist/");
      if (rewritten !== source) writeFileSync(target, rewritten);
    }
  }
}

rewrite("build/test");
