---
layout: default
title: DCP-JS
---
# Data Compression Primitives (DCP) for JavaScript and TypeScript

[![CI](https://github.com/DataCompressionPrimitives/DCP-JS/actions/workflows/ci.yml/badge.svg)](https://github.com/DataCompressionPrimitives/DCP-JS/actions/workflows/ci.yml)
[![Release](https://github.com/DataCompressionPrimitives/DCP-JS/actions/workflows/release.yml/badge.svg)](https://github.com/DataCompressionPrimitives/DCP-JS/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](license.html)

**DCP-JS** is the TypeScript implementation of the Data Compression Primitives
project. It compiles to ES5 JavaScript and ships as ESM, CommonJS, a legacy
browser UMD bundle and TypeScript declarations, with no runtime dependencies and
no Node-specific APIs.

[Installing](install.html) | [Developing](develop.html) |
[Examples](examples.html) | [Implementations](implementations.html) |
[API Reference](api/) | [License](license.html)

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

The example prints `compression primitives: 22 -> 25 bytes` and produces the
same Huffman wire bytes as DCP-Java, DCP-Rust, DCP-Python, DCP-Ruby and DCP-Go:

```text
f371d0df381cb9da20319cf329b4d333a9e5bc8493fbc7c650
```

## Compatibility

| Target | Entry | Notes |
|---|---|---|
| ESM / bundlers / modern browsers | `dist/esm/index.js` | ES5 body with native modules |
| CommonJS / Node.js | `dist/cjs/index.js` | `require("@DataCompressionPrimitives/dcp-js")` |
| Legacy browser UMD | `umd/dcp.js` | ES5, exposes global `DCP` |
| TypeScript | `dist/types/index.d.ts` | Complete declarations |

Tested in CI on Node 18, 20, 22, 24 and 26, Bun, Deno 2 and a UMD sandbox.
Browser targets include current Chrome, Firefox, Safari/iOS and Edge plus the ES5
legacy bundle for older browsers such as IE11. No `Buffer`, `TextEncoder`,
`BigInt` or Node built-ins are required.

## Installation

GitHub Packages is the primary registry; no npmjs account is needed. See the
[installation guide](install.html) for registry configuration, GitHub Release
tarballs, local builds and local publishing.

```sh
# .npmrc
@DataCompressionPrimitives:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}

npm install @DataCompressionPrimitives/dcp-js
```

`unpkg` and `jsDelivr` only serve packages from the official npmjs registry, so
they do not serve DCP-JS. For a plain browser `<script>` tag use the UMD bundle
hosted on this documentation site:

```html
<script src="https://datacompressionprimitives.github.io/DCP-JS/umd/dcp.js"></script>
<script>
  const compressed = new DCP.HuffmanCodec().encode("compression primitives");
</script>
```

## Current scope

All library packages from the Java reference are implemented: core bit/stream
I/O, all integer/decimal/big-integer primitives, entropy models, statistical
and dictionary/columnar codecs, containers, symbols, succinct structures,
transforms, integrity and the signal, lossy, specialized, graphics, video,
audio and radio domain packages. Fixture-backed examples and the public
dataset fixtures are implemented under `examples/`; see
[Examples](examples.html) and [Implementations](implementations.html).

## License

MIT License. See [License](license.html).
