import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("site/umd", { recursive: true });
copyFileSync("dist/umd/dcp.js", "site/umd/dcp.js");
copyFileSync("dist/umd/dcp.js.map", "site/umd/dcp.js.map");
