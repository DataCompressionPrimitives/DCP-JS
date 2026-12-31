// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";

import {
  GAMMA,
  Mix64Util,
  addLongBits,
  boundedInt,
  longBitsFromWords,
  longBitsToNumber,
  longFromSafeInteger,
  mix,
  multiplyLongBits,
  numberOfLeadingZerosLongBits,
  shiftLeftLongBits,
  shiftRightUnsignedLongBits,
  subtractLongBits,
  toLongBits,
  unitDouble,
  unsignedRemainderLongBits,
  xorLongBits
} from "../dist/esm/util/mix64_util.js";

import { BandingTransformer } from "../dist/esm/lossy/banding_transformer.js";
import { BloomFilterQuantizer } from "../dist/esm/lossy/bloom_filter_quantizer.js";
import { ClusteringTransformer } from "../dist/esm/lossy/clustering_transformer.js";
import { DifferentialTransformer } from "../dist/esm/lossy/differential_transformer.js";
import { DimensionalSampler } from "../dist/esm/lossy/dimensional_sampler.js";
import { DynamicRangeTransformer } from "../dist/esm/lossy/dynamic_range_transformer.js";
import { EigenvalueSampler } from "../dist/esm/lossy/eigenvalue_sampler.js";
import { ExponentialRangeTransformer } from "../dist/esm/lossy/exponential_range_transformer.js";
import { FractalTransformer } from "../dist/esm/lossy/fractal_transformer.js";
import {
  Format,
  GroupWiseQuantizer,
  GroupWiseQuantized
} from "../dist/esm/lossy/group_wise_quantizer.js";
import { HyperLogLog } from "../dist/esm/lossy/hyper_log_log.js";
import { JohnsonLindenstraussSketch } from "../dist/esm/lossy/johnson_lindenstrauss_sketch.js";
import {
  KvCacheDeltaCodec,
  KvCacheDeltaHint,
  KvCacheDeltaResult
} from "../dist/esm/lossy/kv_cache_delta_codec.js";
import { MatryoshkaVectorQuantizer } from "../dist/esm/lossy/matryoshka_vector_quantizer.js";
import {
  OrthogonalBlockFloatCodec,
  OrthogonalBlockFloatHint
} from "../dist/esm/lossy/orthogonal_block_float_codec.js";
import { PeriodicWaveTransformer } from "../dist/esm/lossy/periodic_wave_transformer.js";
import { PolynomialEquationQuantizer } from "../dist/esm/lossy/polynomial_equation_quantizer.js";
import { RegressionTransformer } from "../dist/esm/lossy/regression_transformer.js";
import { ScalarQuantizer } from "../dist/esm/lossy/scalar_quantizer.js";
import {
  TensorTrainPacking,
  TensorTrainPackingCore
} from "../dist/esm/lossy/tensor_train_packing.js";
import {
  TopKSparseDeltaCodec,
  TopKSparseDeltaResult
} from "../dist/esm/lossy/top_k_sparse_delta_codec.js";
import { VectorQuantizer } from "../dist/esm/lossy/vector_quantizer.js";
import { ProgressiveHint } from "../dist/esm/progressive_hint.js";
import { ByteArrayBitInputStream } from "../dist/esm/io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../dist/esm/io/impl/byte_array_bit_output_stream.js";
import { IndexOutOfBoundsError, InvalidArgumentError } from "../dist/esm/errors.js";

function encode(writer) {
  const output = new ByteArrayBitOutputStream();
  writer(output);
  output.flushBits();
  return output.toByteArray();
}

function decode(reader, encoded) {
  return reader(new ByteArrayBitInputStream(encoded));
}

function roundTrip(writer, reader) {
  return decode(reader, encode(writer));
}

function closeTo(expected, actual, tolerance) {
  assert.ok(
    Math.abs(expected - actual) <= tolerance,
    "Expected " + expected + " but got " + actual + " (tolerance " + tolerance + ")"
  );
}

function hexWords(bits) {
  const hi = ("00000000" + (bits.hi >>> 0).toString(16)).slice(-8);
  const lo = ("00000000" + (bits.lo >>> 0).toString(16)).slice(-8);
  return hi + lo;
}

test("Mix64Util matches Java SplitMix64 vector and helpers", () => {
  assert.equal(hexWords(GAMMA), "9e3779b97f4a7c15");
  assert.equal(hexWords(mix(0)), "e220a8397b1dcdaf");
  assert.equal(hexWords(mix({ hi: 0, lo: 0 })), "e220a8397b1dcdaf");
  assert.equal(hexWords(Mix64Util.mix(0)), "e220a8397b1dcdaf");
  assert.equal(hexWords(GAMMA), "9e3779b97f4a7c15");

  const unit = unitDouble({ hi: 0x01234567, lo: 0x89abcdef });
  assert.ok(unit >= 0.0 && unit < 1.0);
  assert.equal(unitDouble({ hi: 0, lo: 0 }), 0.0);
  assert.ok(unitDouble({ hi: 0xffffffff, lo: 0xffffffff }) < 1.0);

  assert.equal(boundedInt(123, 1), 0);
  assert.equal(boundedInt(123, 7), 123 % 7);
  assert.equal(unsignedRemainderLongBits({ hi: 0, lo: 123 }, 7), 123 % 7);
  const bounded = boundedInt(123, 7);
  assert.ok(bounded >= 0 && bounded < 7);
  assert.equal(unsignedRemainderLongBits({ hi: 0xffffffff, lo: 0xffffffff }, 1000), 615);
  assert.throws(() => boundedInt(0, 0), InvalidArgumentError);
  assert.throws(() => boundedInt(0, -1), InvalidArgumentError);
  assert.throws(() => boundedInt(0, 1.5), InvalidArgumentError);

  const two = longFromSafeInteger(2);
  const gammaTwice = addLongBits(GAMMA, GAMMA);
  assert.deepEqual(multiplyLongBits(GAMMA, two), gammaTwice);
  assert.deepEqual(subtractLongBits(gammaTwice, GAMMA), GAMMA);
  assert.deepEqual(xorLongBits(GAMMA, GAMMA), { hi: 0, lo: 0 });
  assert.equal(numberOfLeadingZerosLongBits({ hi: 0, lo: 0 }), 64);
  assert.equal(numberOfLeadingZerosLongBits({ hi: 0, lo: 1 }), 63);
  assert.equal(numberOfLeadingZerosLongBits({ hi: 0x80000000, lo: 0 }), 0);
  const negativeOne = longFromSafeInteger(-1);
  assert.equal(negativeOne.hi, 0xffffffff);
  assert.equal(negativeOne.lo, 0xffffffff);
  assert.equal(longBitsToNumber(longFromSafeInteger(-12345)), -12345);
  assert.deepEqual(toLongBits(5), longFromSafeInteger(5));
  assert.deepEqual(shiftRightUnsignedLongBits(shiftLeftLongBits({ hi: 0, lo: 1 }, 40), 40), { hi: 0, lo: 1 });
  assert.deepEqual(longBitsFromWords(1, 2), { hi: 1, lo: 2 });
});

test("BandingTransformer roundtrip, validation and empty input", () => {
  const values = [0.1, 1.2, 2.4];
  const banded = roundTrip(
    (out) => BandingTransformer.writeTo(out, values, 1.0),
    BandingTransformer.readFrom
  );
  for (let index = 0; index < values.length; index++) {
    assert.ok(Math.abs(banded[index] - values[index]) <= 0.5);
  }
  const empty = roundTrip(
    (out) => BandingTransformer.writeTo(out, [], 1.0),
    BandingTransformer.readFrom
  );
  assert.deepEqual(empty, []);
  assert.throws(() => BandingTransformer.writeTo(new ByteArrayBitOutputStream(), null, 1), InvalidArgumentError);
  assert.throws(() => BandingTransformer.writeTo(new ByteArrayBitOutputStream(), values, 0), InvalidArgumentError);
  assert.throws(() => BandingTransformer.writeTo(new ByteArrayBitOutputStream(), values, Infinity), InvalidArgumentError);
});

test("DifferentialTransformer transform, inverse and roundtrip", () => {
  const values = [1.5, 2.0, 10.0, 9.5, 100.0];
  const deltas = DifferentialTransformer.transform(values);
  closeTo(1.5, deltas[0], 0);
  closeTo(0.5, deltas[1], 0);
  closeTo(-0.5, deltas[3], 0);
  const inverse = DifferentialTransformer.inverse(deltas);
  for (let index = 0; index < values.length; index++) closeTo(values[index], inverse[index], 0);
  const decoded = roundTrip(
    (out) => DifferentialTransformer.writeTo(out, values),
    DifferentialTransformer.readFrom
  );
  for (let index = 0; index < values.length; index++) closeTo(values[index], decoded[index], 0);
  assert.throws(() => DifferentialTransformer.transform(null), InvalidArgumentError);
  assert.throws(() => DifferentialTransformer.inverse(null), InvalidArgumentError);
});

test("DimensionalSampler sample, serde, dimensions and flatten", () => {
  const points = [[1, 2, 3], [4, 5, 6], [7, 8, 9]];
  const sampled = DimensionalSampler.sample(points, [0, 2]);
  assert.deepEqual(sampled[0], [1, 3]);
  assert.deepEqual(sampled[1], [4, 6]);
  assert.deepEqual(sampled[2], [7, 9]);
  const encoded = encode((out) => DimensionalSampler.writeTo(out, points, [0, 2]));
  const decoded = decode(DimensionalSampler.readFrom, encoded);
  assert.deepEqual(decoded[0], sampled[0]);
  assert.deepEqual(decoded[2], sampled[2]);
  assert.deepEqual(decode(DimensionalSampler.readDimensions, encoded), [0, 2]);
  assert.deepEqual(DimensionalSampler.flatten(sampled), [1, 3, 4, 6, 7, 9]);
  assert.deepEqual(DimensionalSampler.flatten([]), []);
  assert.throws(() => DimensionalSampler.sample(null, [0]), InvalidArgumentError);
  assert.throws(() => DimensionalSampler.sample([[1]], [2]), InvalidArgumentError);
  assert.throws(() => DimensionalSampler.sample([[1]], [-1]), InvalidArgumentError);
});

test("DynamicRangeTransformer roundtrip, empty and validation", () => {
  const values = [-10, -1, 0, 5, 10];
  const decoded = roundTrip(
    (out) => DynamicRangeTransformer.writeTo(out, values, 8),
    DynamicRangeTransformer.readFrom
  );
  assert.equal(decoded.length, values.length);
  for (let index = 0; index < values.length; index++) {
    closeTo(values[index], decoded[index], 20.0 / 255 + 0.01);
  }
  const empty = roundTrip(
    (out) => DynamicRangeTransformer.writeTo(out, [], 8),
    DynamicRangeTransformer.readFrom
  );
  assert.deepEqual(empty, []);
  const constant = roundTrip(
    (out) => DynamicRangeTransformer.writeTo(out, [3.5, 3.5], 4),
    DynamicRangeTransformer.readFrom
  );
  assert.deepEqual(constant, [3.5, 3.5]);
  assert.throws(() => DynamicRangeTransformer.writeTo(new ByteArrayBitOutputStream(), values, 0), InvalidArgumentError);
  assert.throws(() => DynamicRangeTransformer.writeTo(new ByteArrayBitOutputStream(), values, 33), InvalidArgumentError);
  assert.throws(() => DynamicRangeTransformer.writeTo(new ByteArrayBitOutputStream(), [NaN], 8), InvalidArgumentError);
});

test("EigenvalueSampler reconstruction and roundtrip", () => {
  const data = [[0, 0], [1, 2], [2, 4], [3, 6], [4, 8]];
  const sampled = EigenvalueSampler.sample(data, 1);
  for (let row = 0; row < data.length; row++) {
    closeTo(data[row][0], sampled[row][0], 1e-5);
    closeTo(data[row][1], sampled[row][1], 1e-5);
  }
  const decoded = roundTrip(
    (out) => EigenvalueSampler.writeTo(out, data, 2),
    EigenvalueSampler.readFrom
  );
  for (let row = 0; row < data.length; row++) {
    closeTo(data[row][0], decoded[row][0], 1e-5);
    closeTo(data[row][1], decoded[row][1], 1e-5);
  }
  const emptyDecoded = roundTrip(
    (out) => EigenvalueSampler.writeTo(out, [], 1),
    EigenvalueSampler.readFrom
  );
  assert.deepEqual(emptyDecoded, []);
  assert.deepEqual(EigenvalueSampler.sample([], 3), []);
  assert.throws(() => EigenvalueSampler.sample(null, 1), InvalidArgumentError);
  assert.throws(() => EigenvalueSampler.sample([[1, 2]], -1), InvalidArgumentError);
  assert.throws(() => EigenvalueSampler.sample([[1, 2]], 3), InvalidArgumentError);
  assert.throws(() => EigenvalueSampler.sample([[]], 0), InvalidArgumentError);
});

test("ExponentialRangeTransformer roundtrip and validation", () => {
  const values = [0.001, 0.01, 0.1, 1.0, 10.0, 100.0, 1000.0];
  const decoded = roundTrip(
    (out) => ExponentialRangeTransformer.writeTo(out, values, 12),
    ExponentialRangeTransformer.readFrom
  );
  for (let index = 0; index < values.length; index++) {
    const relativeError = Math.abs(decoded[index] - values[index]) / values[index];
    assert.ok(relativeError < 0.02, "Relative error too large: " + relativeError);
  }
  const empty = roundTrip(
    (out) => ExponentialRangeTransformer.writeTo(out, [], 8),
    ExponentialRangeTransformer.readFrom
  );
  assert.deepEqual(empty, []);
  assert.throws(
    () => ExponentialRangeTransformer.writeTo(new ByteArrayBitOutputStream(), [0.0], 8),
    InvalidArgumentError
  );
  assert.throws(
    () => ExponentialRangeTransformer.writeTo(new ByteArrayBitOutputStream(), [-1.0], 8),
    InvalidArgumentError
  );
  assert.throws(
    () => ExponentialRangeTransformer.writeTo(new ByteArrayBitOutputStream(), values, 33),
    InvalidArgumentError
  );
});

test("FractalTransformer and PeriodicWaveTransformer roundtrips", () => {
  const linear = [];
  for (let index = 0; index < 11; index++) linear.push(index * 2.0);
  const fractal = roundTrip(
    (out) => FractalTransformer.writeTo(out, linear, 2),
    FractalTransformer.readFrom
  );
  assert.deepEqual(fractal, linear);
  const emptyFractal = roundTrip(
    (out) => FractalTransformer.writeTo(out, [], 3),
    FractalTransformer.readFrom
  );
  assert.deepEqual(emptyFractal, []);
  assert.throws(() => FractalTransformer.writeTo(new ByteArrayBitOutputStream(), linear, 0), InvalidArgumentError);

  const pattern = [1, 2, 3];
  const periodic = [];
  for (let index = 0; index < 12; index++) periodic.push(pattern[index % 3]);
  const reconstructed = roundTrip(
    (out) => PeriodicWaveTransformer.writeTo(out, periodic, 3),
    PeriodicWaveTransformer.readFrom
  );
  assert.deepEqual(reconstructed, periodic);
  const emptyWave = roundTrip(
    (out) => PeriodicWaveTransformer.writeTo(out, [], 5),
    PeriodicWaveTransformer.readFrom
  );
  assert.deepEqual(emptyWave, []);
  assert.throws(
    () => PeriodicWaveTransformer.writeTo(new ByteArrayBitOutputStream(), periodic, 0),
    InvalidArgumentError
  );
  assert.throws(
    () => PeriodicWaveTransformer.writeTo(new ByteArrayBitOutputStream(), periodic, 65537),
    InvalidArgumentError
  );
});

test("RegressionTransformer and PolynomialEquationQuantizer roundtrips", () => {
  const linear = [];
  const quadratic = [];
  for (let index = 0; index < 20; index++) {
    linear.push(3.0 + 2.0 * index);
    quadratic.push(1.0 + 2.0 * index + 0.5 * index * index);
  }
  const linearDecoded = roundTrip(
    (out) => PolynomialEquationQuantizer.writeTo(out, linear, 1),
    PolynomialEquationQuantizer.readFrom
  );
  for (let index = 0; index < 20; index++) closeTo(linear[index], linearDecoded[index], 1e-6);
  const quadraticDecoded = roundTrip(
    (out) => PolynomialEquationQuantizer.writeTo(out, quadratic, 2),
    PolynomialEquationQuantizer.readFrom
  );
  for (let index = 0; index < 20; index++) closeTo(quadratic[index], quadraticDecoded[index], 1e-5);
  const cubic = [];
  for (let index = 0; index < 10; index++) cubic.push(2 - index + 0.5 * index * index + 0.125 * index * index * index);
  const cubicDecoded = roundTrip(
    (out) => PolynomialEquationQuantizer.writeTo(out, cubic, 3),
    PolynomialEquationQuantizer.readFrom
  );
  for (let index = 0; index < 10; index++) closeTo(cubic[index], cubicDecoded[index], 1e-5);
  const regressionDecoded = roundTrip(
    (out) => RegressionTransformer.writeTo(out, linear),
    RegressionTransformer.readFrom
  );
  for (let index = 0; index < 20; index++) closeTo(linear[index], regressionDecoded[index], 1e-6);
  assert.deepEqual(RegressionTransformer.fitLinear([5]), [5, 0]);
  assert.throws(() => RegressionTransformer.fitLinear(null), InvalidArgumentError);
  assert.throws(
    () => PolynomialEquationQuantizer.writeTo(new ByteArrayBitOutputStream(), linear, -1),
    InvalidArgumentError
  );
  assert.throws(
    () => PolynomialEquationQuantizer.writeTo(new ByteArrayBitOutputStream(), linear, 9),
    InvalidArgumentError
  );
});

test("ScalarQuantizer scalar, array, wire and validation", () => {
  assert.equal(ScalarQuantizer.quantize(1.2, 0.5), 2);
  assert.equal(ScalarQuantizer.quantize(-1.2, 0.5), -2);
  closeTo(1.0, ScalarQuantizer.dequantize(2, 0.5), 0);
  assert.deepEqual(ScalarQuantizer.quantize([-1.2, 0.3, 2.7], 0.5), [-2, 1, 5]);
  assert.deepEqual(ScalarQuantizer.dequantize([-2, 1, 5], 0.5), [-1.0, 0.5, 2.5]);
  assert.deepEqual(ScalarQuantizer.dequantize([-2, 1, 5], 1), [-2, 1, 5]);

  const values = [-1.2, 0.3, 2.7];
  const scaled = roundTrip(
    (out) => ScalarQuantizer.writeTo(out, values, 0.5),
    ScalarQuantizer.readFrom
  );
  for (let index = 0; index < values.length; index++) {
    assert.ok(Math.abs(scaled[index] - values[index]) <= 0.25 + 1e-9);
  }
  const empty = roundTrip(
    (out) => ScalarQuantizer.writeTo(out, [], 0.5),
    ScalarQuantizer.readFrom
  );
  assert.deepEqual(empty, []);
  assert.throws(
    () => ScalarQuantizer.writeTo(new ByteArrayBitOutputStream(), [1.0], 0.0),
    InvalidArgumentError
  );
  assert.throws(() => ScalarQuantizer.quantize(Infinity, 1), InvalidArgumentError);
  assert.throws(() => ScalarQuantizer.quantize(NaN, 1), InvalidArgumentError);
  assert.throws(() => ScalarQuantizer.quantize([1], 0), InvalidArgumentError);
  assert.throws(() => ScalarQuantizer.quantize([1], -1), InvalidArgumentError);
  assert.throws(() => ScalarQuantizer.dequantize(null, 1), InvalidArgumentError);
  assert.throws(() => ScalarQuantizer.quantize(null, 1), InvalidArgumentError);
});

test("VectorQuantizer roundtrip, empty and validation", () => {
  const vectors = [[0, 0], [1, 0], [10, 10], [11, 10]];
  const decoded = roundTrip(
    (out) => VectorQuantizer.writeTo(out, vectors, 2, 10),
    VectorQuantizer.readFrom
  );
  assert.equal(decoded.length, 4);
  for (let row = 0; row < vectors.length; row++) {
    const dx = decoded[row][0] - vectors[row][0];
    const dy = decoded[row][1] - vectors[row][1];
    assert.ok(Math.sqrt(dx * dx + dy * dy) < 2.0);
  }
  const empty = roundTrip(
    (out) => VectorQuantizer.writeTo(out, [], 2, 1),
    VectorQuantizer.readFrom
  );
  assert.deepEqual(empty, []);
  const single = roundTrip(
    (out) => VectorQuantizer.writeTo(out, [[1, 2], [3, 4]], 1, 0),
    VectorQuantizer.readFrom
  );
  assert.deepEqual(single, [[1, 2], [1, 2]]);
  assert.throws(
    () => VectorQuantizer.writeTo(new ByteArrayBitOutputStream(), [[1]], 0, 1),
    InvalidArgumentError
  );
  assert.throws(
    () => VectorQuantizer.writeTo(new ByteArrayBitOutputStream(), [[1]], 257, 1),
    InvalidArgumentError
  );
  assert.throws(
    () => VectorQuantizer.writeTo(new ByteArrayBitOutputStream(), [[1]], 2, -1),
    InvalidArgumentError
  );
  assert.throws(
    () => VectorQuantizer.writeTo(new ByteArrayBitOutputStream(), [[]], 2, 1),
    InvalidArgumentError
  );
});

test("BloomFilterQuantizer membership, serde and defensive copies", () => {
  const filter = new BloomFilterQuantizer(2048, 5);
  for (let value = 0; value < 100; value++) filter.add(value);
  for (let value = 0; value < 100; value++) assert.equal(filter.mightContain(value), true);
  let falsePositives = 0;
  for (let value = 1000; value < 2000; value++) {
    if (filter.mightContain(value)) falsePositives++;
  }
  assert.ok(falsePositives < 50, "Too many false positives: " + falsePositives);
  const decoded = roundTrip((out) => filter.writeTo(out), BloomFilterQuantizer.readFrom);
  for (let value = 0; value < 100; value++) assert.equal(decoded.mightContain(value), true);
  assert.notEqual(decoded.bits().length, 0);
  const originalBits = filter.bits();
  const originalByte = originalBits[0];
  originalBits[0] = 255;
  assert.equal(filter.bits()[0], originalByte);
  assert.throws(() => new BloomFilterQuantizer(0, 1), InvalidArgumentError);
  assert.throws(() => new BloomFilterQuantizer(8, 0), InvalidArgumentError);
  assert.throws(() => BloomFilterQuantizer.readFrom(null), InvalidArgumentError);
  assert.throws(() => filter.writeTo(null), InvalidArgumentError);
});

test("ClusteringTransformer and HyperLogLog roundtrips", () => {
  const values = [0, 0.5, 1.0, 100, 100.5, 101];
  const decoded = roundTrip(
    (out) => ClusteringTransformer.writeTo(out, values, 2, 10),
    ClusteringTransformer.readFrom
  );
  assert.equal(decoded.length, values.length);
  for (let index = 0; index < 3; index++) closeTo(0.5, decoded[index], 1.0);
  for (let index = 3; index < 6; index++) closeTo(100.5, decoded[index], 1.0);
  const emptyClustering = roundTrip(
    (out) => ClusteringTransformer.writeTo(out, [], 2, 3),
    ClusteringTransformer.readFrom
  );
  assert.deepEqual(emptyClustering, []);
  assert.throws(
    () => ClusteringTransformer.writeTo(new ByteArrayBitOutputStream(), values, 0, 1),
    InvalidArgumentError
  );
  assert.throws(
    () => ClusteringTransformer.writeTo(new ByteArrayBitOutputStream(), values, 257, 1),
    InvalidArgumentError
  );
  assert.throws(
    () => ClusteringTransformer.writeTo(new ByteArrayBitOutputStream(), values, 2, -1),
    InvalidArgumentError
  );

  const sketch = new HyperLogLog(12);
  for (let value = 0; value < 5000; value++) sketch.add(value);
  const estimate = sketch.estimate();
  assert.ok(estimate > 4000 && estimate < 6000, "Estimate out of range: " + estimate);
  const hllDecoded = roundTrip((out) => sketch.writeTo(out), HyperLogLog.readFrom);
  closeTo(estimate, hllDecoded.estimate(), 0.5);
  assert.throws(() => new HyperLogLog(3), InvalidArgumentError);
  assert.throws(() => new HyperLogLog(17), InvalidArgumentError);
  assert.throws(() => HyperLogLog.readFrom(null), InvalidArgumentError);
  assert.throws(() => sketch.writeTo(null), InvalidArgumentError);
});

test("GroupWiseQuantizer INT4, INT3 and NF4 bounds, outliers and validation", () => {
  const values = [1.0, -2.0, 0.5, 9.5, 3.0, -0.25, 0.0, 21.0, -0.5];
  const formats = [Format.INT4, Format.INT3, Format.NF4];
  assert.deepEqual(formats, ["INT4", "INT3", "NF4"]);
  assert.equal(GroupWiseQuantizer.Format, Format);
  for (const format of formats) {
    const quantized = GroupWiseQuantizer.quantize(values, 4, format, 1);
    assert.equal(quantized.valueCount(), values.length);
    assert.equal(quantized.groupSize(), 4);
    assert.equal(quantized.format(), format);
    assert.equal(quantized.outlierLimit(), 1);
    assert.equal(quantized.groupCount(), 3);
    assert.ok(quantized instanceof GroupWiseQuantized);
    const restored = GroupWiseQuantizer.dequantize(quantized);
    assert.equal(restored.length, values.length);
    for (let group = 0; group < quantized.groupCount(); group++) {
      const start = group * 4;
      const end = Math.min(values.length, start + 4);
      const scale = quantized.scales()[group];
      const outlierIndices = quantized.outlierIndices();
      const outlierValues = quantized.outlierValues();
      for (let entry = 0; entry < quantized.outlierCounts()[group]; entry++) {
        assert.equal(outlierValues[start + entry], restored[outlierIndices[start + entry]]);
      }
      if (format === "NF4") {
        let maximum = 0;
        for (let index = start; index < end; index++) maximum = Math.max(maximum, Math.abs(values[index]));
        for (let index = start; index < end; index++) {
          let outlier = false;
          for (let entry = 0; entry < quantized.outlierCounts()[group]; entry++) {
            if (outlierIndices[start + entry] === index) outlier = true;
          }
          if (outlier) continue;
          assert.ok(Math.abs(values[index] - restored[index]) <= maximum * 0.35 + 1e-5);
        }
      } else {
        for (let index = start; index < end; index++) {
          let outlier = false;
          for (let entry = 0; entry < quantized.outlierCounts()[group]; entry++) {
            if (outlierIndices[start + entry] === index) outlier = true;
          }
          if (outlier) continue;
          assert.ok(Math.abs(values[index] - restored[index]) <= scale * 0.5 + 1e-5);
        }
      }
    }
  }
  for (const format of formats) {
    const empty = GroupWiseQuantizer.quantize([], 4, format, 1);
    assert.equal(empty.groupCount(), 0);
    assert.equal(GroupWiseQuantizer.dequantize(empty).length, 0);
    const single = GroupWiseQuantizer.quantize([3.25], 4, format, 0);
    assert.equal(single.groupCount(), 1);
    assert.equal(GroupWiseQuantizer.dequantize(single).length, 1);
    assert.deepEqual(
      GroupWiseQuantizer.dequantize(GroupWiseQuantizer.quantize([0.0, 0.0, 0.0], 2, format, 1)),
      [0.0, 0.0, 0.0]
    );
    const allOutliers = GroupWiseQuantizer.quantize([1.0, -5.0], 2, format, 5);
    assert.equal(allOutliers.outlierCounts()[0], 2);
    assert.deepEqual(GroupWiseQuantizer.dequantize(allOutliers), [1.0, -5.0]);
  }
  const quantized = GroupWiseQuantizer.quantize([1.0, 9.0], 2, Format.INT4, 1);
  const scales = quantized.scales();
  const originalScale = quantized.scales()[0];
  scales[0] = 99.0;
  assert.equal(quantized.scales()[0], originalScale);
  assert.notEqual(quantized.scales()[0], 99.0);
  const codes = quantized.codes();
  const originalCode = quantized.codes()[0];
  codes[0] = 42;
  assert.equal(quantized.codes()[0], originalCode);
  const outlierIndices = quantized.outlierIndices();
  const originalOutlier = quantized.outlierIndices()[0];
  outlierIndices[0] = 77;
  assert.equal(quantized.outlierIndices()[0], originalOutlier);
  assert.throws(() => GroupWiseQuantizer.quantize(null, 2, Format.INT4, 0), InvalidArgumentError);
  assert.throws(() => GroupWiseQuantizer.quantize([1], 0, Format.INT4, 0), InvalidArgumentError);
  assert.throws(() => GroupWiseQuantizer.quantize([1], 2, null, 0), InvalidArgumentError);
  assert.throws(() => GroupWiseQuantizer.quantize([1], 2, "BAD", 0), InvalidArgumentError);
  assert.throws(() => GroupWiseQuantizer.quantize([1], 2, Format.INT4, -1), InvalidArgumentError);
  assert.throws(() => GroupWiseQuantizer.dequantize(null), InvalidArgumentError);
});

test("JohnsonLindenstraussSketch determinism, norm approximation and validation", () => {
  const vector = [];
  for (let index = 0; index < 128; index++) {
    vector.push(Math.sin(index * 0.37) + (index % 5) * 0.1);
  }
  const first = JohnsonLindenstraussSketch.sketch(vector, 64, 2, 12345);
  const second = JohnsonLindenstraussSketch.sketch(vector, 64, 2, 12345);
  const different = JohnsonLindenstraussSketch.sketch(vector, 64, 2, 54321);
  assert.deepEqual(first, second);
  assert.notDeepEqual(first, different);
  assert.equal(first.length, 64);
  let originalSum = 0;
  let sketchSum = 0;
  for (let index = 0; index < vector.length; index++) originalSum += vector[index] * vector[index];
  for (let index = 0; index < first.length; index++) sketchSum += first[index] * first[index];
  const ratio = Math.sqrt(sketchSum) / Math.sqrt(originalSum);
  assert.ok(ratio > 0.5 && ratio < 2.0, "Sketch norm ratio out of bounds: " + ratio);
  assert.equal(JohnsonLindenstraussSketch.sketch(vector, 32).length, 32);
  const floats = [];
  for (let index = 0; index < 32; index++) floats.push(vector[index]);
  const floatSketch = JohnsonLindenstraussSketch.sketch(new Float32Array(floats), 16, 3, 7);
  assert.equal(floatSketch.length, 16);
  assert.deepEqual(floatSketch, JohnsonLindenstraussSketch.sketch(new Float32Array(floats), 16, 3, 7));
  const explicitFloat = JohnsonLindenstraussSketch.sketchFloats(floats, 16, 3, 7);
  assert.deepEqual(floatSketch, explicitFloat);
  assert.deepEqual(JohnsonLindenstraussSketch.sketchDoubles(floats, 16, 3, 7), JohnsonLindenstraussSketch.sketch(floats, 16, 3, 7));
  assert.deepEqual(
    JohnsonLindenstraussSketch.sketch(new Array(10).fill(0), 8, 2, 1),
    new Array(8).fill(0)
  );
  assert.deepEqual(
    JohnsonLindenstraussSketch.sketch(new Float32Array(10), 8, 2, 1),
    new Array(8).fill(0)
  );
  assert.throws(() => JohnsonLindenstraussSketch.sketch(null, 8), InvalidArgumentError);
  assert.throws(() => JohnsonLindenstraussSketch.sketchFloats(null, 8), InvalidArgumentError);
  assert.throws(() => JohnsonLindenstraussSketch.sketch([1], 0), InvalidArgumentError);
  assert.throws(() => JohnsonLindenstraussSketch.sketch([1], 8, 0), InvalidArgumentError);
  assert.throws(() => JohnsonLindenstraussSketch.sketchFloats([1], 8, -1), InvalidArgumentError);
});

test("KvCacheDeltaCodec roundtrip, outliers, defensive copies and validation", () => {
  const values = [
    1.0, 2.0,
    1.1, 2.1,
    50.0, 2.2,
    1.2, 2.3
  ];
  const hint = new KvCacheDeltaHint(2, 1);
  assert.equal(hint.channels(), 2);
  assert.equal(hint.outlierLimit(), 1);
  assert.equal(KvCacheDeltaCodec.Hint, KvCacheDeltaHint);
  const result = KvCacheDeltaCodec.encode(values, hint);
  assert.ok(result instanceof KvCacheDeltaResult);
  assert.equal(KvCacheDeltaCodec.Result, KvCacheDeltaResult);
  assert.equal(result.sequenceLength(), 4);
  assert.equal(result.channels(), 2);
  assert.equal(result.outlierLimit(), 1);
  const restored = KvCacheDeltaCodec.decode(result);
  assert.equal(restored[4], 50.0);
  assert.equal(restored[0], 1.0);
  closeTo(1.1, restored[2], 0.5);
  closeTo(2.3, restored[7], 0.5);
  const empty = KvCacheDeltaCodec.encode([], new KvCacheDeltaHint(2, 1));
  assert.equal(empty.sequenceLength(), 0);
  assert.deepEqual(KvCacheDeltaCodec.decode(empty), []);
  const codes = result.channelScales();
  codes[0] = 99.0;
  assert.notEqual(result.channelScales()[0], 99.0);
  const rawCodes = result.codes();
  const originalCode = rawCodes[0];
  rawCodes[0] = 42;
  assert.equal(result.codes()[0], originalCode);
  assert.throws(() => KvCacheDeltaCodec.encode(null, hint), InvalidArgumentError);
  assert.throws(() => KvCacheDeltaCodec.encode(values, null), InvalidArgumentError);
  assert.throws(() => KvCacheDeltaCodec.encode(new Array(3).fill(0), hint), InvalidArgumentError);
  assert.throws(() => new KvCacheDeltaHint(0, 0), InvalidArgumentError);
  assert.throws(() => new KvCacheDeltaHint(2, -1), InvalidArgumentError);
  assert.throws(() => KvCacheDeltaCodec.decode(null), InvalidArgumentError);
});

test("MatryoshkaVectorQuantizer ordered prefixes and ProgressiveHint layers", () => {
  const vector = [];
  for (let index = 0; index < 256; index++) vector.push(Math.sin(index * 0.11) * 10.0);
  const dimensions = [64, 128, 256];
  const all = MatryoshkaVectorQuantizer.quantize(vector, dimensions, new ProgressiveHint(256));
  assert.equal(all.length, 3);
  assert.equal(all[0].length, 64);
  assert.equal(all[1].length, 128);
  assert.equal(all[2].length, 256);
  const firstTwo = MatryoshkaVectorQuantizer.quantize(
    vector,
    dimensions,
    new ProgressiveHint(256, 100, 1)
  );
  assert.equal(firstTwo.length, 2);
  assert.equal(firstTwo[1].length, 128);
  const firstOnly = MatryoshkaVectorQuantizer.quantize(
    vector,
    dimensions,
    new ProgressiveHint(256, null, 0)
  );
  assert.equal(firstOnly.length, 1);
  assert.equal(firstOnly[0].length, 64);
  const none = MatryoshkaVectorQuantizer.quantize(
    vector,
    dimensions,
    new ProgressiveHint(0, 0, 0)
  );
  assert.equal(none.length, 1);
  assert.throws(
    () => MatryoshkaVectorQuantizer.quantize(null, dimensions, new ProgressiveHint(1)),
    InvalidArgumentError
  );
  assert.throws(
    () => MatryoshkaVectorQuantizer.quantize(vector, null, new ProgressiveHint(1)),
    InvalidArgumentError
  );
  assert.throws(
    () => MatryoshkaVectorQuantizer.quantize(vector, [], new ProgressiveHint(1)),
    InvalidArgumentError
  );
  assert.throws(
    () => MatryoshkaVectorQuantizer.quantize(vector, [64, 64], new ProgressiveHint(1)),
    InvalidArgumentError
  );
  assert.throws(
    () => MatryoshkaVectorQuantizer.quantize(vector, [300], new ProgressiveHint(1)),
    InvalidArgumentError
  );
  assert.throws(
    () => MatryoshkaVectorQuantizer.quantize(vector, dimensions, null),
    InvalidArgumentError
  );
});

test("OrthogonalBlockFloatCodec error bound, boundary lengths and validation", () => {
  const values = [];
  for (let index = 0; index < 100; index++) {
    values.push(Math.sin(index * 0.21) * 7.0 + Math.cos(index * 0.07) * 2.0);
  }
  const epsilon = 0.05;
  for (const blockSize of [1, 4, 8, 16, 32]) {
    const hint = new OrthogonalBlockFloatHint(blockSize, epsilon);
    assert.equal(hint.blockSize(), blockSize);
    assert.equal(hint.maxAbsoluteError(), epsilon);
    const result = OrthogonalBlockFloatCodec.compress(values, hint);
    assert.equal(result.valueCount(), values.length);
    assert.equal(result.blockSize(), blockSize);
    assert.equal(result.maxAbsoluteError(), epsilon);
    assert.equal(result.blockCount(), Math.ceil(values.length / blockSize));
    assert.equal(result.stepSize(), hint.stepSize());
    const restored = OrthogonalBlockFloatCodec.decompress(result);
    assert.equal(restored.length, values.length);
    let maxError = 0;
    for (let index = 0; index < values.length; index++) {
      maxError = Math.max(maxError, Math.abs(values[index] - restored[index]));
    }
    assert.ok(maxError <= epsilon + 1e-4, "Error bound exceeded for block " + blockSize + ": " + maxError);
  }
  assert.deepEqual(
    OrthogonalBlockFloatCodec.decompress(
      OrthogonalBlockFloatCodec.compress([], new OrthogonalBlockFloatHint(8, 0.1))
    ),
    []
  );
  const hint = new OrthogonalBlockFloatHint(4, 0.1);
  const result = OrthogonalBlockFloatCodec.compress([1.0, 2.0, 3.0], hint);
  const coefficients = result.coefficients();
  const first = result.coefficients()[0];
  coefficients[0] = 123456;
  assert.equal(result.coefficients()[0], first);
  assert.throws(() => new OrthogonalBlockFloatHint(0, 0.1), InvalidArgumentError);
  assert.throws(() => new OrthogonalBlockFloatHint(4, 0.0), InvalidArgumentError);
  assert.throws(() => new OrthogonalBlockFloatHint(4, NaN), InvalidArgumentError);
  assert.throws(() => new OrthogonalBlockFloatHint(4, Infinity), InvalidArgumentError);
  assert.throws(() => OrthogonalBlockFloatCodec.compress(null, hint), InvalidArgumentError);
  assert.throws(() => OrthogonalBlockFloatCodec.compress([], null), InvalidArgumentError);
  assert.throws(() => OrthogonalBlockFloatCodec.decompress(null), InvalidArgumentError);
  assert.throws(() => OrthogonalBlockFloatCodec.compress([NaN], hint), InvalidArgumentError);
});

test("TensorTrainPacking contract, pack/unpack, multi-core and validation", () => {
  const first = new TensorTrainPackingCore(1, 2, 2, [1, 2, 3, 4]);
  const second = new TensorTrainPackingCore(2, 2, 1, [5, 6, 7, 8]);
  assert.equal(TensorTrainPacking.Core, TensorTrainPackingCore);
  const cores = [first, second];
  assert.equal(first.leftRank(), 1);
  assert.equal(first.physicalSize(), 2);
  assert.equal(first.rightRank(), 2);
  assert.equal(first.value(0, 1, 1), 4.0);
  assert.deepEqual(TensorTrainPacking.contract(cores), [19, 22, 43, 50]);
  assert.equal(TensorTrainPacking.contractAt(cores, 0, 0), 19.0);
  assert.equal(TensorTrainPacking.contractAt(cores, 0, 1), 22.0);
  assert.equal(TensorTrainPacking.contractAt(cores, 1, 0), 43.0);
  assert.equal(TensorTrainPacking.contractAt(cores, 1, 1), 50.0);
  assert.equal(TensorTrainPacking.contractAt(cores, [1, 1]), 50.0);
  const encoded = encode((out) => TensorTrainPacking.pack(out, cores));
  const restored = decode(TensorTrainPacking.unpack, encoded);
  assert.equal(restored.length, 2);
  assert.deepEqual(TensorTrainPacking.contract(restored), [19, 22, 43, 50]);
  assert.deepEqual(TensorTrainPacking.contract([]), []);
  const firstValues = first.values();
  firstValues[0] = 99;
  assert.equal(first.values()[0], 1.0);

  const middle = new TensorTrainPackingCore(2, 2, 2, [1, 0, 2, 0, 0, 3, 0, 4]);
  const last = new TensorTrainPackingCore(2, 2, 1, [1, 2, 3, 4]);
  const three = [first, middle, last];
  const dense = TensorTrainPacking.contract(three);
  assert.deepEqual(dense, [19, 26, 26, 36, 39, 54, 54, 76]);
  for (let x = 0; x < 2; x++) {
    for (let y = 0; y < 2; y++) {
      for (let z = 0; z < 2; z++) {
        assert.equal(dense[x * 4 + y * 2 + z], TensorTrainPacking.contractAt(three, x, y, z));
      }
    }
  }

  const mismatch = new TensorTrainPackingCore(1, 2, 1, [1, 2]);
  assert.throws(() => new TensorTrainPackingCore(0, 2, 1, []), InvalidArgumentError);
  assert.throws(() => new TensorTrainPackingCore(1, 0, 1, []), InvalidArgumentError);
  assert.throws(() => new TensorTrainPackingCore(1, 1, 0, []), InvalidArgumentError);
  assert.throws(() => new TensorTrainPackingCore(1, 2, 1, null), InvalidArgumentError);
  assert.throws(() => new TensorTrainPackingCore(1, 2, 1, [1]), InvalidArgumentError);
  assert.throws(() => first.value(-1, 0, 0), IndexOutOfBoundsError);
  assert.throws(() => first.value(0, 2, 0), IndexOutOfBoundsError);
  assert.throws(() => first.value(0, 0, 2), IndexOutOfBoundsError);
  assert.throws(() => TensorTrainPacking.pack(null, [first]), InvalidArgumentError);
  assert.throws(() => TensorTrainPacking.pack(new ByteArrayBitOutputStream(), null), InvalidArgumentError);
  assert.throws(() => TensorTrainPacking.pack(new ByteArrayBitOutputStream(), [first, null]), InvalidArgumentError);
  assert.throws(() => TensorTrainPacking.unpack(null), InvalidArgumentError);
  assert.throws(() => TensorTrainPacking.contract(null), InvalidArgumentError);
  assert.throws(() => TensorTrainPacking.contract([first]), InvalidArgumentError);
  assert.throws(() => TensorTrainPacking.contract([first, mismatch]), InvalidArgumentError);
  assert.throws(() => TensorTrainPacking.contractAt(null, 0, 0), InvalidArgumentError);
  assert.throws(() => TensorTrainPacking.contractAt(cores, null), InvalidArgumentError);
  assert.throws(() => TensorTrainPacking.contractAt([], 0), InvalidArgumentError);
  assert.throws(() => TensorTrainPacking.contractAt(cores, 0), InvalidArgumentError);
  assert.throws(() => TensorTrainPacking.contractAt(cores, -1, 0), IndexOutOfBoundsError);
  assert.throws(() => TensorTrainPacking.contractAt(cores, 0, 2), IndexOutOfBoundsError);
});

test("TopKSparseDeltaCodec sparse update, residual and validation", () => {
  const gradient = [0.1, -7.0, 0.2, 3.0, -0.05];
  const result = TopKSparseDeltaCodec.encode(gradient, 2);
  assert.ok(result instanceof TopKSparseDeltaResult);
  assert.equal(TopKSparseDeltaCodec.Result, TopKSparseDeltaResult);
  assert.equal(result.length(), gradient.length);
  assert.equal(result.indices().length, 2);
  assert.equal(result.values().length, 2);
  const dense = TopKSparseDeltaCodec.decode(result);
  const residual = result.residual();
  assert.equal(dense[1], -7.0);
  assert.equal(dense[3], 3.0);
  for (let index = 0; index < gradient.length; index++) {
    closeTo(gradient[index], dense[index] + residual[index], 1e-6);
  }
  const zeros = TopKSparseDeltaCodec.encode([0, 0, 0], 2);
  assert.equal(TopKSparseDeltaCodec.decode(zeros)[0], 0.0);
  assert.equal(TopKSparseDeltaCodec.encode([0, 0, 0], 0).residual()[0], 0.0);
  const denseClone = result.indices();
  const original = denseClone[0];
  denseClone[0] = 99;
  assert.equal(result.indices()[0], original);
  assert.throws(() => TopKSparseDeltaCodec.encode(null, 1), InvalidArgumentError);
  assert.throws(() => TopKSparseDeltaCodec.encode(gradient, -1), InvalidArgumentError);
  assert.throws(() => TopKSparseDeltaCodec.encode(gradient, gradient.length + 1), InvalidArgumentError);
  assert.throws(() => TopKSparseDeltaCodec.decode(null), InvalidArgumentError);
});

test("Lossy index exports public classes", async () => {
  const lossyIndex = await import("../dist/esm/lossy/index.js");
  assert.equal(lossyIndex.ScalarQuantizer, ScalarQuantizer);
  assert.equal(lossyIndex.GroupWiseQuantizer, GroupWiseQuantizer);
  assert.equal(lossyIndex.TensorTrainPacking, TensorTrainPacking);
  assert.equal(lossyIndex.Format, Format);
  assert.equal(typeof lossyIndex.JohnsonLindenstraussSketch.sketch, "function");
});
