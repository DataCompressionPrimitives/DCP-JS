// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";

import { InvalidArgumentError, InvalidStateError } from "../dist/esm/errors.js";
import { ProgressiveHint } from "../dist/esm/progressive_hint.js";
import { ByteArrayBitInputStream } from "../dist/esm/io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../dist/esm/io/impl/byte_array_bit_output_stream.js";

import { FilmGrainSideChannel } from "../dist/esm/video/film_grain_side_channel.js";
import { LatentTemporalConditioner } from "../dist/esm/video/latent_temporal_conditioner.js";

import { FactorizedRvq, FactorizedRvqResult } from "../dist/esm/audio/factorized_rvq.js";
import { SemanticAudioRvq, SemanticAudioRvqFrame } from "../dist/esm/audio/semantic_audio_rvq.js";
import {
  SinusoidalVocoder,
  SinusoidalVocoderFrame,
  SinusoidalVocoderSinusoid
} from "../dist/esm/audio/sinusoidal_vocoder.js";

import { AprsBase91 } from "../dist/esm/radio/aprs_base91.js";
import { Ft8CrcFrame } from "../dist/esm/radio/ft8_crc_frame.js";
import { Ft8Ldpc } from "../dist/esm/radio/ft8_ldpc.js";
import {
  XorFountainCodec,
  XorFountainDecoder,
  XorFountainHint,
  XorFountainStreamCodec,
  XorFountainSymbol
} from "../dist/esm/radio/xor_fountain_codec.js";

function hexOf(bytes) {
  let text = "";
  for (let index = 0; index < bytes.length; index++) {
    const part = (bytes[index] & 0xff).toString(16);
    text += part.length < 2 ? "0" + part : part;
  }
  return text;
}

function bytesFromHex(text) {
  const bytes = new Uint8Array(text.length / 2);
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = parseInt(text.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function snr(expected, actual) {
  let signal = 0.0;
  let noise = 0.0;
  for (let index = 0; index < expected.length; index++) {
    signal += expected[index] * expected[index];
    const difference = expected[index] - actual[index];
    noise += difference * difference;
  }
  if (noise === 0.0) return 99.0;
  return 10.0 * Math.log10(signal / noise);
}

test("video: film grain deterministic samples and validation", () => {
  const grain = new FilmGrainSideChannel(100, 64, 42);
  assert.equal(grain.intensity(), 100);
  assert.equal(grain.correlation(), 64);
  assert.equal(grain.seed(), 42);
  const expected = [145, 120, 117, 144, 153, 142, 135, 151, 121, 121, 149, 150, 106, 103, 99, 155];
  assert.deepEqual(grain.generate(16), expected);
  assert.deepEqual(grain.generate(16), expected);
  for (const sample of expected) assert.ok(sample >= 0 && sample <= 255);
  assert.deepEqual(new FilmGrainSideChannel(0, 64, 1).generate(4), [128, 128, 128, 128]);
  assert.deepEqual(grain.generate(0), []);
  const bitsSeed = new FilmGrainSideChannel(100, 64, { hi: 0, lo: 42 });
  assert.deepEqual(bitsSeed.generate(16), expected);
  assert.deepEqual(bitsSeed.seed(), { hi: 0, lo: 42 });
  assert.throws(() => new FilmGrainSideChannel(-1, 0, 0), InvalidArgumentError);
  assert.throws(() => new FilmGrainSideChannel(256, 0, 0), InvalidArgumentError);
  assert.throws(() => new FilmGrainSideChannel(0, -1, 0), InvalidArgumentError);
  assert.throws(() => new FilmGrainSideChannel(0, 256, 0), InvalidArgumentError);
  assert.throws(() => new FilmGrainSideChannel(1.5, 0, 0), InvalidArgumentError);
  assert.throws(() => grain.generate(-1), InvalidArgumentError);
});

test("video: latent temporal conditioning and refresh blending", () => {
  const frames = new Array(32);
  for (let frame = 0; frame < 16; frame++) {
    frames[frame * 2] = frame * 100;
    frames[frame * 2 + 1] = frame * -50;
  }
  const latent = LatentTemporalConditioner.downsample8(frames, 2);
  assert.equal(latent.length, 4);
  assert.equal(latent[0], 350);
  assert.equal(latent[1], -175);
  const expanded = LatentTemporalConditioner.upsample8(latent, 16, 2);
  assert.equal(expanded.length, frames.length);
  for (let frame = 0; frame < 16; frame++) {
    assert.equal(expanded[frame * 2], latent[Math.floor(frame / 8) * 2]);
  }
  const inter = [1, 1, 2, 2, 3, 3];
  const intra = [9, 9, 8, 8, 7, 7];
  assert.deepEqual(
    LatentTemporalConditioner.blendRefresh(inter, intra, 2, [true, false, true]),
    [9, 9, 2, 2, 7, 7]
  );
  assert.throws(() => LatentTemporalConditioner.downsample8(null, 2), InvalidArgumentError);
  assert.throws(() => LatentTemporalConditioner.downsample8([1, 2, 3], 2), InvalidArgumentError);
  assert.throws(() => LatentTemporalConditioner.upsample8(null, 8, 2), InvalidArgumentError);
  assert.throws(() => LatentTemporalConditioner.upsample8([1, 2], 8, 0), InvalidArgumentError);
  assert.throws(() => LatentTemporalConditioner.upsample8([], 8, 2), InvalidArgumentError);
  assert.throws(
    () => LatentTemporalConditioner.blendRefresh(null, intra, 2, [true, false, true]),
    InvalidArgumentError
  );
  assert.throws(
    () => LatentTemporalConditioner.blendRefresh(inter, [1, 2], 2, [true, false, true]),
    InvalidArgumentError
  );
  assert.throws(
    () => LatentTemporalConditioner.blendRefresh(inter, intra, 2, [true, false]),
    InvalidArgumentError
  );
});

test("audio: factorized RVQ quantize, reconstruct and normalize", () => {
  const codebooks = [
    [[1, 0], [0, 1]],
    [[0.5, 0.5], [-0.5, 0.5]]
  ];
  const result = FactorizedRvq.quantize([1.25, 0.75], codebooks);
  assert.ok(result instanceof FactorizedRvqResult);
  assert.deepEqual(result.indices(), [0, 0]);
  assert.deepEqual(result.reconstruction(), [1.5, 0.5]);
  assert.deepEqual(FactorizedRvq.reconstruct(result.indices(), codebooks), [1.5, 0.5]);
  const exact = FactorizedRvq.quantize([1.0, 0.0], codebooks);
  assert.deepEqual(exact.indices(), [0, FactorizedRvq.SKIP]);
  assert.deepEqual(exact.reconstruction(), [1.0, 0.0]);
  assert.deepEqual(FactorizedRvq.reconstruct(exact.indices(), codebooks), [1.0, 0.0]);
  const normalized = FactorizedRvq.normalize([3, 4]);
  assert.ok(Math.abs(normalized[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(normalized[1] - 0.8) < 1e-6);
  assert.throws(() => FactorizedRvq.normalize(null), InvalidArgumentError);
  assert.throws(() => FactorizedRvq.normalize([0, 0]), InvalidArgumentError);
  assert.throws(() => FactorizedRvq.normalize([NaN]), InvalidArgumentError);
  assert.throws(() => FactorizedRvq.quantize(null, codebooks), InvalidArgumentError);
  assert.throws(() => FactorizedRvq.quantize([], codebooks), InvalidArgumentError);
  assert.throws(() => FactorizedRvq.quantize([1, 0], null), InvalidArgumentError);
  assert.throws(() => FactorizedRvq.quantize([1, 0], []), InvalidArgumentError);
  assert.throws(() => FactorizedRvq.quantize([1, 0], [null]), InvalidArgumentError);
  assert.throws(() => FactorizedRvq.quantize([1, 0], [[]]), InvalidArgumentError);
  assert.throws(() => FactorizedRvq.quantize([1, 0], [[[1]]]), InvalidArgumentError);
  assert.throws(() => FactorizedRvq.quantize([1, 0], [[[NaN, 0]]]), InvalidArgumentError);
  assert.throws(() => FactorizedRvq.reconstruct(null, codebooks), InvalidArgumentError);
  assert.throws(() => FactorizedRvq.reconstruct([1], codebooks), InvalidArgumentError);
  assert.throws(() => FactorizedRvq.reconstruct([2, 0], codebooks), InvalidArgumentError);
  assert.throws(
    () => FactorizedRvq.reconstruct([0, 0], [null, null]),
    InvalidArgumentError
  );
});

test("audio: semantic audio RVQ framing, hints and wire vector", () => {
  const semantic = [[1.0, 0.0], [0.0, 1.0]];
  const scales = [[[[0.5, 0.5]]], [[[0.25, 0.25]]]];
  const vector = [1.75, 0.75];
  const frame = SemanticAudioRvq.quantizeFrame(vector, semantic, scales);
  assert.ok(frame instanceof SemanticAudioRvqFrame);
  assert.equal(frame.dimension(), 2);
  assert.equal(frame.semanticIndex(), 0);
  assert.deepEqual(frame.scaleIndices(), [[0], [0]]);
  const prefixes = SemanticAudioRvq.progressiveReconstruction(frame, semantic, scales);
  assert.deepEqual(prefixes[0], [1.0, 0.0]);
  assert.deepEqual(prefixes[1], [1.5, 0.5]);
  assert.deepEqual(prefixes[2], [1.75, 0.75]);
  assert.deepEqual(SemanticAudioRvq.reconstruct(frame, semantic, scales), vector);
  const output = new ByteArrayBitOutputStream();
  SemanticAudioRvq.writeFrame(output, frame);
  const encoded = output.toBytes();
  assert.equal(hexOf(encoded), "0002000002010000010000");
  const decoded = SemanticAudioRvq.readFrame(new ByteArrayBitInputStream(encoded));
  assert.equal(decoded.dimension(), 2);
  assert.equal(decoded.semanticIndex(), 0);
  assert.deepEqual(decoded.scaleIndices(), [[0], [0]]);
  assert.deepEqual(SemanticAudioRvq.reconstruct(decoded, semantic, scales), vector);

  const exact = SemanticAudioRvq.quantizeFrame([1.0, 0.0], semantic, scales);
  assert.deepEqual(exact.scaleIndices(), [[FactorizedRvq.SKIP], [FactorizedRvq.SKIP]]);
  assert.deepEqual(SemanticAudioRvq.reconstruct(exact, semantic, scales), [1.0, 0.0]);
  const exactOutput = new ByteArrayBitOutputStream();
  SemanticAudioRvq.writeFrame(exactOutput, exact);
  const exactDecoded = SemanticAudioRvq.readFrame(
    new ByteArrayBitInputStream(exactOutput.toBytes())
  );
  assert.deepEqual(exactDecoded.scaleIndices(), [[-1], [-1]]);

  const semanticOnly = new ProgressiveHint(2, null, 0);
  const firstScale = new ProgressiveHint(2, null, 1);
  assert.equal(SemanticAudioRvq.progressiveReconstruction(frame, semantic, scales, semanticOnly).length, 1);
  assert.equal(SemanticAudioRvq.progressiveReconstruction(frame, semantic, scales, firstScale).length, 2);
  assert.deepEqual(
    SemanticAudioRvq.reconstruct(frame, semantic, scales, semanticOnly),
    [1.0, 0.0]
  );
  const prefix = SemanticAudioRvq.readFrame(new ByteArrayBitInputStream(encoded), firstScale);
  assert.equal(prefix.scaleIndices().length, 1);
  assert.deepEqual(prefix.scaleIndices(), [[0]]);
  const prefixOutput = new ByteArrayBitOutputStream();
  SemanticAudioRvq.writeFrame(prefixOutput, frame, firstScale);
  const prefixRead = SemanticAudioRvq.readFrame(
    new ByteArrayBitInputStream(prefixOutput.toBytes())
  );
  assert.equal(prefixRead.scaleIndices().length, 1);
  const semanticFrame = SemanticAudioRvq.readFrame(
    new ByteArrayBitInputStream(prefixOutput.toBytes()),
    semanticOnly
  );
  assert.equal(semanticFrame.scaleIndices().length, 0);
  assert.deepEqual(
    SemanticAudioRvq.reconstruct(semanticFrame, semantic, scales),
    [1.0, 0.0]
  );
  const semanticOutput = new ByteArrayBitOutputStream();
  SemanticAudioRvq.writeFrame(semanticOutput, frame, semanticOnly);
  const semanticRead = SemanticAudioRvq.readFrame(
    new ByteArrayBitInputStream(semanticOutput.toBytes())
  );
  assert.equal(semanticRead.scaleIndices().length, 0);

  assert.throws(() => SemanticAudioRvq.quantizeFrame(null, semantic, scales), InvalidArgumentError);
  assert.throws(() => SemanticAudioRvq.quantizeFrame([], semantic, scales), InvalidArgumentError);
  assert.throws(() => SemanticAudioRvq.quantizeFrame([NaN, 0], semantic, scales), InvalidArgumentError);
  assert.throws(() => SemanticAudioRvq.quantizeFrame(vector, null, scales), InvalidArgumentError);
  assert.throws(() => SemanticAudioRvq.quantizeFrame(vector, [], scales), InvalidArgumentError);
  assert.throws(
    () => SemanticAudioRvq.quantizeFrame(vector, [[1, 0, 0]], scales),
    InvalidArgumentError
  );
  assert.throws(() => SemanticAudioRvq.quantizeFrame(vector, semantic, null), InvalidArgumentError);
  assert.throws(
    () => SemanticAudioRvq.quantizeFrame(vector, semantic, [null]),
    InvalidArgumentError
  );
  assert.throws(
    () => SemanticAudioRvq.quantizeFrame(vector, semantic, [[[]]]),
    InvalidArgumentError
  );
  assert.throws(
    () => SemanticAudioRvq.quantizeFrame(vector, semantic, [[[null]]]),
    InvalidArgumentError
  );
  assert.throws(() => SemanticAudioRvq.reconstruct(null, semantic, scales), InvalidArgumentError);
  assert.throws(
    () => SemanticAudioRvq.reconstruct(new SemanticAudioRvqFrame(2, 2, [[0], [0]]), semantic, scales),
    InvalidArgumentError
  );
  assert.throws(
    () => SemanticAudioRvq.reconstruct(new SemanticAudioRvqFrame(2, 0, [[0], [0], [0]]), semantic, scales),
    InvalidArgumentError
  );
  assert.throws(() => SemanticAudioRvq.writeFrame(null, frame), InvalidArgumentError);
  assert.throws(
    () => SemanticAudioRvq.writeFrame(new ByteArrayBitOutputStream(), null),
    InvalidArgumentError
  );
  assert.throws(() => SemanticAudioRvq.readFrame(null), InvalidArgumentError);
  assert.throws(() => new SemanticAudioRvqFrame(0, 0, []), InvalidArgumentError);
  assert.throws(() => new SemanticAudioRvqFrame(2, -1, []), InvalidArgumentError);
  assert.throws(() => new SemanticAudioRvqFrame(2, 0, null), InvalidArgumentError);
  assert.throws(() => new SemanticAudioRvqFrame(2, 0, [null]), InvalidArgumentError);
  assert.throws(() => new SemanticAudioRvqFrame(2, 0, [[65535]]), InvalidArgumentError);
  assert.throws(
    () => SemanticAudioRvq.progressiveReconstruction(frame, semantic, scales, null),
    InvalidArgumentError
  );
  assert.throws(() => SemanticAudioRvq.reconstruct(frame, semantic, scales, null), InvalidArgumentError);
  assert.throws(
    () => SemanticAudioRvq.writeFrame(new ByteArrayBitOutputStream(), frame, null),
    InvalidArgumentError
  );
  assert.throws(
    () => SemanticAudioRvq.readFrame(new ByteArrayBitInputStream(new Uint8Array(0)), null),
    InvalidArgumentError
  );
});

test("audio: sinusoidal vocoder analysis, synthesis and framing", () => {
  const sampleRate = 8000;
  const frameLength = 256;
  const frequencies = [
    (14.0 * sampleRate) / frameLength,
    (35.0 * sampleRate) / frameLength,
    (54.0 * sampleRate) / frameLength
  ];
  const amplitudes = [12000.0, 6000.0, 3000.0];
  const phases = [0.3, -0.7, 1.1];
  const samples = new Array(frameLength);
  for (let sample = 0; sample < frameLength; sample++) {
    let value = 0.0;
    for (let tone = 0; tone < frequencies.length; tone++) {
      value +=
        amplitudes[tone] *
        Math.sin((2.0 * Math.PI * frequencies[tone] * sample) / sampleRate + phases[tone]);
    }
    samples[sample] = Math.round(value);
  }
  const frame = SinusoidalVocoder.analyze(samples, sampleRate, frequencies.length);
  assert.equal(frame.sampleCount(), frameLength);
  assert.equal(frame.sampleRate(), sampleRate);
  assert.equal(frame.sinusoids().length, frequencies.length);
  const matched = [false, false, false];
  for (const sinusoid of frame.sinusoids()) {
    for (let tone = 0; tone < frequencies.length; tone++) {
      if (!matched[tone] && Math.abs(sinusoid.frequencyHz() - frequencies[tone]) < 1.0) {
        matched[tone] = true;
        assert.ok(Math.abs(sinusoid.amplitude() - amplitudes[tone]) <= 50.0);
        break;
      }
    }
  }
  for (const found of matched) assert.ok(found);
  const synthesized = SinusoidalVocoder.synthesize(frame);
  assert.ok(snr(samples, synthesized) > 25.0);
  const output = new ByteArrayBitOutputStream();
  SinusoidalVocoder.encodeTo(output, frame);
  const encoded = output.toBytes();
  const decoded = SinusoidalVocoder.decodeFrom(new ByteArrayBitInputStream(encoded));
  assert.equal(decoded.sampleRate(), sampleRate);
  assert.equal(decoded.sampleCount(), frameLength);
  assert.equal(decoded.sinusoids().length, frequencies.length);
  assert.ok(snr(samples, SinusoidalVocoder.synthesize(decoded)) > 20.0);
  for (let tone = 0; tone < frame.sinusoids().length; tone++) {
    assert.ok(
      Math.abs(frame.sinusoids()[tone].frequencyHz() - decoded.sinusoids()[tone].frequencyHz()) <= 0.11
    );
  }
  const wireOutput = new ByteArrayBitOutputStream();
  SinusoidalVocoder.encodeTo(
    wireOutput,
    new SinusoidalVocoderFrame(8000, 16, [new SinusoidalVocoderSinusoid(100, 1000, 0)])
  );
  assert.equal(hexOf(wireOutput.toBytes()), "00001f4000000010010064000027108000");
  assert.throws(() => SinusoidalVocoder.analyze(null, 8000, 3), InvalidArgumentError);
  assert.throws(() => SinusoidalVocoder.analyze([], 8000, 3), InvalidArgumentError);
  assert.throws(() => SinusoidalVocoder.analyze(new Array(32).fill(0), 0, 3), InvalidArgumentError);
  assert.throws(() => SinusoidalVocoder.analyze(new Array(32).fill(0), 8000, 0), InvalidArgumentError);
  assert.throws(() => SinusoidalVocoder.analyze(new Array(32).fill(0), 8000, 65), InvalidArgumentError);
  assert.throws(() => SinusoidalVocoder.analyze(new Array(4).fill(0), 8000, 4), InvalidArgumentError);
  assert.throws(() => SinusoidalVocoder.synthesize(null), InvalidArgumentError);
  assert.throws(() => SinusoidalVocoder.encodeTo(null, frame), InvalidArgumentError);
  assert.throws(
    () => SinusoidalVocoder.encodeTo(new ByteArrayBitOutputStream(), null),
    InvalidArgumentError
  );
  assert.throws(() => SinusoidalVocoder.decodeFrom(null), InvalidArgumentError);
  assert.throws(() => new SinusoidalVocoderSinusoid(-1, 1, 0), InvalidArgumentError);
  assert.throws(() => new SinusoidalVocoderSinusoid(1, -1, 0), InvalidArgumentError);
  assert.throws(() => new SinusoidalVocoderSinusoid(1, 1, NaN), InvalidArgumentError);
  assert.throws(() => new SinusoidalVocoderSinusoid(Infinity, 1, 0), InvalidArgumentError);
  assert.throws(
    () => new SinusoidalVocoderFrame(0, 1, []),
    InvalidArgumentError
  );
  assert.throws(
    () => new SinusoidalVocoderFrame(8000, 0, []),
    InvalidArgumentError
  );
  assert.throws(
    () => new SinusoidalVocoderFrame(8000, 1, [null]),
    InvalidArgumentError
  );
});

test("radio: APRS Base-91 encode/decode and validation", () => {
  assert.equal(AprsBase91.encode(0, 4), "!!!!");
  assert.equal(AprsBase91.decode("!!!!"), 0);
  for (const value of [1, 90, 91, 123456, 753570]) {
    const encoded = AprsBase91.encode(value, 4);
    assert.equal(encoded.length, 4);
    assert.equal(AprsBase91.decode(encoded), value);
    const first = encoded.charCodeAt(0);
    assert.ok(first >= 33 && first <= 123);
  }
  assert.equal(AprsBase91.encode(123456789, 9), '!!!!"ilI"');
  assert.equal(AprsBase91.decode('!!!!"ilI"'), 123456789);
  assert.equal(AprsBase91.decode("!!!!!"), 0);
  assert.equal(AprsBase91.decode("!!!!!!!!!!"), 0);
  const large = { hi: 0x00000005, lo: 0xf5e100ff };
  const encodedLarge = AprsBase91.encode(large, 9);
  assert.deepEqual(AprsBase91.decodeLongBits(encodedLarge), large);
  assert.throws(() => AprsBase91.encode(-1, 4), InvalidArgumentError);
  assert.throws(() => AprsBase91.encode(0, 0), InvalidArgumentError);
  assert.throws(() => AprsBase91.encode(0, 11), InvalidArgumentError);
  assert.throws(() => AprsBase91.encode(0, 10), InvalidArgumentError);
  assert.throws(() => AprsBase91.encode(91 * 91, 2), InvalidArgumentError);
  assert.throws(() => AprsBase91.encode({ hi: 0x80000000, lo: 0 }, 4), InvalidArgumentError);
  assert.throws(() => AprsBase91.decode(null), InvalidArgumentError);
  assert.throws(() => AprsBase91.decode(""), InvalidArgumentError);
  assert.throws(() => AprsBase91.decode("!!!!!!!!!!!"), InvalidArgumentError);
  assert.throws(() => AprsBase91.decode("!!!! "), InvalidArgumentError);
  assert.throws(() => AprsBase91.decode("{{{{{{{{{{"), InvalidArgumentError);
});

test("radio: FT8 CRC framing known vectors and validation", () => {
  const published = [0x00, 0x00, 0x00, 0x20, 0x4d, 0xef, 0x1a, 0x8a, 0x19, 0x88];
  const payload = [];
  for (let bit = 0; bit < 77; bit++) {
    payload.push((((published[Math.floor(bit / 8)] & 0xff) >>> (7 - (bit % 8))) & 1) !== 0);
  }
  assert.equal(Ft8CrcFrame.computeCrc(payload), 0xb2e);
  const message = Ft8CrcFrame.appendCrc(payload);
  assert.equal(message.length, 91);
  let crc = 0;
  for (let bit = Ft8CrcFrame.PAYLOAD_BITS; bit < Ft8CrcFrame.MESSAGE_BITS; bit++) {
    crc = (crc << 1) | (message[bit] ? 1 : 0);
  }
  assert.equal(crc, 0xb2e);
  assert.equal(Ft8CrcFrame.verify(message), true);
  const pattern = [];
  for (let bit = 0; bit < 77; bit++) pattern.push((bit * 37) % 5 === 0);
  const patternCrc = Ft8CrcFrame.computeCrc(pattern);
  assert.ok(patternCrc >= 0 && patternCrc < 1 << 14);
  const patternMessage = Ft8CrcFrame.appendCrc(pattern);
  assert.equal(Ft8CrcFrame.verify(patternMessage), true);
  patternMessage[3] = !patternMessage[3];
  assert.equal(Ft8CrcFrame.verify(patternMessage), false);
  assert.throws(() => Ft8CrcFrame.computeCrc(null), InvalidArgumentError);
  assert.throws(() => Ft8CrcFrame.computeCrc(new Array(76).fill(false)), InvalidArgumentError);
  assert.throws(() => Ft8CrcFrame.appendCrc(new Array(76).fill(false)), InvalidArgumentError);
  assert.throws(() => Ft8CrcFrame.verify(null), InvalidArgumentError);
  assert.throws(() => Ft8CrcFrame.verify(new Array(90).fill(false)), InvalidArgumentError);
});

test("radio: FT8 LDPC parity known vectors and validation", () => {
  const message = [];
  for (let bit = 0; bit < 91; bit++) message.push((bit * 37) % 5 === 0);
  const parity = Ft8Ldpc.parityBits(message);
  assert.equal(parity.length, 83);
  const packed = new Array(11).fill(0);
  for (let bit = 0; bit < parity.length; bit++) {
    if (parity[bit]) packed[Math.floor(bit / 8)] |= 0x80 >>> bit % 8;
  }
  assert.equal(
    hexOf(packed),
    "0ad6c350876ab6cf1075e0"
  );
  const codeword = Ft8Ldpc.encode(message);
  assert.equal(codeword.length, 174);
  for (let bit = 0; bit < 91; bit++) assert.equal(codeword[bit], message[bit]);
  for (let bit = 0; bit < 83; bit++) assert.equal(codeword[91 + bit], parity[bit]);
  assert.equal(Ft8Ldpc.verify(codeword), true);
  codeword[173] = !codeword[173];
  assert.equal(Ft8Ldpc.verify(codeword), false);
  const allZero = new Array(91).fill(false);
  assert.equal(Ft8Ldpc.verify(Ft8Ldpc.encode(allZero)), true);
  for (const bit of Ft8Ldpc.parityBits(allZero)) assert.equal(bit, false);

  const published = [0x00, 0x00, 0x00, 0x20, 0x4d, 0xef, 0x1a, 0x8a, 0x19, 0x88];
  const payload = [];
  for (let bit = 0; bit < 77; bit++) {
    payload.push((((published[Math.floor(bit / 8)] & 0xff) >>> (7 - (bit % 8))) & 1) !== 0);
  }
  const cqCodeword = Ft8Ldpc.encode(Ft8CrcFrame.appendCrc(payload));
  assert.equal(Ft8Ldpc.verify(cqCodeword), true);
  const cqParity = new Array(11).fill(0);
  for (let bit = 0; bit < 83; bit++) {
    if (cqCodeword[91 + bit]) cqParity[Math.floor(bit / 8)] |= 0x80 >>> bit % 8;
  }
  assert.equal(hexOf(cqParity), "a8246f0f03a5be9a4294c0");
  assert.throws(() => Ft8Ldpc.parityBits(null), InvalidArgumentError);
  assert.throws(() => Ft8Ldpc.parityBits(new Array(90).fill(false)), InvalidArgumentError);
  assert.throws(() => Ft8Ldpc.encode(new Array(92).fill(false)), InvalidArgumentError);
  assert.throws(() => Ft8Ldpc.verify(null), InvalidArgumentError);
  assert.throws(() => Ft8Ldpc.verify(new Array(173).fill(false)), InvalidArgumentError);
});

test("radio: XOR fountain systematic, LT decode, partial and wire vectors", () => {
  const data = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const symbols = XorFountainCodec.encode(data, 4, 4, 7);
  const decoder = new XorFountainDecoder(3, 4);
  assert.equal(decoder.addSymbol(symbols[0]), true);
  assert.equal(decoder.addSymbol(symbols[1]), true);
  const partial = decoder.decodePartial();
  assert.equal(partial.length, 3);
  assert.deepEqual(Array.from(partial[0]), Array.from(symbols[0].data()));
  assert.deepEqual(Array.from(partial[1]), Array.from(symbols[1].data()));
  assert.equal(partial[2], null);
  assert.equal(decoder.addSymbol(symbols[2]), true);
  const complete = decoder.decodePartial();
  assert.ok(complete[0] && complete[1] && complete[2]);
  assert.deepEqual(Array.from(decoder.decode(data.length)), Array.from(data));

  const large = new Uint8Array(1000);
  for (let index = 0; index < large.length; index++) large[index] = (index * 31 + 7) & 0xff;
  const blockCount = Math.ceil(large.length / 64);
  const ltSymbols = XorFountainCodec.encode(large, 64, blockCount * 5, 12345);
  assert.equal(ltSymbols.length, blockCount * 5);
  for (let index = 0; index < blockCount; index++) {
    assert.equal(ltSymbols[index].seed(), index);
  }
  assert.equal(ltSymbols[16].seed(), 1684327959);
  const ltDecoder = new XorFountainDecoder(blockCount, 64);
  for (let index = blockCount; index < ltSymbols.length; index++) {
    ltDecoder.addSymbol(ltSymbols[index]);
  }
  assert.equal(ltDecoder.isComplete(), true);
  assert.deepEqual(Array.from(ltDecoder.decode(large.length)), Array.from(large));
  assert.equal(XorFountainCodec.subsetForSymbol(20, 9999).join(","),
    "false,false,true,false,false,false,false,false,false,false,false,false,false,false,false,false,false,false,false,false");
  assert.deepEqual(XorFountainCodec.subsetForSymbol(3, 1), [false, true, false]);

  const duplicateData = new Uint8Array([1, 2, 3, 4, 5]);
  const duplicateSymbols = XorFountainCodec.encode(duplicateData, 4, 4, 7);
  const duplicateDecoder = new XorFountainDecoder(2, 4);
  assert.equal(duplicateDecoder.addSymbol(duplicateSymbols[0]), true);
  assert.equal(duplicateDecoder.addSymbol(duplicateSymbols[0]), false);
  assert.equal(duplicateDecoder.rank(), 1);

  const incomplete = new XorFountainDecoder(2, 4);
  assert.throws(() => incomplete.decode(), InvalidStateError);
  assert.throws(() => incomplete.addSymbol(null), InvalidArgumentError);
  assert.throws(
    () => incomplete.addSymbol(new XorFountainSymbol(0, new Uint8Array(3))),
    InvalidArgumentError
  );
  assert.throws(() => new XorFountainDecoder(1, 2).decode(3), InvalidArgumentError);
  const conflicting = new XorFountainDecoder(1, 2);
  assert.equal(conflicting.addSymbol(new XorFountainSymbol(0, new Uint8Array([1, 2]))), true);
  assert.throws(
    () => conflicting.addSymbol(new XorFountainSymbol(5, new Uint8Array([3, 4]))),
    InvalidArgumentError
  );
  assert.throws(() => conflicting.decode(-1), InvalidArgumentError);
  assert.throws(() => XorFountainCodec.encode(null, 8, 2, 1), InvalidArgumentError);
  assert.throws(() => XorFountainCodec.encode(new Uint8Array(0), 8, 2, 1), InvalidArgumentError);
  assert.throws(() => XorFountainCodec.encode(large, 0, 2, 1), InvalidArgumentError);
  assert.throws(
    () => XorFountainCodec.encode(large, 64, blockCount - 1, 1),
    InvalidArgumentError
  );
  assert.throws(() => XorFountainCodec.subsetForSymbol(0, 1), InvalidArgumentError);
  assert.throws(() => new XorFountainDecoder(0, 4), InvalidArgumentError);
  assert.throws(() => new XorFountainDecoder(1, 0), InvalidArgumentError);
  assert.throws(() => new XorFountainSymbol(0, null), InvalidArgumentError);

  const wireData = new Uint8Array(200);
  for (let index = 0; index < wireData.length; index++) wireData[index] = (index * 13 + 5) & 0xff;
  const hint = new XorFountainHint(32, 200, 10, 12345);
  const codec = new XorFountainStreamCodec();
  const output = new ByteArrayBitOutputStream();
  codec.encodeTo(output, new ByteArrayBitInputStream(wireData), hint);
  const encoded = output.toBytes();
  assert.equal(
    hexOf(encoded),
    "444350464f554e5401" +
      "0000000005121f2c394653606d7a8794a1aebbc8d5e2effc091623303d4a5764717e8b98" +
      "00000001a5b2bfccd9e6f3000d1a2734414e5b6875828f9ca9b6c3d0ddeaf704111e2b38" +
      "0000000245525f6c798693a0adbac7d4e1eefb0815222f3c495663707d8a97a4b1becbd8" +
      "00000003e5f2ff0c192633404d5a6774818e9ba8b5c2cfdce9f603101d2a3744515e6b78" +
      "0000000485929facb9c6d3e0edfa0714212e3b4855626f7c8996a3b0bdcad7e4f1fe0b18" +
      "0000000525323f4c596673808d9aa7b4c1cedbe8f5020f1c293643505d6a7784919eabb8" +
      "00000006c5d2dfecf9061320000000000000000000000000000000000000000000000000" +
      "373a08df45525f6c798693a0adbac7d4e1eefb0815222f3c495663707d8a97a4b1becbd8" +
      "3d69a023c5d2df6c790613a0adba4754e1eefb8895222f3cc9d663707d0a17a4b1be4b58" +
      "6f0af56165727f0c19a6b3404d5ae7f4818e9b2835c2cfdc697603101daab744515eebf8"
  );
  const decodedOutput = new ByteArrayBitOutputStream();
  codec.decodeFrom(new ByteArrayBitInputStream(encoded), decodedOutput, hint);
  assert.deepEqual(Array.from(decodedOutput.toBytes()), Array.from(wireData));
  const badMagic = encoded.slice(0);
  badMagic[0] = 88;
  assert.throws(
    () =>
      codec.decodeFrom(
        new ByteArrayBitInputStream(badMagic),
        new ByteArrayBitOutputStream(),
        hint
      ),
    InvalidArgumentError
  );
  const badVersion = encoded.slice(0);
  badVersion[8] = 2;
  assert.throws(
    () =>
      codec.decodeFrom(
        new ByteArrayBitInputStream(badVersion),
        new ByteArrayBitOutputStream(),
        hint
      ),
    InvalidArgumentError
  );
  assert.throws(() => new XorFountainHint(0, 200, 10, 1), InvalidArgumentError);
  assert.throws(() => new XorFountainHint(32, 0, 10, 1), InvalidArgumentError);
  assert.throws(() => new XorFountainHint(32, 1500, 23, 1), InvalidArgumentError);
  assert.throws(() => codec.encodeTo(null, new ByteArrayBitInputStream(wireData), hint), InvalidArgumentError);
  assert.throws(() => codec.encodeTo(new ByteArrayBitOutputStream(), null, hint), InvalidArgumentError);
  assert.throws(
    () => codec.encodeTo(new ByteArrayBitOutputStream(), new ByteArrayBitInputStream(wireData), null),
    InvalidArgumentError
  );
  assert.throws(() => codec.decodeFrom(null, new ByteArrayBitOutputStream(), hint), InvalidArgumentError);
  assert.throws(
    () => codec.decodeFrom(new ByteArrayBitInputStream(encoded), null, hint),
    InvalidArgumentError
  );
  assert.throws(
    () => codec.decodeFrom(new ByteArrayBitInputStream(encoded), new ByteArrayBitOutputStream(), null),
    InvalidArgumentError
  );
  const wireLarge = new Uint8Array(1500);
  for (let index = 0; index < wireLarge.length; index++) {
    wireLarge[index] = (index * 31 + 7) & 0xff;
  }
  const largeHint = new XorFountainHint(64, 1500, 25 * 5, 12345);
  const largeOutput = new ByteArrayBitOutputStream();
  codec.encodeTo(largeOutput, new ByteArrayBitInputStream(wireLarge), largeHint);
  const largeDecoded = new ByteArrayBitOutputStream();
  codec.decodeFrom(
    new ByteArrayBitInputStream(largeOutput.toBytes()),
    largeDecoded,
    largeHint
  );
  assert.deepEqual(Array.from(largeDecoded.toBytes()), Array.from(wireLarge));
});
