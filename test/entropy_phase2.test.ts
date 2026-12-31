// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";
import { AdaptiveFrequencyModel } from "../dist/esm/entropy/adaptive_frequency_model.js";
import { AnsFrequencyTable } from "../dist/esm/entropy/ans_frequency_table.js";
import { ArithmeticCodingEngine } from "../dist/esm/entropy/arithmetic_coding_engine.js";
import { LatentHyperprior } from "../dist/esm/entropy/latent_hyperprior.js";
import { LaplaceLatentEntropyModel } from "../dist/esm/entropy/laplace_latent_entropy_model.js";
import { LatentResidualCodec } from "../dist/esm/entropy/latent_residual_codec.js";
import {
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  InvalidArgumentError,
  InvalidStateError
} from "../dist/esm/index.js";

function toHex(bytes) {
  return Array.from(bytes).map((value) => value.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function padded(bytes, extra = 16) {
  const result = new Uint8Array(bytes.length + extra);
  result.set(bytes, 0);
  return result;
}

test("AdaptiveFrequencyModel matches Java golden state and rescaling", () => {
  const model = new AdaptiveFrequencyModel();
  assert.equal(AdaptiveFrequencyModel.SYMBOL_COUNT, 256);
  assert.equal(model.total(), 256);
  assert.equal(model.frequency(0), 1);
  assert.equal(model.frequency(255), 1);
  assert.equal(model.cumulative(0), 0);
  assert.equal(model.cumulative(10), 10);
  assert.equal(model.cumulative(255), 255);
  assert.deepEqual(
    [0, 1, 127, 255].map((value) => model.symbolForValue(value)),
    [0, 1, 127, 255]
  );

  const sequence = [0, 0, 1, 65, 255, 255, 0, 7, 7, 7, 42, 200, 200, 200, 200, 0];
  for (const symbol of sequence) model.update(symbol);
  assert.equal(model.total(), 272);
  assert.equal(model.frequency(0), 5);
  assert.equal(model.frequency(1), 2);
  assert.equal(model.frequency(7), 4);
  assert.equal(model.frequency(65), 2);
  assert.equal(model.frequency(200), 5);
  assert.equal(model.frequency(255), 3);
  assert.equal(model.cumulative(0), 0);
  assert.equal(model.cumulative(1), 5);
  assert.equal(model.cumulative(255), 269);
  assert.deepEqual(
    [0, 4, 5, 6, 269, 270, 271].map((value) => model.symbolForValue(value)),
    [0, 0, 1, 1, 255, 255, 255]
  );

  for (let index = 0; index < 32496; index++) model.update(7);
  assert.equal(model.total(), 16510);
  assert.equal(model.frequency(0), 3);
  assert.equal(model.frequency(7), 16250);
  assert.equal(model.frequency(255), 2);
  assert.equal(model.cumulative(255), 16508);
});

test("AdaptiveFrequencyModel validates symbols and values", () => {
  const model = new AdaptiveFrequencyModel();
  for (const bad of [-1, 256, 1.5, NaN, Infinity, "1"]) {
    assert.throws(() => model.frequency(bad), InvalidArgumentError);
    assert.throws(() => model.cumulative(bad), InvalidArgumentError);
    assert.throws(() => model.update(bad), InvalidArgumentError);
  }
  for (const bad of [-1, 256, 1.5, NaN, Infinity, "1"]) {
    assert.throws(() => model.symbolForValue(bad), InvalidArgumentError);
  }
});

test("AnsFrequencyTable normalizes like Java and computes cumulative tables", () => {
  assert.equal(AnsFrequencyTable.SYMBOL_COUNT, 256);
  assert.equal(AnsFrequencyTable.SCALE_BITS, 12);
  assert.equal(AnsFrequencyTable.TOTAL_FREQUENCY, 4096);

  function counts(values) {
    const result = new Array(256).fill(0);
    for (const [symbol, count] of Object.entries(values)) result[Number(symbol)] = count;
    return result;
  }
  function nonZero(array) {
    return array
      .map((value, symbol) => (value === 0 ? null : symbol + ":" + value))
      .filter((entry) => entry !== null)
      .join(",");
  }

  const case1 = AnsFrequencyTable.normalize(counts({ 0: 5, 1: 3, 2: 2 }), 10);
  assert.equal(nonZero(case1), "0:2049,1:1228,2:819");
  assert.equal(case1.length, 256);
  assert.equal(case1.reduce((sum, value) => sum + value, 0), 4096);
  const cumulative = AnsFrequencyTable.cumulative(case1);
  assert.equal(cumulative.length, 256);
  assert.deepEqual(
    [cumulative[0], cumulative[1], cumulative[2], cumulative[3], cumulative[255]],
    [0, 2049, 3277, 4096, 4096]
  );

  assert.equal(nonZero(AnsFrequencyTable.normalize(counts({ 3: 5, 10: 5, 20: 5 }), 15)), "3:1366,10:1365,20:1365");
  assert.equal(nonZero(AnsFrequencyTable.normalize(counts({ 200: 42 }), 42)), "200:4096");
  assert.equal(nonZero(AnsFrequencyTable.normalize(counts({ 0: 1, 1: 1, 2: 1000000 }), 1000002)), "0:1,1:1,2:4094");
});

test("AnsFrequencyTable rejects malformed inputs", () => {
  const valid = new Array(256).fill(0);
  valid[0] = 1;
  assert.throws(() => AnsFrequencyTable.normalize(null, 1), InvalidArgumentError);
  assert.throws(() => AnsFrequencyTable.normalize(undefined, 1), InvalidArgumentError);
  assert.throws(() => AnsFrequencyTable.normalize([1, 2, 3], 3), InvalidArgumentError);
  for (const total of [0, -1, 1.5, NaN, Infinity]) {
    assert.throws(() => AnsFrequencyTable.normalize(valid, total), InvalidArgumentError);
  }
  const negative = valid.slice();
  negative[0] = -1;
  assert.throws(() => AnsFrequencyTable.normalize(negative, 1), InvalidArgumentError);
  const fractional = valid.slice();
  fractional[0] = 1.5;
  assert.throws(() => AnsFrequencyTable.normalize(fractional, 1), InvalidArgumentError);
  assert.throws(() => AnsFrequencyTable.normalize(new Array(256).fill(0), 1), InvalidArgumentError);

  assert.throws(() => AnsFrequencyTable.cumulative(null), InvalidArgumentError);
  assert.throws(() => AnsFrequencyTable.cumulative([1, 2]), InvalidArgumentError);
  const badFreq = valid.slice();
  badFreq[5] = -2;
  assert.throws(() => AnsFrequencyTable.cumulative(badFreq), InvalidArgumentError);
  badFreq[5] = 1.5;
  assert.throws(() => AnsFrequencyTable.cumulative(badFreq), InvalidArgumentError);
});

test("ArithmeticCodingEngine golden stream, decode and large-total round trip", () => {
  assert.equal(ArithmeticCodingEngine.MASK, 4294967295);
  assert.equal(ArithmeticCodingEngine.HALF, 2147483648);
  assert.equal(ArithmeticCodingEngine.QUARTER, 1073741824);
  assert.equal(ArithmeticCodingEngine.THREE_QUARTERS, 3221225472);

  const symbols = [2, 0, 1, 2, 2, 1, 0, 1, 2, 0, 1, 1, 2];
  const intervals = [[0, 1], [1, 3], [3, 4]];
  const output = new ByteArrayBitOutputStream();
  const encoder = new ArithmeticCodingEngine.Encoder(output);
  for (const symbol of symbols) encoder.encode(intervals[symbol][0], intervals[symbol][1], 4);
  encoder.finish();
  const encoded = output.toBytes();
  assert.equal(toHex(encoded), "cbaa4a");

  const decoder = new ArithmeticCodingEngine.Decoder(new ByteArrayBitInputStream(padded(encoded)));
  for (const expected of symbols) {
    const value = decoder.value(4);
    let symbol = -1;
    for (let candidate = 0; candidate < intervals.length; candidate++) {
      if (value >= intervals[candidate][0] && value < intervals[candidate][1]) {
        symbol = candidate;
        break;
      }
    }
    assert.equal(symbol, expected);
    decoder.update(intervals[symbol][0], intervals[symbol][1], 4);
  }

  const bigTotal = 1000003;
  const bigSymbols = [1, 0, 1, 1, 0, 1, 0];
  const bigOutput = new ByteArrayBitOutputStream();
  const bigEncoder = new ArithmeticCodingEngine.Encoder(bigOutput);
  for (const symbol of bigSymbols) {
    if (symbol === 0) bigEncoder.encode(0, 400000, bigTotal);
    else bigEncoder.encode(400000, bigTotal, bigTotal);
  }
  bigEncoder.finish();
  const bigBytes = bigOutput.toBytes();
  const bigDecoder = new ArithmeticCodingEngine.Decoder(new ByteArrayBitInputStream(padded(bigBytes)));
  for (const expected of bigSymbols) {
    const value = bigDecoder.value(bigTotal);
    if (value < 400000) {
      assert.equal(expected, 0);
      bigDecoder.update(0, 400000, bigTotal);
    } else {
      assert.equal(expected, 1);
      bigDecoder.update(400000, bigTotal, bigTotal);
    }
  }
});

test("ArithmeticCodingEngine rejects bad intervals and truncated streams", () => {
  const output = new ByteArrayBitOutputStream();
  const encoder = new ArithmeticCodingEngine.Encoder(output);
  assert.throws(() => encoder.encode(1, 1, 4), InvalidArgumentError);
  assert.throws(() => encoder.encode(0, 5, 4), InvalidArgumentError);
  assert.throws(() => encoder.encode(-1, 2, 4), InvalidArgumentError);
  assert.throws(() => encoder.encode(0, 2, 0), InvalidArgumentError);
  assert.throws(() => encoder.encode(0.5, 2, 4), InvalidArgumentError);
  assert.throws(() => encoder.encode(0, 2.5, 4), InvalidArgumentError);
  assert.throws(() => encoder.encode(0, 2, Infinity), InvalidArgumentError);
  assert.throws(() => new ArithmeticCodingEngine.Encoder(null), InvalidArgumentError);
  assert.throws(() => new ArithmeticCodingEngine.Decoder(null), InvalidArgumentError);
  assert.throws(() => new ArithmeticCodingEngine.Decoder(new ByteArrayBitInputStream(new Uint8Array(0))), InvalidStateError);
  assert.throws(() => new ArithmeticCodingEngine.Decoder(new ByteArrayBitInputStream(new Uint8Array(3))), InvalidStateError);

  const decoder = new ArithmeticCodingEngine.Decoder(new ByteArrayBitInputStream(new Uint8Array(16)));
  assert.throws(() => decoder.value(0), InvalidArgumentError);
  assert.throws(() => decoder.update(0, 0, 1), InvalidArgumentError);
  assert.throws(() => decoder.update(0, 2, 1), InvalidArgumentError);
});

test("LatentHyperprior matches Java double wire vectors and validates scale", () => {
  const scales = [1.0, 0.5, 12.75, 3.25, 1000.0];
  const golden = [
    "3ff0000000000000",
    "3fe0000000000000",
    "4029800000000000",
    "400a000000000000",
    "408f400000000000"
  ];
  for (let index = 0; index < scales.length; index++) {
    const hyperprior = new LatentHyperprior(scales[index]);
    assert.equal(hyperprior.scale(), scales[index]);
    const output = new ByteArrayBitOutputStream();
    hyperprior.writeTo(output);
    const bytes = output.toBytes();
    assert.equal(toHex(bytes), golden[index]);
    const read = new LatentHyperprior(1).readFrom(new ByteArrayBitInputStream(bytes));
    assert.equal(read.scale(), scales[index]);
  }
  for (const bad of [0, -1, NaN, Infinity, -Infinity, "1", null]) {
    assert.throws(() => new LatentHyperprior(bad), InvalidArgumentError);
  }
  assert.throws(() => new LatentHyperprior(1).readFrom(new ByteArrayBitInputStream(new Uint8Array(0))), InvalidStateError);
  assert.throws(() => new LatentHyperprior(1).readFrom(new ByteArrayBitInputStream(new Uint8Array(8))), InvalidArgumentError);
  assert.throws(() => new LatentHyperprior(1).readFrom(new ByteArrayBitInputStream(fromHex("bff0000000000000"))), InvalidArgumentError);
});

test("LaplaceLatentEntropyModel probabilities, hyperprior constructor and validation", () => {
  const model = new LaplaceLatentEntropyModel(8, 2.5);
  assert.equal(model.alphabetSize(), 8);
  const expected = [
    1.0,
    0.6703200460356393,
    0.44932896411722156,
    0.30119421191220214,
    0.20189651799465538,
    0.1353352832366127,
    0.09071795328941251,
    0.06081006262521797
  ];
  for (let symbol = 0; symbol < expected.length; symbol++) {
    assert.ok(Math.abs(model.probability(symbol) - expected[symbol]) < 1e-15);
  }
  assert.equal(model.probability(-1), 0);
  assert.equal(model.probability(8), 0);
  assert.equal(model.probability(100), 0);

  const fromHyperprior = new LaplaceLatentEntropyModel(8, new LatentHyperprior(2.5));
  assert.equal(fromHyperprior.probability(3), model.probability(3));
  const duck = { scale: () => 2.5 };
  assert.equal(new LaplaceLatentEntropyModel(8, duck).probability(3), model.probability(3));
  const tiny = new LaplaceLatentEntropyModel(4, 1e-9);
  assert.equal(tiny.probability(3), 0);
  assert.throws(() => new LaplaceLatentEntropyModel(0, 1), InvalidArgumentError);
  assert.throws(() => new LaplaceLatentEntropyModel(-1, 1), InvalidArgumentError);
  assert.throws(() => new LaplaceLatentEntropyModel(2.5, 1), InvalidArgumentError);
  assert.throws(() => new LaplaceLatentEntropyModel(4, 0), InvalidArgumentError);
  assert.throws(() => new LaplaceLatentEntropyModel(4, -1), InvalidArgumentError);
  assert.throws(() => new LaplaceLatentEntropyModel(4, NaN), InvalidArgumentError);
  assert.throws(() => new LaplaceLatentEntropyModel(4, Infinity), InvalidArgumentError);
  assert.throws(() => new LaplaceLatentEntropyModel(4, null), InvalidArgumentError);
  assert.throws(() => new LaplaceLatentEntropyModel(4, undefined), InvalidArgumentError);
});

test("LatentResidualCodec matches Java golden wire vectors and round trips", () => {
  const latents = [1.25, -0.5, 3.0, 2.25, 4.75, 0.0];
  const predictions = [1.0, 0.0, 2.5, 2.0, 4.0, 0.25];
  const stepSize = 0.25;
  assert.deepEqual(LatentResidualCodec.quantizeResiduals(latents, predictions, stepSize), [1, -2, 2, 1, 3, -1]);
  assert.deepEqual(LatentResidualCodec.quantizeResiduals([0.125, -0.125, -0.375], [0, 0, 0], 0.25), [1, 0, -1]);
  assert.deepEqual(
    LatentResidualCodec.reconstruct([1, -2, 2, 1, 3, -1], predictions, stepSize),
    latents
  );

  const hyperprior = new LatentHyperprior(2.5);
  const hyperOutput = new ByteArrayBitOutputStream();
  LatentResidualCodec.writeTo(hyperOutput, latents, predictions, stepSize, hyperprior);
  const hyperBytes = hyperOutput.toBytes();
  assert.equal(toHex(hyperBytes), "3fd00000000000004004000000000000000000069c589800000000");
  const hyperRecon = LatentResidualCodec.readFrom(new ByteArrayBitInputStream(hyperBytes), predictions);
  assert.deepEqual(hyperRecon, latents);

  const model16 = new LaplaceLatentEntropyModel(16, 3.0);
  const modelOutput = new ByteArrayBitOutputStream();
  LatentResidualCodec.writeTo(modelOutput, latents, predictions, stepSize, model16);
  const modelBytes = modelOutput.toBytes();
  assert.equal(toHex(modelBytes), "3fd00000000000000000000698060000000000");
  const modelRecon = LatentResidualCodec.readFrom(new ByteArrayBitInputStream(modelBytes), predictions, model16);
  assert.deepEqual(modelRecon, latents);

  const residuals = [-3, 0, 1, -1, 5, -7, 2, -2, 7, 0];
  const residualOutput = new ByteArrayBitOutputStream();
  LatentResidualCodec.writeResiduals(residualOutput, residuals, model16);
  const residualBytes = residualOutput.toBytes();
  assert.equal(toHex(residualBytes), "0000000ad2d93d8ee78000000000");
  assert.deepEqual(
    LatentResidualCodec.readResiduals(new ByteArrayBitInputStream(residualBytes), model16),
    residuals
  );

  const customModel = {
    alphabetSize: () => 3,
    probability: (symbol) => (symbol === 0 ? 0.5 : 0.25)
  };
  const customOutput = new ByteArrayBitOutputStream();
  LatentResidualCodec.writeResiduals(customOutput, [0, -1, 1, 0, -1], customModel);
  const customBytes = customOutput.toBytes();
  assert.equal(toHex(customBytes), "000000055a4000000000");
  assert.deepEqual(
    LatentResidualCodec.readResiduals(new ByteArrayBitInputStream(customBytes), customModel),
    [0, -1, 1, 0, -1]
  );

  const emptyOutput = new ByteArrayBitOutputStream();
  LatentResidualCodec.writeResiduals(emptyOutput, [], customModel);
  const emptyBytes = emptyOutput.toBytes();
  assert.equal(toHex(emptyBytes), "000000004000000000");
  assert.deepEqual(LatentResidualCodec.readResiduals(new ByteArrayBitInputStream(emptyBytes), customModel), []);

  const zeroModel = {
    alphabetSize: () => 1,
    probability: () => 0
  };
  const singleOutput = new ByteArrayBitOutputStream();
  LatentResidualCodec.writeResiduals(singleOutput, [0, 0, 0], zeroModel);
  const singleBytes = singleOutput.toBytes();
  assert.deepEqual(
    LatentResidualCodec.readResiduals(new ByteArrayBitInputStream(singleBytes), zeroModel),
    [0, 0, 0]
  );
});

test("LatentResidualCodec validates arguments and rejects malformed streams", () => {
  const predictions = [1.0, 2.0];
  const latents = [1.25, 2.5];
  const output = new ByteArrayBitOutputStream();
  const model = new LaplaceLatentEntropyModel(8, 2.0);
  const hyperprior = new LatentHyperprior(2.0);

  assert.throws(() => LatentResidualCodec.quantizeResiduals(null, predictions, 1), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.quantizeResiduals(latents, null, 1), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.quantizeResiduals(latents, [1], 1), InvalidArgumentError);
  for (const badStep of [0, -1, Infinity, NaN]) {
    assert.throws(() => LatentResidualCodec.quantizeResiduals(latents, predictions, badStep), InvalidArgumentError);
    assert.throws(() => LatentResidualCodec.reconstruct([1, 2], predictions, badStep), InvalidArgumentError);
  }
  assert.throws(() => LatentResidualCodec.quantizeResiduals([NaN], [0], 1), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.quantizeResiduals([Infinity], [0], 1), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.quantizeResiduals([1e12], [0], 1e-4), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.reconstruct(null, predictions, 1), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.reconstruct([1], predictions, 1), InvalidArgumentError);

  assert.throws(() => LatentResidualCodec.writeTo(output, latents, predictions, 1, null), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.writeTo(output, latents, predictions, 1, undefined), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.writeTo(output, latents, predictions, 1, {}), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.writeTo(output, latents, predictions, 0, hyperprior), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.writeTo(output, latents, [1.0], 1, model), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.writeResiduals(output, null, model), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.writeResiduals(output, [0], null), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.writeResiduals(output, [0], {}), InvalidArgumentError);

  assert.throws(() => LatentResidualCodec.readFrom(new ByteArrayBitInputStream(new Uint8Array(0)), predictions), InvalidStateError);
  assert.throws(() => LatentResidualCodec.readFrom(new ByteArrayBitInputStream(new Uint8Array(0)), null), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.readFrom(new ByteArrayBitInputStream(new Uint8Array(0)), predictions, null), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.readFrom(new ByteArrayBitInputStream(new Uint8Array(0)), null, model), InvalidArgumentError);

  const encoded = new ByteArrayBitOutputStream();
  LatentResidualCodec.writeTo(encoded, latents, predictions, 1, hyperprior);
  const bytes = encoded.toBytes();
  assert.throws(
    () => LatentResidualCodec.readFrom(new ByteArrayBitInputStream(bytes), [1.0]),
    InvalidArgumentError
  );
  assert.throws(
    () => LatentResidualCodec.readFrom(new ByteArrayBitInputStream(bytes), [1.0, 2.0, 3.0]),
    InvalidArgumentError
  );

  assert.throws(() => LatentResidualCodec.readResiduals(new ByteArrayBitInputStream(new Uint8Array(0)), model), InvalidStateError);
  assert.throws(() => LatentResidualCodec.readResiduals(new ByteArrayBitInputStream(fromHex("00000001")), model), InvalidStateError);
  assert.throws(() => LatentResidualCodec.readResiduals(new ByteArrayBitInputStream(new Uint8Array(4)), null), InvalidArgumentError);
  assert.throws(
    () => LatentResidualCodec.readResiduals(new ByteArrayBitInputStream(fromHex("ffffffff")), model),
    InvalidArgumentError
  );
  assert.throws(
    () => LatentResidualCodec.readResiduals(new ByteArrayBitInputStream(fromHex("00000001")), {}),
    InvalidArgumentError
  );
  assert.deepEqual(
    LatentResidualCodec.readResiduals(new ByteArrayBitInputStream(fromHex("00000000")), model),
    []
  );

  const invalidModels = [
    { alphabetSize: () => 0, probability: () => 1 },
    { alphabetSize: () => 70000, probability: () => 1 },
    { alphabetSize: () => 1.5, probability: () => 1 },
    { alphabetSize: () => 2, probability: () => -0.1 },
    { alphabetSize: () => 2, probability: () => NaN },
    { alphabetSize: () => 2, probability: () => Infinity },
    { alphabetSize: () => 2, probability: () => "1" },
    { alphabetSize: () => 2, probability: () => 1e20 }
  ];
  for (const invalid of invalidModels) {
    assert.throws(() => LatentResidualCodec.writeResiduals(output, [0], invalid), InvalidArgumentError);
  }

  const alphabet3 = { alphabetSize: () => 3, probability: () => 0.25 };
  assert.throws(() => LatentResidualCodec.writeResiduals(output, [2], alphabet3), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.writeResiduals(output, [1.5], alphabet3), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.writeResiduals(output, [2147483648], alphabet3), InvalidArgumentError);
  assert.throws(() => LatentResidualCodec.writeResiduals(output, [NaN], alphabet3), InvalidArgumentError);
});
