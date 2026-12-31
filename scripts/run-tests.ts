import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

function collect(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const target = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...collect(target));
    else if (entry.name.endsWith(".test.js")) files.push(target);
  }
  return files.sort();
}

const tests = collect("build/test");
if (tests.length === 0) {
  console.error("No compiled tests found under build/test. Run npm run test:compile first.");
  process.exit(1);
}
const result = spawnSync(process.execPath, ["--test", ...tests], { stdio: "inherit" });
process.exit(result.status === null ? 1 : result.status);
