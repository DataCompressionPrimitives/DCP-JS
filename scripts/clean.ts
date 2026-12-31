import { readdirSync, rmSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
rmSync("coverage", { recursive: true, force: true });
rmSync("site/umd", { recursive: true, force: true });
rmSync("build/test", { recursive: true, force: true });
rmSync("build/github-package", { recursive: true, force: true });
for (const entry of readdirSync("test")) {
  if (entry.endsWith(".js") || entry.endsWith(".js.map")) {
    rmSync(`test/${entry}`, { force: true });
  }
}
