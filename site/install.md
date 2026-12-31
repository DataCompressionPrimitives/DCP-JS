---
layout: default
title: Installing DCP-JS
---
# Installing DCP-JS

DCP-JS is distributed through **GitHub Packages** (the GitHub npm registry) and
as npm-compatible tarballs attached to **GitHub Releases**. It is not published
to npmjs, so `unpkg`, `jsDelivr` and plain `npm install dcp-js` do not apply.

## Configure the GitHub npm registry

Create a GitHub token (classic or fine-grained) with at least `read:packages`
for installing. For CI, the built-in `GITHUB_TOKEN` works when the workflow has
`packages: read`.

Create or update `.npmrc` in your project (or `~/.npmrc` for all projects):

```ini
@DataCompressionPrimitives:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

`NODE_AUTH_TOKEN` is also honored by GitHub Actions when a tool reads it; keep
the token in an environment variable or CI secret and never commit it.

## Install as a dependency

```sh
npm install @DataCompressionPrimitives/dcp-js
```

Other package managers and runtimes:

```sh
# Bun: uses the same .npmrc registry configuration
bun add @DataCompressionPrimitives/dcp-js

# Deno: configure .npmrc or pin a release tarball / local ESM build
deno add npm:@DataCompressionPrimitives/dcp-js
```

ESM, CommonJS and TypeScript usage:

```js
import { HuffmanCodec, utf8Encode } from "@DataCompressionPrimitives/dcp-js";
// or: const { HuffmanCodec } = require("@DataCompressionPrimitives/dcp-js");
```

```ts
import { HuffmanCodec } from "@DataCompressionPrimitives/dcp-js";
const compressed: Uint8Array = new HuffmanCodec().encode("compression primitives");
```

## Install from a GitHub Release tarball

Every release attaches `dcp-js-<version>.tgz` and `checksums.txt`:

```sh
npm install https://github.com/DataCompressionPrimitives/DCP-JS/releases/download/v0.3.0/dcp-js-0.3.0.tgz
```

Or download the asset and install it locally:

```sh
npm install ./dcp-js-0.3.0.tgz
```

Release tarballs keep the unscoped package name `dcp-js`; GitHub Packages
installs use the scoped name `@DataCompressionPrimitives/dcp-js`.

## Browser script tag

`unpkg` and `jsDelivr` only read the official npmjs registry, so do not use
`https://unpkg.com/dcp-js`. Instead load the ES5 UMD bundle hosted on this site
or download it from a GitHub Release:

```html
<script src="https://datacompressionprimitives.github.io/DCP-JS/umd/dcp.js"></script>
<script>
  const codec = new DCP.HuffmanCodec();
  const compressed = codec.encode("compression primitives");
</script>
```

Modern browsers and bundlers can use the ESM entry from GitHub Packages, or
copy `dist/esm` from a local build.

## Build and pack locally

```sh
npm ci
npm run build       # dist/esm, dist/cjs, dist/umd and dist/types
npm pack            # creates dcp-js-0.3.0.tgz
npm install ./dcp-js-0.3.0.tgz
```

`npm run pack:github` builds and stages the scoped package in
`build/github-package`.

## Publish to GitHub Packages locally

Publishing needs a token with `write:packages` (plus `repo` for a classic
token). The release workflow publishes with `GITHUB_TOKEN`; to do it manually:

```sh
# PowerShell
$env:NODE_AUTH_TOKEN = $env:GITHUB_TOKEN
npm run pack:github
(cd build/github-package && npm publish --ignore-scripts)
```

```sh
# bash
NODE_AUTH_TOKEN="$GITHUB_TOKEN" npm run pack:github
NODE_AUTH_TOKEN="$GITHUB_TOKEN" (cd build/github-package && npm publish --ignore-scripts)
```

The staged package is named `@DataCompressionPrimitives/dcp-js` and its
`.npmrc` points at `https://npm.pkg.github.com`. Never commit the generated
`build/` directory or token.

## Test a local package before publishing

```sh
npm run build
npm test
npm run test:coverage
tar -tzf dcp-js-0.3.0.tgz | head
```
