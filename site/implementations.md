---
layout: default
title: Implementations
---
# DCP-JS implementation status

DCP-JS is an active, incremental port of the Java reference implementation.
This page tracks the current status; the public API is exported from the
package root and documented in the [API Reference](api/).

| Area | Status | Notes |
|---|---|---|---|
| Core bit streams and I/O | Implemented | `Bit`, `BitBuffer`, metrics, byte-array/mock/channel streams, `SeekableChunkCodec`, errors |
| Core contracts | Implemented | `BitStreamCodec`, `BitStreamSerializable`, `ProgressiveHint` |
| Utilities | Implemented | Numeric helpers, `EntropyUtil`, `BitUtil`, `ZigZagUtil`, `Mix64Util` |
| Fixed-width integers | Implemented | `UnsignedInteger`, `Integer`, `VarUnsignedInteger`, `BitStreamCodecSupport` |
| Decimal and big integers | Implemented | `Decimal`, `BigDecimal`, `BigInteger`, `BigUnsignedInteger` (pure-JS arbitrary precision bits) |
| Variable-length integers | Implemented | Boolean, Boldi-Vigna, Elias Delta/Gamma/Omega, Golomb, Gamma Golomb, Rice, Exponential Golomb, Fibonacci, Even-Rodeh, Levenshtein, Comma, Taboo, Escape, Start-Stop, Adaptive Rice, Unary, Base-128 |
| Entropy models | Implemented | Adaptive frequency model, ANS frequency table, arithmetic engine, latent entropy models and residual codec |
| Statistical codecs | Implemented | Huffman, canonical/adaptive Huffman, Shannon-Fano, Tunstall, BWT, token arithmetic, arithmetic/range, ANS, interleaved ANS, tANS, ACB, CABAC, DMC, CTW, PPM, N-gram |
| Dictionary/columnar codecs | Implemented | RLE, MTF, BPE, LZ77/LZ, LZW, Snappy, Zstandard, Brotli, Delta, ALP, FSST, FOR, byte-stream split, Roaring, DCB/DCZ, shared-dictionary transport, Morse, Smaz, Varicode, variable-name |
| Containers and serializers | Implemented | Arrays, maps/objects, iterators, symbols/tries, `SymbolTable`, `SymbolSequenceCodec` |
| Succinct and transforms | Implemented | Rank/select bit vector, wavelet tree, compressed queries, chained codecs, transform graphs |
| Integrity | Implemented | Configurable CRC and SHA-256 |
| Domain primitives | Implemented | Signal transforms, lossy, specialized, graphics, video, audio and radio |
| Runtime compatibility | Implemented | Node 18?26, Bun, Deno, ES5 UMD browsers, ESM and CommonJS |
| Fixture-backed examples | Implemented | All Java example workflows, public dataset fixtures and fixture-backed tests under `examples/` and `test/examples_*.test.ts` |
