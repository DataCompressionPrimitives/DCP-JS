import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const source = JSON.parse(readFileSync("package.json", "utf8"));
const target = "build/github-package";
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync("dist", `${target}/dist`, { recursive: true });
for (const file of ["README.md", "CHANGELOG.md", "LICENSE"]) {
  cpSync(file, `${target}/${file}`);
}
const staged = {
  name: "@DataCompressionPrimitives/dcp-js",
  version: source.version,
  description: source.description,
  keywords: source.keywords,
  license: source.license,
  author: source.author,
  homepage: source.homepage,
  repository: source.repository,
  bugs: source.bugs,
  type: source.type,
  main: source.main,
  module: source.module,
  types: source.types,
  browser: source.browser,
  unpkg: source.unpkg,
  jsdelivr: source.jsdelivr,
  exports: source.exports,
  files: source.files,
  sideEffects: source.sideEffects,
  engines: source.engines,
  publishConfig: {
    registry: "https://npm.pkg.github.com",
    access: "public"
  }
};
writeFileSync(`${target}/package.json`, JSON.stringify(staged, null, 2) + "\n");
writeFileSync(`${target}/.npmrc`, "@DataCompressionPrimitives:registry=https://npm.pkg.github.com\n//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}\n");
console.log(`Staged ${staged.name}@${staged.version} in ${target}`);
