import { mkdirSync, writeFileSync } from "node:fs";

mkdirSync("dist/cjs", { recursive: true });
writeFileSync("dist/cjs/package.json", '{"type":"commonjs"}\n');
mkdirSync("dist/esm", { recursive: true });
writeFileSync("dist/esm/package.json", '{"type":"module"}\n');
