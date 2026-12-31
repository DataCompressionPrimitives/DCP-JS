// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  AnsCodec,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  CanonicalHuffmanCodec,
  InvalidArgumentError,
  LzCodec,
  LzwCodec,
  RangeCodec
} from "../dist/esm/index.js";
import { ExampleMetrics } from "../dist/examples/example_metrics.js";
import { ExampleStreams } from "../dist/examples/example_streams.js";
import { CodecShowcaseExample } from "../dist/examples/core_codec_showcase.js";
import {
  DNASymbol,
  DnaCompressionExample,
  TP53_FRAGMENT
} from "../dist/examples/dna_compression_example.js";
import { Mp3AudioExample } from "../dist/examples/mp3_audio_example.js";
import {
  SirenCoordinateExample,
  SirenCoordinateModel
} from "../dist/examples/siren_coordinate_example.js";
import {
  TensorTrainCoordinateExample,
  TensorTrainCoordinateResult
} from "../dist/examples/tensor_train_coordinate_example.js";

function fixtureBytes(...parts) {
  return new Uint8Array(readFileSync(join(process.cwd(), "examples/resources/public", ...parts)));
}

function bytesToText(bytes) {
  return Buffer.from(bytes).toString("utf8");
}

function makeWav8(samples, channels) {
  const channelCount = channels || 1;
  const dataSize = samples.length;
  const total = 12 + 8 + 16 + 8 + dataSize;
  const bytes = new Uint8Array(total);
  const writeAscii = (offset, text) => {
    for (let index = 0; index < text.length; index++) {
      bytes[offset + index] = text.charCodeAt(index);
    }
  };
  const writeU16 = (offset, value) => {
    bytes[offset] = value & 0xff;
    bytes[offset + 1] = (value >>> 8) & 0xff;
  };
  const writeU32 = (offset, value) => {
    bytes[offset] = value & 0xff;
    bytes[offset + 1] = (value >>> 8) & 0xff;
    bytes[offset + 2] = (value >>> 16) & 0xff;
    bytes[offset + 3] = (value >>> 24) & 0xff;
  };
  writeAscii(0, "RIFF");
  writeU32(4, total - 8);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  writeU32(16, 16);
  writeU16(20, 1);
  writeU16(22, channelCount);
  writeU32(24, 8000);
  writeU32(28, 8000 * channelCount);
  writeU16(32, channelCount);
  writeU16(34, 8);
  writeAscii(36, "data");
  writeU32(40, dataSize);
  for (let index = 0; index < dataSize; index++) {
    bytes[44 + index] = samples[index] & 0xff;
  }
  return bytes;
}

test("ExampleMetrics computes psnr, snr and relative error", () => {
  const identicalImage = [10, 20, 30, 40];
  assert.equal(ExampleMetrics.psnr(identicalImage, identicalImage), Infinity);
  const noisyImage = [12, 18, 33, 37];
  const psnr = ExampleMetrics.psnr(identicalImage, noisyImage);
  assert.ok(Number.isFinite(psnr) && psnr > 0.0);
  const expectedPsnr = 10.0 * Math.log10((255.0 * 255.0) / (26.0 / 4.0));
  assert.ok(Math.abs(psnr - expectedPsnr) < 1e-12);
  assert.equal(ExampleMetrics.psnr(new Uint8Array([1, 2]), new Uint8Array([1, 2])), Infinity);
  assert.throws(() => ExampleMetrics.psnr(identicalImage, [1, 2]), InvalidArgumentError);
  assert.throws(() => ExampleMetrics.psnr(null, identicalImage), InvalidArgumentError);
  assert.throws(() => ExampleMetrics.psnr(identicalImage, null), InvalidArgumentError);
  assert.ok(Number.isNaN(ExampleMetrics.psnr([], [])));

  const originalAudio = [100, -100, 200];
  const reconstructedAudio = [110, -90, 190];
  const snr = ExampleMetrics.snr(originalAudio, reconstructedAudio);
  assert.ok(Number.isFinite(snr) && snr > 0.0);
  assert.ok(Math.abs(snr - 10.0 * Math.log10(60000.0 / 300.0)) < 1e-12);
  assert.equal(ExampleMetrics.snr(originalAudio, originalAudio), Infinity);
  assert.equal(ExampleMetrics.snr([], []), Infinity);
  assert.throws(() => ExampleMetrics.snr(originalAudio, [100, -100]), InvalidArgumentError);
  assert.throws(() => ExampleMetrics.snr(null, originalAudio), InvalidArgumentError);
  assert.throws(() => ExampleMetrics.snr(originalAudio, null), InvalidArgumentError);

  const expected = [1.0, 2.0];
  assert.equal(ExampleMetrics.relativeError(expected, expected), 0.0);
  const relative = ExampleMetrics.relativeError(expected, [1.5, 1.5]);
  assert.ok(Math.abs(relative - Math.sqrt(0.5 / 5.0)) < 1e-12);
  assert.equal(ExampleMetrics.relativeError([0.0, 0.0], [1.0, 1.0]), 0.0);
  assert.equal(ExampleMetrics.relativeError([], []), 0.0);
  assert.throws(() => ExampleMetrics.relativeError(expected, [1.0]), InvalidArgumentError);
  assert.throws(() => ExampleMetrics.relativeError(null, expected), InvalidArgumentError);
  assert.throws(() => ExampleMetrics.relativeError(expected, null), InvalidArgumentError);
});

test("ExampleStreams round-trips codecs and accepts Uint8Array or number[] data", () => {
  const payload = new Uint8Array(Buffer.from("example streams payload example streams payload example streams payload example streams payload ", "utf8"));
  const codec = new RangeCodec();
  const encoded = ExampleStreams.encode(codec, payload);
  const decoded = ExampleStreams.decode(codec, encoded, payload.length);
  assert.deepEqual(decoded, payload);

  const encodedFromArray = ExampleStreams.encode(codec, Array.from(payload));
  assert.deepEqual(ExampleStreams.decode(codec, encodedFromArray, payload.length), payload);

  const hint = payload.length;
  const encodedHint = ExampleStreams.encode(codec, hint, payload);
  assert.deepEqual(ExampleStreams.decode(codec, hint, encodedHint), payload);

  assert.throws(() => ExampleStreams.encode(codec, null), InvalidArgumentError);
  assert.throws(() => ExampleStreams.encode(null, payload), InvalidArgumentError);
  assert.throws(() => ExampleStreams.decode(codec, null, 0), InvalidArgumentError);
  assert.throws(() => ExampleStreams.decode(null, encoded, payload.length), InvalidArgumentError);
});

test("ExampleStreams varints match Base-128 ZigZag wire format and streaming APIs", () => {
  assert.deepEqual(Array.from(ExampleStreams.toVarints([0])), [0x00]);
  assert.deepEqual(Array.from(ExampleStreams.toVarints([-1])), [0x01]);
  assert.deepEqual(Array.from(ExampleStreams.toVarints([1])), [0x02]);
  assert.deepEqual(Array.from(ExampleStreams.toVarints([127])), [0xfe, 0x01]);
  assert.deepEqual(Array.from(ExampleStreams.toVarints([128])), [0x80, 0x02]);
  assert.deepEqual(Array.from(ExampleStreams.toVarints([16384])), [0x80, 0x80, 0x02]);
  assert.deepEqual(Array.from(ExampleStreams.toVarints([-2147483648])), [0xff, 0xff, 0xff, 0xff, 0x0f]);
  assert.deepEqual(Array.from(ExampleStreams.toVarints([2147483647])), [0xfe, 0xff, 0xff, 0xff, 0x0f]);

  const values = [-2147483648, -1000, -1, 0, 1, 127, 128, 16384, 2147483647];
  const encodedValues = ExampleStreams.toVarints(values);
  assert.deepEqual(ExampleStreams.fromVarints(encodedValues, values.length), values);

  let stream = new Uint8Array(0);
  for (let index = 0; index < values.length; index++) {
    stream = ExampleStreams.writeVarint(stream, values[index]);
  }
  assert.deepEqual(stream, encodedValues);

  const list = [];
  for (let index = 0; index < values.length; index++) {
    ExampleStreams.writeVarint(list, values[index]);
  }
  assert.deepEqual(new Uint8Array(list), encodedValues);

  const position = [0];
  for (let index = 0; index < values.length; index++) {
    assert.equal(ExampleStreams.readVarint(encodedValues, position), values[index]);
  }
  assert.equal(position[0], encodedValues.length);

  const first = ExampleStreams.readVarint(encodedValues, 0);
  assert.equal(first.value, values[0]);
  assert.equal(first.nextPosition, 5);

  assert.throws(() => ExampleStreams.toVarints(null), InvalidArgumentError);
  assert.throws(() => ExampleStreams.toVarints([2147483648]), InvalidArgumentError);
  assert.throws(() => ExampleStreams.toVarints([-2147483649]), InvalidArgumentError);
  assert.throws(() => ExampleStreams.fromVarints(null, 1), InvalidArgumentError);
  assert.throws(() => ExampleStreams.fromVarints(new Uint8Array(0), -1), InvalidArgumentError);
  assert.throws(() => ExampleStreams.fromVarints(new Uint8Array([0x80]), 1), InvalidArgumentError);
  assert.throws(
    () => ExampleStreams.fromVarints(new Uint8Array([0x80, 0x80, 0x80, 0x80, 0x80, 0]), 1),
    InvalidArgumentError
  );
  assert.throws(
    () => ExampleStreams.fromVarints(new Uint8Array([0x80, 0x80, 0x80, 0x80, 0x20]), 1),
    InvalidArgumentError
  );
  assert.throws(() => ExampleStreams.fromVarints(new Uint8Array([0xff, 0xff, 0xff, 0xff, 0x7f]), 1), InvalidArgumentError);
  assert.throws(() => ExampleStreams.writeVarint(null, 1), InvalidArgumentError);
  assert.throws(() => ExampleStreams.writeVarint(new Uint8Array(0), 2147483648), InvalidArgumentError);
  assert.throws(() => ExampleStreams.readVarint(null, [0]), InvalidArgumentError);
  assert.throws(() => ExampleStreams.readVarint(new Uint8Array([1]), [1]), InvalidArgumentError);
  assert.throws(() => ExampleStreams.readVarint(new Uint8Array(0), []), InvalidArgumentError);
  assert.throws(() => ExampleStreams.readVarint(new Uint8Array([0x80]), 0), InvalidArgumentError);
});

test("DnaCompressionExample encodes TP53 symbols and round-trips", () => {
  assert.equal(TP53_FRAGMENT.length, 500);
  assert.equal(DnaCompressionExample.TP53_FRAGMENT, TP53_FRAGMENT);
  const encoded = DnaCompressionExample.encode(TP53_FRAGMENT);
  const decoded = DnaCompressionExample.decode(encoded);
  assert.equal(decoded, TP53_FRAGMENT);
  assert.ok(encoded.length < TP53_FRAGMENT.length / 2);

  const symbols = DnaCompressionExample.strand(TP53_FRAGMENT);
  assert.equal(symbols.length, 500);
  assert.equal(symbols[0], DNASymbol.C);
  assert.equal(DnaCompressionExample.bases(symbols), TP53_FRAGMENT);

  assert.equal(DNASymbol.A.indexValue(), 0);
  assert.equal(DNASymbol.C.indexValue(), 0);
  assert.equal(DNASymbol.A.key(), 0);
  assert.equal(DNASymbol.C.key(), 1);
  assert.notEqual(DNASymbol.A, DNASymbol.C);
  assert.equal(DNASymbol.fromBase("A"), DNASymbol.A);
  assert.equal(DNASymbol.fromKey(2), DNASymbol.G);
  assert.equal(DNASymbol.fromIndex(3), DNASymbol.T);
  assert.equal(DNASymbol.G.toString(), "G");
  assert.throws(() => DNASymbol.fromBase("X"), InvalidArgumentError);
  assert.throws(() => DNASymbol.fromKey(4), InvalidArgumentError);
  assert.throws(() => DNASymbol.fromIndex(-1), InvalidArgumentError);

  const alphabet = DNASymbol.alphabet();
  assert.equal(alphabet.size(), 4);
  const expectedByBase = { A: DNASymbol.A, C: DNASymbol.C, G: DNASymbol.G, T: DNASymbol.T };
  const basesList = ["A", "C", "G", "T"];
  for (let index = 0; index < basesList.length; index++) {
    const base = basesList[index];
    const expectedSymbol = expectedByBase[base];
    assert.equal(alphabet.get(base), expectedSymbol);
    assert.equal(alphabet.keyOf(expectedSymbol), base);
    assert.equal(alphabet.intern(base), expectedSymbol);
  }
  assert.equal(alphabet.size(), 4);

  const output = new ByteArrayBitOutputStream();
  DNASymbol.A.writeTo(output);
  DNASymbol.C.writeTo(output);
  DNASymbol.G.writeTo(output);
  DNASymbol.T.writeTo(output);
  const wire = output.toByteArray();
  assert.deepEqual(Array.from(wire), [0x1b]);
  const input = new ByteArrayBitInputStream(wire);
  const decodedSymbols = [
    DNASymbol.readSymbol(input),
    DNASymbol.readSymbol(input),
    DNASymbol.readSymbol(input),
    DNASymbol.readSymbol(input)
  ];
  assert.deepEqual(decodedSymbols, [DNASymbol.A, DNASymbol.C, DNASymbol.G, DNASymbol.T]);

  const emptyEncoded = DnaCompressionExample.encode("");
  assert.equal(DnaCompressionExample.decode(emptyEncoded), "");
  const singleEncoded = DnaCompressionExample.encode("G");
  assert.equal(DnaCompressionExample.decode(singleEncoded), "G");
  assert.equal(DnaCompressionExample.bases([DNASymbol.G]), "G");

  const summary = DnaCompressionExample.run();
  assert.equal(summary.bases, 500);
  assert.equal(summary.encodedBytes, encoded.length);
  assert.equal(summary.roundTrip, true);

  assert.throws(() => DnaCompressionExample.strand("AX"), InvalidArgumentError);
  assert.throws(() => DnaCompressionExample.encode("AX"), InvalidArgumentError);
  assert.throws(() => DnaCompressionExample.decode(null), InvalidArgumentError);
  assert.throws(() => DnaCompressionExample.bases(null), InvalidArgumentError);
  assert.throws(() => DnaCompressionExample.bases([null]), InvalidArgumentError);
  assert.throws(() => DNASymbol.readSymbol(null), InvalidArgumentError);
  assert.throws(() => DNASymbol.readSymbol(new ByteArrayBitInputStream(new Uint8Array(0))), Error);
  assert.throws(() => DNASymbol.A.writeTo(null), InvalidArgumentError);
  assert.throws(() => DnaCompressionExample.decode(new Uint8Array([0xff, 0xff, 0xff, 0xff])), Error);
});

test("Mp3AudioExample encodes synthetic audio and bed.wav fixture", () => {
  const original = Mp3AudioExample.sampleAudio(8000, Mp3AudioExample.FRAME_SIZE * 4);
  assert.equal(original.length, 2304);
  const encoded = Mp3AudioExample.encode(original);
  assert.deepEqual(Array.from(encoded.slice(0, 7)), [0x44, 0x43, 0x50, 0x4d, 0x50, 0x33, 0x01]);
  const decoded = Mp3AudioExample.decode(encoded);
  assert.equal(decoded.length, original.length);
  const snr = Mp3AudioExample.snr(original, decoded);
  assert.ok(snr > 20.0, "synthetic audio SNR too low: " + snr);
  assert.ok(encoded.length < original.length * 2);

  const summary = Mp3AudioExample.run();
  assert.equal(summary.samples, original.length);
  assert.equal(summary.rawPcmBytes, original.length * 2);
  assert.equal(summary.encodedBytes, encoded.length);
  assert.ok(summary.snr > 20.0);

  const wav = fixtureBytes("speech-commands", "bed.wav");
  const originalWav = Mp3AudioExample.readMonoWav(wav);
  assert.ok(originalWav.length > 1000);
  const encodedWav = Mp3AudioExample.encode(originalWav);
  const decodedWav = Mp3AudioExample.decode(encodedWav);
  assert.equal(decodedWav.length, originalWav.length);
  const snrWav = Mp3AudioExample.snr(originalWav, decodedWav);
  assert.ok(snrWav > 15.0, "public WAV audio SNR too low: " + snrWav);
  assert.ok(encodedWav.length < originalWav.length * 2);

  const wav8 = makeWav8([0, 128, 255, 64], 1);
  assert.deepEqual(Mp3AudioExample.readMonoWav(wav8), [-128, 0, 127, -64]);
  const wav8Stereo = makeWav8([0, 255, 128, 0], 2);
  assert.deepEqual(Mp3AudioExample.readMonoWav(wav8Stereo), [0, -64]);

  assert.throws(() => Mp3AudioExample.sampleAudio(0, 10), Error);
  assert.throws(() => Mp3AudioExample.encode(null), InvalidArgumentError);
  assert.throws(() => Mp3AudioExample.decode(null), InvalidArgumentError);
  assert.throws(
    () => Mp3AudioExample.decode(new Uint8Array(Buffer.from("BADMAGIC\x00\x00\x00\x00", "binary"))),
    InvalidArgumentError
  );
  assert.throws(() => Mp3AudioExample.decode(new Uint8Array([0x44, 0x43, 0x50])), InvalidArgumentError);
  const highCount = new Uint8Array(11);
  highCount.set(Mp3AudioExample.MAGIC, 0);
  highCount[7] = 0xff;
  highCount[8] = 0xff;
  highCount[9] = 0xff;
  highCount[10] = 0xff;
  assert.throws(() => Mp3AudioExample.decode(highCount), InvalidArgumentError);
  assert.throws(() => Mp3AudioExample.readMonoWav(new Uint8Array(Buffer.from("RIFF"))), InvalidArgumentError);
  const riffOnly = new Uint8Array(12);
  riffOnly.set(Buffer.from("RIFF"));
  assert.throws(() => Mp3AudioExample.readMonoWav(riffOnly), InvalidArgumentError);
});

test("SirenCoordinateExample trains and evaluates quantized model", () => {
  const model = SirenCoordinateExample.train();
  assert.ok(model instanceof SirenCoordinateModel);
  assert.ok(model.finalLoss() < model.initialLoss());
  assert.ok(Number.isFinite(model.evaluate(0.25)));
  assert.equal(model.parameterCount(), 48);
  assert.equal(model.inputWeights.length, 16);
  assert.equal(model.inputBiases.length, 16);
  assert.equal(model.outputWeights.length, 16);

  const summary = SirenCoordinateExample.run();
  assert.equal(summary.parameters, 48);
  assert.ok(summary.finalLoss < summary.initialLoss);
  assert.ok(Number.isFinite(summary.sample));
  assert.ok(Math.abs(summary.target - Math.sin(Math.PI * 0.25)) <= 1e-12);
});

test("TensorTrainCoordinateExample runs quantized packing and queries", () => {
  const result = TensorTrainCoordinateExample.run();
  assert.ok(result instanceof TensorTrainCoordinateResult);
  assert.equal(result.gridSize, 16);
  assert.equal(result.parameterCount, 96);
  assert.ok(result.packedBytes > 0);
  assert.equal(result.queryCount, 6);
  assert.equal(result.packRoundTrip, true);
  assert.ok(result.maxAbsError < 0.5, "max abs error too high: " + result.maxAbsError);
  assert.ok(result.coreVersusDenseError < 1.0e-9);
});

test("CodecShowcaseExample round-trips synthetic payload and JPEG fixture", () => {
  const payload = CodecShowcaseExample.samplePayload();
  const expectedPayloadLength = 120 * "Data compression primitives: streaming codecs, symbols and math. ".length;
  assert.ok(payload.length > 7000);
  assert.equal(bytesToText(payload).length, expectedPayloadLength);
  assert.equal(payload.length, expectedPayloadLength);

  const rows = CodecShowcaseExample.run();
  assert.equal(rows.length, 8);
  const expectedNames = [
    "HuffmanCodec",
    "CanonicalHuffmanCodec",
    "RangeCodec",
    "LzCodec",
    "LzwCodec",
    "BrotliCodec",
    "SnappyCodec",
    "ZstandardCodec"
  ];
  for (let index = 0; index < rows.length; index++) {
    assert.equal(rows[index].name, expectedNames[index]);
    assert.equal(rows[index].inputBytes, payload.length);
    assert.ok(rows[index].encodedBytes > 0);
    assert.equal(rows[index].roundTrip, true);
  }
  assert.equal(CodecShowcaseExample.verifyRoundTrips(), true);
  assert.equal(CodecShowcaseExample.roundTrip(CodecShowcaseExample.codecs()[2], payload), true);

  const extendedPayload = new Uint8Array(Buffer.from(
    "Extended codecs: Tunstall, PPM, ACB, CTW, BPE, ANS, adaptive Huffman and " +
      "interleaved ANS compress symbolic and textual streams. ",
    "utf8"
  ));
  const extended = CodecShowcaseExample.extendedCodecs();
  assert.equal(extended.length, 8);
  for (let index = 0; index < extended.length; index++) {
    const codec = extended[index];
    const encoded = ExampleStreams.encode(codec, extendedPayload);
    const decoded = ExampleStreams.decode(codec, encoded, extendedPayload.length);
    assert.deepEqual(decoded, extendedPayload, CodecShowcaseExample.codecName(codec));
  }

  const jpeg = fixtureBytes("libjpeg-turbo", "testorig.jpg");
  assert.ok(jpeg.length > 1000);
  assert.equal(jpeg[0], 0xff);
  assert.equal(jpeg[1], 0xd8);
  let compressed = 0;
  const coreCodecs = CodecShowcaseExample.codecs();
  for (let index = 0; index < coreCodecs.length; index++) {
    const codec = coreCodecs[index];
    const encoded = ExampleStreams.encode(codec, jpeg);
    const decoded = ExampleStreams.decode(codec, encoded, jpeg.length);
    assert.deepEqual(decoded, jpeg, CodecShowcaseExample.codecName(codec));
    if (encoded.length < jpeg.length) {
      compressed++;
    }
  }
  assert.ok(compressed >= 1);
});

test("CodecShowcaseExample round-trips public real format fixtures", () => {
  const mp4 = fixtureBytes("videolan", "90rotation.mp4");
  assert.ok(mp4.length > 1000);
  assert.equal(bytesToText(mp4.slice(4, 8)), "ftyp");

  const vvc = fixtureBytes("videolan", "bbb_360p.vvc");
  assert.ok(vvc.length > 1000);
  let hasStartCode = false;
  for (let index = 0; index + 3 < vvc.length; index++) {
    if (vvc[index] === 0 && vvc[index + 1] === 0 && vvc[index + 2] === 0 && vvc[index + 3] === 1) {
      hasStartCode = true;
      break;
    }
  }
  assert.equal(hasStartCode, true);

  const j2k = fixtureBytes("openjpeg", "gray.j2k");
  assert.ok(j2k.length > 20);
  assert.equal(j2k[0], 0xff);
  assert.equal(j2k[1], 0x4f);

  const codecs = [
    new RangeCodec(),
    new LzCodec(),
    new LzwCodec(),
    new CanonicalHuffmanCodec(),
    new AnsCodec()
  ];
  const fixtures = [mp4, vvc, j2k];
  for (let fixtureIndex = 0; fixtureIndex < fixtures.length; fixtureIndex++) {
    const fixture = fixtures[fixtureIndex];
    for (let codecIndex = 0; codecIndex < codecs.length; codecIndex++) {
      const codec = codecs[codecIndex];
      const encoded = ExampleStreams.encode(codec, fixture);
      const decoded = ExampleStreams.decode(codec, encoded, fixture.length);
      assert.deepEqual(decoded, fixture);
    }
  }
});
