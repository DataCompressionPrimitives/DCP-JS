---
layout: default
title: Examples
---
# DCP-JS examples

Runnable TypeScript examples and fixture-backed tests live under `examples/`
and `test/examples_*.test.ts`. They compile to `dist/examples` and import the
library through the `dcp-js` package entry.

## Inventory

| Example | TypeScript entry point | Notes |
|---|---|---|
| DNA | `DnaCompressionExample` | TP53 `NM_000546.6:1-500`; symbol multiton/iterator and `SymbolSequenceCodec` |
| PNG decode/write | `PngDecoder`, `PngWriter`, `PngDecodingExample` | Non-interlaced 8-bit grayscale/RGB/RGBA; CRC, filters and pure-JS zlib |
| JPEG encode | `JpegEncoder`, `JpegEncodingExample` | Baseline grayscale JPEG with DCT, quantization, standard Huffman and bit stuffing |
| JPEG 2000 | `Jpeg2000Encoder`, `Jpeg2000Example` | Simplified `DCPJ2K` wavelet codec with CDF 9/7 lifting and range coding |
| LVQ image | `LvqImageExample` | Adaptive LVQ codebook and packed index stream |
| MP3 audio | `Mp3AudioExample` | Simplified 576-sample DCT/quantization/range pipeline and PCM WAV reader |
| MP4 video | `Mp4BpFrameExample` | I/B/P GOP with motion prediction, LZ/range residuals and display/coding order |
| VVC video | `VvcFrameCodec`, `VvcFrameExample` | Simplified VVC-style intra frame with quadtree, prediction and deblocking |
| Next-gen video | `NextGenVideoExample` | MP4 B/P + VVC intra with latent conditioning, blended refresh and film grain |
| Audio/radio | `NextGenRadioAudioExample` | RVQ, progressive hints, sinusoidal vocoder, APRS Base-91, FT8 CRC/LDPC and XOR fountain |
| Shared-dictionary telemetry | `SharedDictionaryTelemetryExample` | Baseline dictionary and sparse residual frames through RFC 9842 DCZ/DCB |
| Codec showcase | `CodecShowcaseExample` | Core and extended codecs on synthetic and public fixture bytes |
| Teapot mesh/splat/graph/fountain | `TeapotMeshCompressionExample`, `TeapotSplatLodExample`, `TeapotGraphCompressionExample`, `TeapotSplatFountainExample` | Utah teapot OBJ parse, Morton/FOR, splats, graph compression and fountain LOD |
| Event-camera Morton | `EventCameraMortonExample` | Sparse event stream, 3D Morton order and quadtree timestamp deltas |
| Tensor-train / SIREN | `TensorTrainCoordinateExample`, `SirenCoordinateExample` | Quantized TT cores/queries and quantized SIREN coordinate model |

## Run

```sh
npm run build
npm run test:compile
node build/scripts/run-tests.js
```

Fixture-backed tests are included in the default test and coverage runs. Public
fixtures under `examples/resources/public/` mirror the other DCP
implementations; see their README for attribution.

## Scope

Examples are realistic, testable DCP demonstrations rather than production
format SDKs: PNG decoding covers non-interlaced 8-bit grayscale/RGB/RGBA,
JPEG is baseline grayscale, JPEG 2000 is the simplified `DCPJ2K` pipeline, and
MP3/VVC/MP4 are simplified DCP pipelines using library primitives.
