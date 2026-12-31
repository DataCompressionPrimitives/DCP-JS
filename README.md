# Data Compression Primitives (DCP) for JavaScript and TypeScript

[![CI](https://github.com/DataCompressionPrimitives/DCP-JS/actions/workflows/ci.yml/badge.svg)](https://github.com/DataCompressionPrimitives/DCP-JS/actions/workflows/ci.yml)
[![Release](https://github.com/DataCompressionPrimitives/DCP-JS/actions/workflows/release.yml/badge.svg)](https://github.com/DataCompressionPrimitives/DCP-JS/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**DCP-JS** is the TypeScript implementation of the Data Compression Primitives
project. It builds to JavaScript that runs in legacy browsers, modern browsers,
Node.js, Bun, Deno, and other JavaScript runtimes without runtime dependencies or
Node-specific APIs.

The source package is `dcp-js`; the published GitHub Packages name is
`@DataCompressionPrimitives/dcp-js` and release tarballs remain available on
GitHub Releases. The package is licensed under the MIT License.

| Implementation | Repository | Distribution | Import |
|---|---|---|---|
| Java | [DCP-Java](https://github.com/DataCompressionPrimitives/DCP-Java) | `org.dcp:dcp-java` | `org.dcp` |
| Rust | [DCP-Rust](https://github.com/DataCompressionPrimitives/DCP-Rust) | [`dcp-rust`](https://crates.io/crates/dcp-rust) | `dcp` |
| Python | [DCP-Python](https://github.com/DataCompressionPrimitives/DCP-Python) | [`dcp-python`](https://pypi.org/project/dcp-python/) | `dcp` |
| Ruby | [DCP-Ruby](https://github.com/DataCompressionPrimitives/DCP-Ruby) | [`dcp-ruby`](https://rubygems.org/gems/dcp-ruby) | `require "dcp"` |
| Go | [DCP-Go](https://github.com/DataCompressionPrimitives/DCP-Go) | Go module | `dcp` |
| JavaScript/TypeScript | [DCP-JS](https://github.com/DataCompressionPrimitives/DCP-JS) | GitHub Releases / GitHub Packages | `dcp-js` (tarball) or `@DataCompressionPrimitives/dcp-js` (GitHub Packages) |

[Documentation site](https://datacompressionprimitives.github.io/DCP-JS/) |
[Developing](DEVELOP.md) |
[Installing](site/install.md) | [Developing](site/develop.md) |
[Implementations](site/implementations.md) | [API Reference](https://datacompressionprimitives.github.io/DCP-JS/api/)

## Compatibility

The build produces four public forms from the same TypeScript source:

| Target | Entry point | Notes |
|---|---|---|
| ESM for bundlers and modern browsers | `dist/esm/index.js` | ES5 syntax body with native `import` / `export` |
| CommonJS for Node.js | `dist/cjs/index.js` | ES5 syntax, `require("dcp-js")` |
| Browser global (UMD) | `dist/umd/dcp.js` | ES5 syntax, exposes `DCP` via `<script>` |
| TypeScript declarations | `dist/types/index.d.ts` | Full type definitions |

Runtime and browser coverage:

- **Browsers:** current and recent Chrome, Firefox, Safari (including iOS), and
  Edge; the ES5 UMD bundle also targets older browsers such as IE11.
- **Node.js:** Node 18, 20, 22, 24 and 26 on CI.
- **Other runtimes:** Bun 1.x and Deno 2.x on CI, plus any ES5-or-newer
  JavaScript runtime (for example Cloudflare Workers using the ESM entry).
- **No runtime dependencies:** no Node built-ins, `Buffer`, `TextEncoder`, or
  `BigInt` are required; byte APIs use `Uint8Array` and all core logic is pure
  JavaScript.

## Installation

The primary registry is **GitHub Packages** (`https://npm.pkg.github.com`); no
npmjs account is required. See the [installation guide](site/install.md) for
complete registry, tarball, local-build and local-publish instructions.

### 1. Configure the GitHub npm registry

Create a GitHub token with `read:packages` (add `write:packages` to publish).
For GitHub Actions, `GITHUB_TOKEN` works when `packages: read` or
`packages: write` is granted. Add this to your project `.npmrc` (or `~/.npmrc`):

```ini
@DataCompressionPrimitives:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

Keep the token in an environment variable or CI secret; never commit it.

### 2. Install the package

```sh
npm install @DataCompressionPrimitives/dcp-js

# Bun (reads the same .npmrc configuration)
bun add @DataCompressionPrimitives/dcp-js

# Deno (configure .npmrc, or use the release tarball / local ESM build)
deno add npm:@DataCompressionPrimitives/dcp-js
```

```js
import { HuffmanCodec, utf8Encode } from "@DataCompressionPrimitives/dcp-js";
// CommonJS: const { HuffmanCodec } = require("@DataCompressionPrimitives/dcp-js");
```

No npmjs package is published: `npm install dcp-js`, `unpkg.com/dcp-js` and
`cdn.jsdelivr.net/npm/dcp-js` do not apply. `unpkg` and `jsDelivr` only serve
the official npmjs registry.

### 3. Install from a GitHub Release tarball

Each release attaches `dcp-js-<version>.tgz`, `dcp.js` (ES5 UMD browser bundle),
`dcp.js.map` and `checksums.txt`:

```sh
npm install https://github.com/DataCompressionPrimitives/DCP-JS/releases/download/v0.3.0/dcp-js-0.3.0.tgz
# or download and: npm install ./dcp-js-0.3.0.tgz
```

Release tarballs keep the unscoped package name `dcp-js`; GitHub Packages
installs use the scoped name `@DataCompressionPrimitives/dcp-js`.

### 4. Build and pack locally

```sh
npm ci
npm run build             # dist/esm, dist/cjs, dist/umd/dcp.js, dist/types
npm pack                  # creates dcp-js-0.3.0.tgz
npm install ./dcp-js-0.3.0.tgz
npm run pack:github       # stages @DataCompressionPrimitives/dcp-js in build/github-package
```

### 5. Publish to GitHub Packages locally

Requires a token with `write:packages` (and `repo` for a classic token):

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

The release workflow does this automatically for `v*.*.*` tags using the
workflow `GITHUB_TOKEN` with `packages: write`. Do not commit `build/` or tokens.

### Browser script tag

Load the ES5 UMD bundle from the documentation site (or download `dcp.js` from a
GitHub Release):

```html
<script src="https://datacompressionprimitives.github.io/DCP-JS/umd/dcp.js"></script>
<script>
  const compressed = new DCP.HuffmanCodec().encode("compression primitives");
</script>
```

Modern browsers and bundlers should import the ESM entry through GitHub Packages
or a release tarball. The build uses ES5 syntax and pure JavaScript APIs for
older browsers such as IE11.

## Quick start

```js
import { HuffmanCodec, utf8Encode } from "@DataCompressionPrimitives/dcp-js";

const codec = new HuffmanCodec();
const input = "compression primitives";
const compressed = codec.encode(input);
const restored = codec.decode(compressed, utf8Encode(input).length);

if (Array.from(restored).join(",") !== Array.from(utf8Encode(input)).join(",")) {
  throw new Error("Huffman round trip mismatch");
}
console.log(`compression primitives: ${utf8Encode(input).length} -> ${compressed.length} bytes`);
```

The hint is the number of bytes to encode and, for `decode`, the number of
decoded bytes to produce. `encode(data, hint = nil)` defaults the hint to the
input byte length when encoding. Byte-oriented codecs also implement
`encodeTo(output, input, hint)` and `decodeFrom(input, output, hint)` for
caller-provided bit streams. The example above prints
`compression primitives: 22 -> 25 bytes` and matches the wire output of the
Java, Rust, Python, Ruby and Go implementations.

CommonJS and legacy browser usage:

```js
const { HuffmanCodec } = require("@DataCompressionPrimitives/dcp-js");
const compressed = new HuffmanCodec().encode("compression primitives");
```

See [Browser script tag](#browser-script-tag) for the UMD script.

## Development

```sh
npm ci
npm run build             # ESM, CommonJS, UMD and declaration builds
npm test                  # Node test runner against the built packages
npm run test:coverage     # c8 line/branch coverage gate (97% lines, 94% branches)
npm run pack:github       # stage the scoped GitHub Packages build
npm run docs:site         # build TypeDoc API docs and copy UMD into site/umd
npm run typecheck
```

The build always compiles with `target: ES5` and the ES5 standard library, so no
ES2015+ runtime feature can leak into the legacy bundle. Tests cover Node ESM,
Node CommonJS, and the UMD browser global in a clean `vm` context. The coverage
gate requires at least 97% lines, 94% branches, 97% functions, and 97%
statements; current coverage is 97.15% lines, 95.18% branches and 97.25%
functions across 250 tests. Remaining uncovered statements are defensive error
paths.

## Current scope

The full DCP library surface from the Java reference is implemented in
TypeScript:

- **Core and I/O:** bit/stream contracts, `Bit`, `BitBuffer`, byte-array, mock
  and channel streams, metrics, errors, `ProgressiveHint`, `SeekableChunkCodec`
- **Primitives:** all fixed/variable integer codes, `Decimal`, `BigDecimal`,
  `BigInteger`, `BigUnsignedInteger`, `BoldiVignaInteger`
- **Entropy:** adaptive frequency models, ANS tables, arithmetic coding engine,
  latent entropy models, hyperprior and latent residual codec
- **Statistical codecs:** Huffman family, Shannon-Fano, Tunstall, BWT, token
  arithmetic, arithmetic/range, ANS/tANS, ACB, CABAC, DMC, CTW, PPM and N-gram
- **Dictionary/columnar codecs:** RLE, MTF, BPE, LZ/LZW, Snappy, Zstandard,
  Brotli, Delta, ALP, FSST, frame-of-reference, byte-stream split, Roaring
  bitmap, RFC 9842 DCB/DCZ shared-dictionary transport and symbol codecs
  (Morse, Smaz, Varicode, variable-name)
- **Containers and transforms:** arrays, maps/objects, iterators, symbols/tries,
  succinct structures, transforms, CRC and SHA-256
- **Domain packages:** signal, lossy, specialized, graphics, video, audio and
  radio primitives

Fixture-backed examples and the public fixture set are implemented under
`examples/` and `test/examples_*.test.ts`; see [examples/README.md](examples/README.md).

## Releases

GitHub Releases publish the npm-compatible package tarball (`dcp-js-<version>.tgz`),
the ES5 UMD bundle (`dcp.js`), source map and checksums. The release workflow
also publishes `@DataCompressionPrimitives/dcp-js` to
`https://npm.pkg.github.com`. The documentation site and TypeDoc API reference
are built and deployed to GitHub Pages by `.github/workflows/pages.yml`.

## License

MIT License. See [LICENSE](LICENSE).
