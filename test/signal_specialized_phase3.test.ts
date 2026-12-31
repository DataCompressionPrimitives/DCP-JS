// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";

import { InvalidArgumentError, IndexOutOfBoundsError } from "../dist/esm/errors.js";
import { ByteArrayBitInputStream } from "../dist/esm/io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../dist/esm/io/impl/byte_array_bit_output_stream.js";
import { UnsignedInteger } from "../dist/esm/primitives/unsigned_integer.js";
import { Bit } from "../dist/esm/bit/bit.js";
import { doubleToRawWords } from "../dist/esm/codec/int64.js";

import { DiscreteCosineTransform } from "../dist/esm/signal/discrete_cosine_transform.js";
import { DiscreteWaveletTransform } from "../dist/esm/signal/discrete_wavelet_transform.js";
import { FastFourierTransform } from "../dist/esm/signal/fast_fourier_transform.js";
import { HadamardTransform } from "../dist/esm/signal/hadamard_transform.js";
import { ModifiedDiscreteCosineTransform } from "../dist/esm/signal/modified_discrete_cosine_transform.js";

import { BackgroundValueFinder } from "../dist/esm/specialized/background_value_finder.js";
import { ColorFormatConvertor } from "../dist/esm/specialized/color_format_convertor.js";
import { ContentDefinedChunker } from "../dist/esm/specialized/content_defined_chunker.js";
import { EventCameraQuadtree } from "../dist/esm/specialized/event_camera_quadtree.js";
import { IntraPredictor } from "../dist/esm/specialized/intra_predictor.js";
import { KeyframeDecimator } from "../dist/esm/specialized/keyframe_decimator.js";
import { LoopFilter } from "../dist/esm/specialized/loop_filter.js";
import { MotionPredictor } from "../dist/esm/specialized/motion_predictor.js";
import { PerceptualWeights } from "../dist/esm/specialized/perceptual_weights.js";
import { PredictiveFilter } from "../dist/esm/specialized/predictive_filter.js";
import { Quadtree } from "../dist/esm/specialized/quadtree.js";
import { RollingHash } from "../dist/esm/specialized/rolling_hash.js";
import { ShapeBinner } from "../dist/esm/specialized/shape_binner.js";
import { SymplecticIntegrator } from "../dist/esm/specialized/symplectic_integrator.js";
import { TimeSeriesCodec } from "../dist/esm/specialized/time_series_codec.js";
import { WaveGenerator } from "../dist/esm/specialized/wave_generator.js";
import { XorRollbackDelta } from "../dist/esm/specialized/xor_rollback_delta.js";

function assertClose(actual, expected, tolerance, label) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    (label || "value") + " expected " + expected + " got " + actual
  );
}

function assertArrayClose(actual, expected, tolerance, label) {
  assert.equal(actual.length, expected.length, (label || "array") + " length");
  for (let index = 0; index < expected.length; index++) {
    assertClose(actual[index], expected[index], tolerance, (label || "array") + "[" + index + "]");
  }
}

function toHex(bytes) {
  let text = "";
  for (let index = 0; index < bytes.length; index++) {
    const value = bytes[index] & 0xff;
    text += (value < 16 ? "0" : "") + value.toString(16);
  }
  return text;
}

function bytesFrom(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = parseInt(hex.substring(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function rawBits(value) {
  const words = doubleToRawWords(value);
  return words.hi * 4294967296 + words.lo;
}

function expectInvalid(fn) {
  assert.throws(fn, (error) => error instanceof InvalidArgumentError);
}

/* ----------------------------- signal package ----------------------------- */

test("FFT: impulse, roundtrip, precision and validation", () => {
  const real = [1, 0, 0, 0, 0, 0, 0, 0];
  const imaginary = [0, 0, 0, 0, 0, 0, 0, 0];
  FastFourierTransform.forward(real, imaginary);
  for (let index = 0; index < 8; index++) {
    assertClose(real[index], 1.0, 1e-9, "impulse real");
    assertClose(imaginary[index], 0.0, 1e-9, "impulse imag");
  }
  FastFourierTransform.inverse(real, imaginary);
  assertClose(real[0], 1.0, 1e-9, "inverse real0");
  assertClose(real[1], 0.0, 1e-9, "inverse real1");
  assertClose(real[7], 0.0, 1e-9, "inverse real7");
  assertClose(imaginary[0], 0.0, 1e-9, "inverse imag0");

  const samplesReal = [0.25, -0.5, 1.0, 0.75, -0.25, 0.5, 0.0, -1.0];
  const samplesImaginary = [0, 0, 0, 0, 0, 0, 0, 0];
  const original = samplesReal.slice();
  FastFourierTransform.forward(samplesReal, samplesImaginary);
  FastFourierTransform.inverse(samplesReal, samplesImaginary);
  assertArrayClose(samplesReal, original, 1e-9, "fft roundtrip");
  assertArrayClose(samplesImaginary, [0, 0, 0, 0, 0, 0, 0, 0], 1e-9, "fft imag roundtrip");

  const length = 2048;
  const bigReal = [];
  const bigImaginary = [];
  const bigOriginal = [];
  for (let index = 0; index < length; index++) {
    const value = Math.sin(0.017 * index) + 0.25 * Math.cos(0.31 * index);
    bigOriginal.push(value);
    bigReal.push(value);
    bigImaginary.push(0);
  }
  FastFourierTransform.forward(bigReal, bigImaginary);
  FastFourierTransform.inverse(bigReal, bigImaginary);
  assertArrayClose(bigReal, bigOriginal, 1e-9, "large fft");
  assertArrayClose(bigImaginary, new Array(length).fill(0), 1e-9, "large fft imag");

  const emptyReal = [];
  const emptyImaginary = [];
  FastFourierTransform.forward(emptyReal, emptyImaginary);
  assert.equal(emptyReal.length, 0);
  expectInvalid(() => FastFourierTransform.forward(new Array(3).fill(0), new Array(3).fill(0)));
  expectInvalid(() => FastFourierTransform.forward(new Array(4).fill(0), new Array(3).fill(0)));
  expectInvalid(() => FastFourierTransform.forward(null, new Array(4).fill(0)));
});

test("DCT: flat spectrum, roundtrip, 2D blocks and validation", () => {
  const flat = [2, 2, 2, 2];
  const spectrum = DiscreteCosineTransform.forward(flat);
  assertClose(spectrum[0], 4.0, 1e-9, "flat dc");
  for (let index = 1; index < spectrum.length; index++) {
    assertClose(spectrum[index], 0.0, 1e-9, "flat ac");
  }
  assertArrayClose(DiscreteCosineTransform.inverse(spectrum), flat, 1e-9, "flat inverse");

  const signal = [];
  for (let index = 0; index < 16; index++) {
    signal.push(Math.sin(index * 0.3) + 0.1 * index);
  }
  const transformed = DiscreteCosineTransform.forward(signal);
  assertArrayClose(DiscreteCosineTransform.inverse(transformed), signal, 1e-9, "dct roundtrip");
  assert.deepEqual(DiscreteCosineTransform.forward([]), []);

  const block = [];
  for (let index = 0; index < 64; index++) block.push(index % 17 - 8);
  const coefficients = DiscreteCosineTransform.forward2D(block, 8);
  assertArrayClose(DiscreteCosineTransform.inverse2D(coefficients, 8), block, 1e-9, "dct2d");

  expectInvalid(() => DiscreteCosineTransform.forward(null));
  expectInvalid(() => DiscreteCosineTransform.inverse(null));
  expectInvalid(() => DiscreteCosineTransform.forward2D(new Array(10).fill(0), 3));
  expectInvalid(() => DiscreteCosineTransform.forward2D(new Array(9).fill(0), 0));
  expectInvalid(() => DiscreteCosineTransform.inverse2D(null, 8));
});

test("Wavelets: floating and integer lifting roundtrips, Java vectors and validation", () => {
  const signals = [
    [],
    [0, 0],
    [1.0, -2.0, 3.5, 0.25, -1.5, 4.0, 2.0, -0.75],
    [],
    []
  ];
  for (let index = 0; index < 64; index++) signals[3].push(Math.sin(index * 0.21) + 0.1 * index);
  for (let index = 0; index < 18; index++) signals[4].push((index % 5) - 2.0);
  for (const signal of signals) {
    assertArrayClose(
      DiscreteWaveletTransform.haarInverse(DiscreteWaveletTransform.haarForward(signal)),
      signal, 1e-12, "haar"
    );
    assertArrayClose(
      DiscreteWaveletTransform.lift53Inverse(DiscreteWaveletTransform.lift53Forward(signal)),
      signal, 1e-10, "lift53"
    );
    assertArrayClose(
      DiscreteWaveletTransform.lift97Inverse(DiscreteWaveletTransform.lift97Forward(signal)),
      signal, 1e-9, "lift97"
    );
  }
  assert.deepEqual(DiscreteWaveletTransform.haarForward([]), []);
  assert.deepEqual(DiscreteWaveletTransform.haarForwardInt([]), []);
  const ints = [1, -2, 3, 7, -5, 0, 12, -8];
  assert.deepEqual(
    DiscreteWaveletTransform.haarInverseInt(DiscreteWaveletTransform.haarForwardInt(ints)),
    ints
  );
  assert.deepEqual(
    DiscreteWaveletTransform.lift53InverseInt(DiscreteWaveletTransform.lift53ForwardInt(ints)),
    ints
  );
  expectInvalid(() => DiscreteWaveletTransform.haarForward([1, 2, 3]));
  expectInvalid(() => DiscreteWaveletTransform.lift53ForwardInt([1, 2, 3]));
  expectInvalid(() => DiscreteWaveletTransform.haarInverse(null));
  expectInvalid(() => DiscreteWaveletTransform.lift53InverseInt(null));
});

test("MDCT: overlap-add, fast matches direct, window and validation", () => {
  const block = 16;
  const frameLength = block * 2;
  const signalLength = block * 6;
  const signal = [];
  for (let index = 0; index < signalLength; index++) {
    signal.push(Math.sin(index * 0.17) + 0.5 * Math.cos(index * 0.071));
  }
  const window = ModifiedDiscreteCosineTransform.sineWindow(frameLength);
  assert.equal(window.length, frameLength);
  assertClose(window[0], Math.sin((Math.PI / frameLength) * 0.5), 1e-15, "window");
  const reconstructed = new Array(signalLength + frameLength).fill(0);
  for (let start = 0; start + frameLength <= signalLength; start += block) {
    const frame = [];
    for (let index = 0; index < frameLength; index++) {
      frame.push(signal[start + index] * window[index]);
    }
    const spectrum = ModifiedDiscreteCosineTransform.forward(frame);
    const inverse = ModifiedDiscreteCosineTransform.inverse(spectrum);
    for (let index = 0; index < frameLength; index++) {
      reconstructed[start + index] += inverse[index] * window[index];
    }
  }
  for (let index = block * 2; index < signalLength - block * 2; index++) {
    assertClose(reconstructed[index], signal[index], 1e-9, "mdct overlap");
  }
  assert.equal(ModifiedDiscreteCosineTransform.forward([1, 2, 3, 4]).length, 2);

  const frame = [];
  for (let index = 0; index < 32; index++) {
    frame.push(Math.sin(index * 0.19) + 0.3 * Math.cos(index * 0.07));
  }
  const direct = ModifiedDiscreteCosineTransform.forward(frame);
  const fast = ModifiedDiscreteCosineTransform.forwardFast(frame);
  assertArrayClose(fast, direct, 1e-8, "mdct fast forward");
  const directInverse = ModifiedDiscreteCosineTransform.inverse(direct);
  const fastInverse = ModifiedDiscreteCosineTransform.inverseFast(fast);
  assertArrayClose(fastInverse, directInverse, 1e-8, "mdct fast inverse");

  const nonPower = [];
  for (let index = 0; index < 12; index++) nonPower.push(index);
  assertArrayClose(
    ModifiedDiscreteCosineTransform.forwardFast(nonPower),
    ModifiedDiscreteCosineTransform.forward(nonPower),
    1e-9,
    "mdct non-power"
  );
  assertArrayClose(
    ModifiedDiscreteCosineTransform.inverseFast(ModifiedDiscreteCosineTransform.forward(nonPower)),
    ModifiedDiscreteCosineTransform.inverse(ModifiedDiscreteCosineTransform.forward(nonPower)),
    1e-9,
    "mdct non-power inverse"
  );
  expectInvalid(() => ModifiedDiscreteCosineTransform.forward([1, 2, 3]));
  expectInvalid(() => ModifiedDiscreteCosineTransform.forwardFast([]));
  expectInvalid(() => ModifiedDiscreteCosineTransform.inverse([]));
  expectInvalid(() => ModifiedDiscreteCosineTransform.sineWindow(0));
  expectInvalid(() => ModifiedDiscreteCosineTransform.forward(null));
});

test("Hadamard: roundtrip, empty and validation", () => {
  const input = [1.0, -2.0, 0.5, 3.0, 0.25, -1.5, 2.0, 0.0];
  const transformed = HadamardTransform.forward(input);
  assertArrayClose(HadamardTransform.inverse(transformed), input, 1e-9, "hadamard");
  assert.deepEqual(HadamardTransform.forward([]), []);
  expectInvalid(() => HadamardTransform.forward(new Array(3).fill(0)));
  expectInvalid(() => HadamardTransform.inverse(null));
});

/* --------------------------- specialized package -------------------------- */

test("ColorFormatConvertor: Java vectors, roundtrip and validation", () => {
  const rgb = new Uint8Array([
    255, 0, 0, 0, 255, 0, 0, 0, 255,
    255, 255, 255, 0, 0, 0, 123, 45, 200
  ]);
  const ycbcr = ColorFormatConvertor.rgbToYcbcr(rgb);
  const roundTripped = ColorFormatConvertor.ycbcrToRgb(ycbcr);
  for (let index = 0; index < rgb.length; index++) {
    assert.ok(Math.abs(rgb[index] - roundTripped[index]) <= 3, "rgb tolerance at " + index);
  }
  const gray = ColorFormatConvertor.rgbToGrayscale(rgb);
  assert.equal(gray.length, 6);
  assert.equal(gray[0], 76);
  assert.equal(gray[1], 150);
  assert.equal(gray[2], 29);
  assert.equal(gray[3], 255);
  assert.equal(gray[4], 0);
  assert.equal(gray[5], ColorFormatConvertor.rgbToGrayscale(new Uint8Array([123, 45, 200]))[0]);
  assert.equal(ColorFormatConvertor.rgbToYcbcr(new Uint8Array()).length, 0);
  assert.equal(ColorFormatConvertor.rgbToGrayscale(new Uint8Array()).length, 0);
  expectInvalid(() => ColorFormatConvertor.rgbToYcbcr(new Uint8Array([1, 2])));
  expectInvalid(() => ColorFormatConvertor.ycbcrToRgb(new Uint8Array([1, 2, 3, 4])));
  expectInvalid(() => ColorFormatConvertor.rgbToGrayscale(null));
});

test("WaveGenerator: Java vectors, empty and validation", () => {
  const sine = WaveGenerator.generateSine(8, 1.0, 8.0, 1.0);
  assert.equal(sine.length, 8);
  for (let index = 0; index < 8; index++) {
    assertClose(sine[index], Math.sin(2.0 * Math.PI * index / 8.0), 1e-9, "sine");
  }
  const square = WaveGenerator.generateSquare(8, 1.0, 8.0, 1.0);
  assert.equal(square[0], 1.0);
  assert.equal(square[3], 1.0);
  assert.equal(square[4], -1.0);
  const triangle = WaveGenerator.generateTriangle(8, 1.0, 8.0, 1.0);
  assertClose(triangle[0], -1.0, 1e-9, "triangle0");
  assertClose(triangle[2], 0.0, 1e-9, "triangle2");
  assertClose(triangle[4], 1.0, 1e-9, "triangle4");
  assert.deepEqual(WaveGenerator.generateSine(0, 1.0, 8.0, 1.0), []);
  expectInvalid(() => WaveGenerator.generateSine(-1, 1.0, 8.0, 1.0));
  expectInvalid(() => WaveGenerator.generateSine(4, 1.0, 0.0, 1.0));
  expectInvalid(() => WaveGenerator.generateSine(4, Infinity, 8.0, 1.0));
  expectInvalid(() => WaveGenerator.generateSquare(4, NaN, 8.0, 1.0));
  expectInvalid(() => WaveGenerator.generateTriangle(4, 1.0, Infinity, 1.0));
});

test("BackgroundValueFinder: dominant value, foreground and validation", () => {
  const frame = new Uint8Array(100);
  frame[10] = 1;
  frame[20] = 2;
  frame[30] = 2;
  assert.equal(BackgroundValueFinder.findBackgroundValue(frame), 0);
  assert.equal(BackgroundValueFinder.countBackground(frame, 0), 97);
  assert.deepEqual(BackgroundValueFinder.findForegroundIndices(frame, 0), [10, 20, 30]);
  assert.equal(BackgroundValueFinder.findBackgroundValue(new Uint8Array([5, 5, 2, 2])), 2);
  assert.equal(BackgroundValueFinder.findBackgroundValue(new Uint8Array([255, 1])), 1);
  assert.equal(BackgroundValueFinder.countBackground(new Uint8Array([255, 1, 255]), -1), 2);
  assert.deepEqual(BackgroundValueFinder.findForegroundIndices(new Uint8Array(0), 0), []);
  expectInvalid(() => BackgroundValueFinder.findBackgroundValue(new Uint8Array(0)));
  expectInvalid(() => BackgroundValueFinder.findBackgroundValue(null));
  expectInvalid(() => BackgroundValueFinder.countBackground(null, 0));
  expectInvalid(() => BackgroundValueFinder.findForegroundIndices(null, 0));
});

test("ShapeBinner: Java histogram and validation", () => {
  const values = [0, 5, 9, 10, 15, 20, -5, 25];
  assert.deepEqual(ShapeBinner.bin(values, 0, 20, 4), [3, 2, 1, 2]);
  assert.deepEqual(ShapeBinner.bin([], 0, 20, 4), [0, 0, 0, 0]);
  assert.deepEqual(ShapeBinner.bin([5], 5, 5, 1), [1]);
  expectInvalid(() => ShapeBinner.bin(values, 10, 0, 4));
  expectInvalid(() => ShapeBinner.bin(values, 0, 20, 0));
  expectInvalid(() => ShapeBinner.bin(null, 0, 20, 4));
});

test("PredictiveFilter: all filters roundtrip, paeth and validation", () => {
  for (let filter = PredictiveFilter.NONE; filter <= PredictiveFilter.PAETH; filter++) {
    for (let left = 0; left < 256; left += 37) {
      for (let up = 0; up < 256; up += 41) {
        const upLeft = Math.floor((left + up) / 2);
        const encoded = PredictiveFilter.encode(filter, 173, left, up, upLeft);
        assert.equal(PredictiveFilter.decode(filter, encoded, left, up, upLeft), 173);
      }
    }
  }
  assert.equal(PredictiveFilter.predict(PredictiveFilter.NONE, 1, 2, 3), 0);
  assert.equal(PredictiveFilter.predict(PredictiveFilter.SUB, 7, 2, 3), 7);
  assert.equal(PredictiveFilter.predict(PredictiveFilter.UP, 7, 2, 3), 2);
  assert.equal(PredictiveFilter.predict(PredictiveFilter.AVERAGE, 7, 2, 3), 4);
  assert.equal(PredictiveFilter.paeth(10, 20, 5), 20);
  expectInvalid(() => PredictiveFilter.predict(9, 0, 0, 0));
});

test("LoopFilter and IntraPredictor: Java vectors and validation", () => {
  const frame = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) frame.push(x * 20 + y * 5);
  }
  const prediction = IntraPredictor.predict(
    frame, 8, 8, 4, 4, 4, IntraPredictor.PLANAR, 128
  );
  assert.equal(prediction.length, 16);
  assert.equal(prediction[0], 87);
  assert.equal(IntraPredictor.predict(frame, 8, 8, 0, 0, 2, IntraPredictor.DC, 128)[0], 128);
  assert.equal(IntraPredictor.predict(frame, 8, 8, 0, 0, 2, IntraPredictor.VERTICAL, 77)[0], 77);
  assert.equal(IntraPredictor.predict(frame, 8, 8, 0, 0, 2, IntraPredictor.HORIZONTAL, 66)[0], 66);
  assert.equal(IntraPredictor.MODE_COUNT, 4);

  const filtered = frame.slice();
  LoopFilter.deblock(filtered, 8, 8, 4, 100);
  assert.ok(filtered[0] !== frame[0] || filtered[4] !== frame[4]);
  const unchanged = frame.slice();
  LoopFilter.deblock(unchanged, 8, 8, 4, 0);
  assert.deepEqual(unchanged, frame);

  expectInvalid(() => IntraPredictor.predict(frame, 8, 8, 7, 7, 4, IntraPredictor.PLANAR, 0));
  expectInvalid(() => IntraPredictor.predict(frame, 8, 8, 0, 0, 4, 9, 0));
  expectInvalid(() => IntraPredictor.predict(null, 8, 8, 0, 0, 4, 0, 0));
  expectInvalid(() => LoopFilter.deblock(frame, 8, 8, 0, 10));
  expectInvalid(() => LoopFilter.deblock(frame, 8, 7, 4, 10));
  expectInvalid(() => LoopFilter.deblock(null, 8, 8, 4, 10));
});

test("Quadtree and EventCameraQuadtree: Java vectors, immutability and validation", () => {
  let blocks = Quadtree.partition(16, 16, 4, 16, () => true);
  assert.equal(blocks.length, 16);
  assert.equal(blocks[0].size, 4);
  assert.ok(blocks[0] instanceof Quadtree.Block);
  blocks = Quadtree.partition(16, 16, 4, 16, () => false);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].size, 16);
  expectInvalid(() => Quadtree.partition(16, 16, 3, 6, () => true));
  expectInvalid(() => Quadtree.partition(16, 16, 4, 4, null));
  expectInvalid(() => Quadtree.partition(0, 16, 4, 4, () => true));

  const events = [
    new EventCameraQuadtree.Event(7, 7, 100, true),
    new EventCameraQuadtree.Event(1, 2, 50, false),
    new EventCameraQuadtree.Event(2, 3, 75, true),
    new EventCameraQuadtree.Event(7, 6, 40, false)
  ];
  const result = EventCameraQuadtree.encode(events, 8, 8, 2, 4);
  assert.equal(result.width(), 8);
  assert.equal(result.height(), 8);
  assert.equal(result.minimumBlockSize(), 2);
  assert.equal(result.maximumBlockSize(), 4);
  assert.equal(result.eventCount(), events.length);
  assert.ok(result.blockCount() > 0);
  const decoded = EventCameraQuadtree.decode(result);
  assert.equal(decoded.length, events.length);
  for (const event of events) {
    let found = false;
    for (const candidate of decoded) {
      if (candidate.x === event.x && candidate.y === event.y &&
          candidate.timestamp === event.timestamp && candidate.polarity === event.polarity) {
        found = true;
        break;
      }
    }
    assert.ok(found, "missing decoded event");
  }
  const blockCounts = result.blockEventCounts();
  const deltas = result.timestampDeltas();
  let block = 0;
  let read = 0;
  while (block < result.blockCount()) {
    const count = blockCounts[block];
    if (count === 0) {
      block++;
      continue;
    }
    let timestamp = 0;
    for (let entry = 0; entry < count; entry++) {
      timestamp += deltas[read];
      assert.equal(timestamp, decoded[read].timestamp);
      read++;
    }
    block++;
  }
  const empty = EventCameraQuadtree.encode([], 8, 8, 2, 4);
  assert.equal(empty.eventCount(), 0);
  assert.equal(EventCameraQuadtree.decode(empty).length, 0);
  const copy = empty.blockX();
  if (copy.length > 0) {
    const original = empty.blockX()[0];
    copy[0] = 99;
    assert.equal(empty.blockX()[0], original);
  }

  expectInvalid(() => EventCameraQuadtree.encode(null, 8, 8, 2, 4));
  expectInvalid(() => EventCameraQuadtree.encode(
    [new EventCameraQuadtree.Event(9, 0, 1, true)], 8, 8, 2, 4
  ));
  expectInvalid(() => EventCameraQuadtree.encode([null], 8, 8, 2, 4));
  expectInvalid(() => EventCameraQuadtree.encode([], 8, 8, 3, 6));
  expectInvalid(() => EventCameraQuadtree.decode(null));
});

test("KeyframeDecimator: Java vectors, edges and validation", () => {
  const times = [0, 1, 2, 3, 4, 5];
  const linear = [[0], [1], [2], [3], [4], [5]];
  const linearKeys = KeyframeDecimator.selectKeyframes(times, linear, 0.0);
  assert.deepEqual(linearKeys, [0, 5]);
  const restoredLinear = KeyframeDecimator.reconstruct(times, linear, linearKeys);
  for (let index = 0; index < times.length; index++) {
    assertClose(restoredLinear[index][0], linear[index][0], 1e-12, "linear restore");
  }
  const curved = [[0, 0], [1, 1], [2, 2], [3, 10], [4, 4], [5, 5]];
  const curvedKeys = KeyframeDecimator.selectKeyframes(times, curved, 0.5);
  assert.ok(curvedKeys.length >= 2);
  assert.equal(curvedKeys[0], 0);
  assert.equal(curvedKeys[curvedKeys.length - 1], 5);
  const restored = KeyframeDecimator.reconstruct(times, curved, curvedKeys);
  for (let index = 0; index < times.length; index++) {
    let squared = 0.0;
    for (let dimension = 0; dimension < 2; dimension++) {
      const error = curved[index][dimension] - restored[index][dimension];
      squared += error * error;
    }
    assert.ok(Math.sqrt(squared) <= 0.5 + 1e-9, "curve error bound");
  }
  assert.equal(KeyframeDecimator.selectKeyframes([], [], 0.1).length, 0);
  const single = KeyframeDecimator.selectKeyframes([0], [[1, 2]], 0.1);
  assert.deepEqual(single, [0]);
  assert.deepEqual(KeyframeDecimator.reconstruct([0], [[1, 2]], single), [[1, 2]]);
  assert.deepEqual(
    KeyframeDecimator.reconstruct([0, 1], [[1], [2]], [0]),
    [[1], [1]]
  );

  expectInvalid(() => KeyframeDecimator.selectKeyframes(null, [], 0.1));
  expectInvalid(() => KeyframeDecimator.selectKeyframes([], null, 0.1));
  expectInvalid(() => KeyframeDecimator.selectKeyframes([0, 1], [], 0.1));
  expectInvalid(() => KeyframeDecimator.selectKeyframes([0, 1], [[1], [2]], -0.1));
  expectInvalid(() => KeyframeDecimator.selectKeyframes([0, 1], [[1], [2]], NaN));
  expectInvalid(() => KeyframeDecimator.selectKeyframes([0, 1], [[1], [2]], Infinity));
  expectInvalid(() => KeyframeDecimator.selectKeyframes([1, 0], [[1], [2]], 0.1));
  expectInvalid(() => KeyframeDecimator.selectKeyframes([0], [null], 0.1));
  expectInvalid(() => KeyframeDecimator.selectKeyframes([0], [[1, 2], [3]], 0.1));
  expectInvalid(() => KeyframeDecimator.reconstruct(null, [], []));
  expectInvalid(() => KeyframeDecimator.reconstruct([0, 1], [[1], [2]], []));
  expectInvalid(() => KeyframeDecimator.reconstruct([0, 1], [[1], [2]], [0, 2]));
  expectInvalid(() => KeyframeDecimator.reconstruct([0, 1], [[1], [2]], [1, 0]));
});

test("PerceptualWeights: linear interpolation, masking, inverse and validation", () => {
  const weights = PerceptualWeights.linear(4, 1.0, 4.0);
  assert.equal(weights.size(), 4);
  assertClose(weights.weight(0), 1.0, 1e-9, "w0");
  assertClose(weights.weight(1), 2.0, 1e-9, "w1");
  assertClose(weights.weight(2), 3.0, 1e-9, "w2");
  assertClose(weights.weight(3), 4.0, 1e-9, "w3");
  assertClose(PerceptualWeights.linear(1, 2.0, 5.0).weight(0), 2.0, 1e-12, "single");
  const coefficients = [10.0, 5.0, -2.0, 1.0];
  const weighted = weights.apply(coefficients);
  assertArrayClose(weights.inverse(weighted), coefficients, 1e-9, "weights inverse");
  assert.ok(weights.maskingThreshold(3, 8.0) < weights.maskingThreshold(0, 8.0));
  assertClose(weights.maskingThreshold(0, 8.0), 8.0, 1e-12, "threshold");

  expectInvalid(() => new PerceptualWeights([1.0, 0.0]));
  expectInvalid(() => new PerceptualWeights([1.0, NaN]));
  expectInvalid(() => new PerceptualWeights([1.0, Infinity]));
  expectInvalid(() => new PerceptualWeights([]));
  expectInvalid(() => new PerceptualWeights(null));
  expectInvalid(() => PerceptualWeights.linear(0, 1.0, 2.0));
  expectInvalid(() => PerceptualWeights.linear(4, 1.0, Infinity));
  assert.throws(() => weights.weight(-1), (error) => error instanceof IndexOutOfBoundsError);
  assert.throws(() => weights.weight(4), (error) => error instanceof IndexOutOfBoundsError);
  expectInvalid(() => weights.apply([1.0]));
  expectInvalid(() => weights.apply(null));
  expectInvalid(() => weights.inverse([1.0]));
  expectInvalid(() => weights.inverse(null));
});

test("MotionPredictor: Java translation search, residual and validation", () => {
  const width = 8;
  const height = 8;
  const previous = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      previous[y * width + x] = (x * 17 + y * 31 + x * y * 7) & 0xff;
    }
  }
  const current = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 2; x < width; x++) {
      current[y * width + x] = previous[y * width + x - 2];
    }
  }
  const translation = MotionPredictor.findBestTranslation(previous, current, width, height, 2);
  assert.deepEqual(translation, [2, 0]);
  const prediction = MotionPredictor.predict(previous, width, height, 2, 0);
  for (let index = 0; index < current.length; index++) {
    assert.equal(prediction[index], current[index]);
  }
  const residual = MotionPredictor.residual(previous, current, width, height, 1, -1);
  assert.deepEqual(
    Array.from(MotionPredictor.reconstruct(previous, residual, width, height, 1, -1)),
    Array.from(current)
  );
  expectInvalid(() => MotionPredictor.findBestTranslation(previous, current, width, height, -1));
  expectInvalid(() => MotionPredictor.findBestTranslation(null, current, width, height, 1));
  expectInvalid(() => MotionPredictor.predict(previous, width + 1, height, 0, 0));
  expectInvalid(() => MotionPredictor.residual(previous, current, width, height + 1, 0, 0));
  expectInvalid(() => MotionPredictor.reconstruct(null, residual, width, height, 0, 0));
});

test("RollingHash and ContentDefinedChunker: Java vectors and validation", () => {
  const hash = new RollingHash(4, 257);
  const bytes = [1, 2, 3, 4, 5, 6, 7, 8];
  for (let index = 0; index < 4; index++) hash.append(bytes[index]);
  assert.equal(hash.windowSize(), 4);
  assert.equal(hash.value(), 17107466);
  const reference = new RollingHash(4, 257);
  for (let index = 1; index < 4; index++) reference.append(bytes[index]);
  reference.append(bytes[4]);
  hash.slide(bytes[0], bytes[4]);
  assert.equal(hash.value(), reference.value());
  for (let index = 5; index < bytes.length; index++) {
    hash.slide(bytes[index - 4], bytes[index]);
  }
  assert.equal(hash.value(), 85271066);
  hash.reset();
  assert.equal(hash.value(), 0);

  const hash32 = new RollingHash(32, 257);
  const data = new Uint8Array(5000);
  for (let index = 0; index < data.length; index++) {
    data[index] = (index * 73 + (index >> 2) * 19 + 11) & 0xff;
  }
  for (let index = 0; index < 32; index++) hash32.append(data[index]);
  assert.equal(hash32.lowBits(), 3684349984);

  const chunks = ContentDefinedChunker.chunk(data, 64, 512, 128, 257);
  assert.equal(chunks.length, 79);
  const firstExpected = [
    [0, 68], [68, 64], [132, 64], [196, 64], [260, 64], [324, 64],
    [388, 64], [452, 64], [516, 64], [580, 64], [644, 64], [708, 64]
  ];
  for (let index = 0; index < firstExpected.length; index++) {
    assert.equal(chunks[index].offset, firstExpected[index][0]);
    assert.equal(chunks[index].length, firstExpected[index][1]);
  }
  const duplicate = ContentDefinedChunker.chunk(data, 64, 512, 128, 257);
  assert.equal(duplicate.length, chunks.length);
  let position = 0;
  for (let index = 0; index < chunks.length; index++) {
    assert.equal(chunks[index].offset, position);
    assert.ok(chunks[index].length > 0 && chunks[index].length <= 512);
    if (index < chunks.length - 1) assert.ok(chunks[index].length >= 64);
    assert.equal(chunks[index].offset, duplicate[index].offset);
    assert.equal(chunks[index].length, duplicate[index].length);
    position += chunks[index].length;
  }
  assert.equal(position, data.length);
  assert.equal(chunks[chunks.length - 1].offset, 4996);
  assert.equal(chunks[chunks.length - 1].length, 4);

  expectInvalid(() => new RollingHash(0, 257));
  expectInvalid(() => new RollingHash(4, 1));
  expectInvalid(() => new RollingHash(4, NaN));
  expectInvalid(() => ContentDefinedChunker.chunk(null, 64, 512, 128, 257));
  expectInvalid(() => ContentDefinedChunker.chunk(data, 0, 512, 128, 257));
  expectInvalid(() => ContentDefinedChunker.chunk(data, 64, 32, 128, 257));
  expectInvalid(() => ContentDefinedChunker.chunk(data, 64, 512, 0, 257));
  expectInvalid(() => ContentDefinedChunker.chunk(data, 64, 512, 3, 257));
});

test("SymplecticIntegrator: free particle, oscillator, diagnostics and validation", () => {
  const free = SymplecticIntegrator.simulate([0, 0], [1, 2], 4, 0.5, () => 0);
  assert.deepEqual(free.positions(), [2, 4]);
  assert.deepEqual(free.velocities(), [1, 2]);
  assert.equal(free.initialMomentum(), 3);
  assert.equal(free.finalMomentum(), 3);
  assert.equal(free.initialEnergy(), 2.5);
  assert.equal(free.finalEnergy(), 2.5);

  const objectAcceleration = {
    accelerate(step, dimension, positions) { return 0; }
  };
  const viaObject = SymplecticIntegrator.simulate([0], [1], 1, 1, objectAcceleration);
  assert.deepEqual(viaObject.positions(), [1]);

  function springAcceleration(step, dimension, positions) {
    return -positions[dimension];
  }
  const oscillated = SymplecticIntegrator.simulate([1, 0], [0, 1], 200, 0.01, springAcceleration);
  assert.ok(Math.abs(oscillated.finalEnergy() - oscillated.initialEnergy()) < 0.05);
  assert.ok(Math.abs(oscillated.velocities()[0]) > 0);

  const positionsCopy = oscillated.positions();
  positionsCopy[0] = 99;
  assert.ok(oscillated.positions()[0] !== 99);

  expectInvalid(() => SymplecticIntegrator.simulate(null, [], 1, 0.1, () => 0));
  expectInvalid(() => SymplecticIntegrator.simulate([0], [], 1, 0.1, () => 0));
  expectInvalid(() => SymplecticIntegrator.simulate([0], [0], -1, 0.1, () => 0));
  expectInvalid(() => SymplecticIntegrator.simulate([0], [0], 1, 0.0, () => 0));
  expectInvalid(() => SymplecticIntegrator.simulate([0], [0], 1, Infinity, () => 0));
  expectInvalid(() => SymplecticIntegrator.simulate([0], [0], 1, 0.1, null));
});

test("TimeSeriesCodec: Java wire vectors, XOR doubles and validation", () => {
  const values = [1000, 1100, 1210, 1330, 1450, 1700, 1800, 1800, 1950];
  const deltaOfDelta = TimeSeriesCodec.deltaOfDelta(values);
  assert.deepEqual(TimeSeriesCodec.inverseDeltaOfDelta(deltaOfDelta), values);
  assert.deepEqual(TimeSeriesCodec.deltaOfDelta([]), []);
  assert.deepEqual(TimeSeriesCodec.inverseDeltaOfDelta([]), []);
  assert.deepEqual(TimeSeriesCodec.deltaOfDelta([42]), [42]);
  assert.deepEqual(TimeSeriesCodec.inverseDeltaOfDelta([42]), [42]);

  const output = new ByteArrayBitOutputStream();
  TimeSeriesCodec.writeDeltaOfDelta(output, values);
  output.flushBits();
  const encodedBytes = output.toByteArray();
  assert.equal(
    toHex(encodedBytes),
    "0000000900000000000007d000000000000000c800000000000000140000000000000014" +
      "00000000000000000000000000000104000000000000012b00000000000000c7000000000000012c"
  );
  assert.deepEqual(
    TimeSeriesCodec.readDeltaOfDelta(new ByteArrayBitInputStream(encodedBytes)),
    values
  );

  const doubleValues = [
    0.0, -0.0, 1.5, 1.5, Math.PI, -Math.E, Number.MIN_VALUE,
    Number.MAX_VALUE, Infinity, NaN, 42.0, 42.0
  ];
  const xorOutput = new ByteArrayBitOutputStream();
  TimeSeriesCodec.writeXorDoubles(xorOutput, doubleValues);
  xorOutput.flushBits();
  const xorBytes = xorOutput.toByteArray();
  assert.equal(
    toHex(xorBytes),
    "0000000c000000000000000080060197ff41efff890fdaa22168e07f00193de3bea0f4e3" +
      "03cc005bf0a8b14576c1f7ff7ffffffffffff97a7ffffffffffffe601846ff7a"
  );
  const decodedDoubles = TimeSeriesCodec.readXorDoubles(new ByteArrayBitInputStream(xorBytes));
  assert.equal(decodedDoubles.length, doubleValues.length);
  for (let index = 0; index < doubleValues.length; index++) {
    assert.equal(rawBits(decodedDoubles[index]), rawBits(doubleValues[index]));
  }

  const emptyXor = new ByteArrayBitOutputStream();
  TimeSeriesCodec.writeXorDoubles(emptyXor, []);
  emptyXor.flushBits();
  assert.deepEqual(
    TimeSeriesCodec.readXorDoubles(new ByteArrayBitInputStream(emptyXor.toByteArray())),
    []
  );

  const badCount = new ByteArrayBitOutputStream();
  new UnsignedInteger(2147483648, 32).writeTo(badCount);
  badCount.flushBits();
  expectInvalid(() => TimeSeriesCodec.readDeltaOfDelta(
    new ByteArrayBitInputStream(badCount.toByteArray())
  ));

  const badWindow = new ByteArrayBitOutputStream();
  new UnsignedInteger(2, 32).writeTo(badWindow);
  for (let bit = 0; bit < 64; bit++) badWindow.writeBit(Bit.FALSE);
  badWindow.writeBit(Bit.TRUE);
  new UnsignedInteger(63, 6).writeTo(badWindow);
  new UnsignedInteger(1, 6).writeTo(badWindow);
  badWindow.flushBits();
  expectInvalid(() => TimeSeriesCodec.readXorDoubles(
    new ByteArrayBitInputStream(badWindow.toByteArray())
  ));

  expectInvalid(() => TimeSeriesCodec.deltaOfDelta(null));
  expectInvalid(() => TimeSeriesCodec.inverseDeltaOfDelta(null));
  expectInvalid(() => TimeSeriesCodec.writeDeltaOfDelta(null, values));
  expectInvalid(() => TimeSeriesCodec.writeDeltaOfDelta(new ByteArrayBitOutputStream(), null));
  expectInvalid(() => TimeSeriesCodec.readDeltaOfDelta(null));
  expectInvalid(() => TimeSeriesCodec.writeXorDoubles(null, []));
  expectInvalid(() => TimeSeriesCodec.writeXorDoubles(new ByteArrayBitOutputStream(), null));
  expectInvalid(() => TimeSeriesCodec.readXorDoubles(null));
  expectInvalid(() => TimeSeriesCodec.deltaOfDelta([NaN]));
  expectInvalid(() => TimeSeriesCodec.inverseDeltaOfDelta([Infinity]));
});

test("XorRollbackDelta: delta, apply, empty and validation", () => {
  const base = new Uint8Array([0, 1, 2, 255, 0x55]);
  const current = new Uint8Array([0, 3, 2, 0, 0xaa]);
  const delta = XorRollbackDelta.delta(base, current);
  assert.deepEqual(Array.from(delta), [0, 2, 0, 255, 255]);
  assert.deepEqual(
    Array.from(XorRollbackDelta.apply(base, delta)),
    Array.from(current)
  );
  assert.deepEqual(Array.from(XorRollbackDelta.delta(new Uint8Array(0), new Uint8Array(0))), []);
  expectInvalid(() => XorRollbackDelta.delta(null, current));
  expectInvalid(() => XorRollbackDelta.delta(base, null));
  expectInvalid(() => XorRollbackDelta.apply(base, new Uint8Array(2)));
});
