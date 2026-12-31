// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";

import { ArithmeticCodec } from "../dist/esm/codec/arithmetic_codec.js";
import { RangeCodec } from "../dist/esm/codec/range_codec.js";
import { AnsCodec } from "../dist/esm/codec/ans_codec.js";
import { InterleavedAnsCodec } from "../dist/esm/codec/interleaved_ans_codec.js";
import { TansCodec } from "../dist/esm/codec/tans_codec.js";
import { AcbCodec } from "../dist/esm/codec/acb_codec.js";
import { CabacCodec } from "../dist/esm/codec/cabac_codec.js";
import { DmcCodec } from "../dist/esm/codec/dmc_codec.js";
import { CtwCodec } from "../dist/esm/codec/ctw_codec.js";
import { PpmCodec } from "../dist/esm/codec/ppm_codec.js";
import { NgramCodec } from "../dist/esm/codec/ngram_codec.js";
import { ByteArrayBitInputStream } from "../dist/esm/io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../dist/esm/io/impl/byte_array_bit_output_stream.js";
import { DCPError, InvalidArgumentError } from "../dist/esm/errors.js";

function hex(bytes: Uint8Array | number[]) {
  return Array.from(bytes).map((value: number) => value.toString(16).padStart(2, "0")).join("");
}

function bytesOf(value) {
  if (typeof value === "string") return new Uint8Array(Buffer.from(value, "utf8"));
  return Uint8Array.from(value);
}

function fromHex(value) {
  const result = new Uint8Array(value.length / 2);
  for (let index = 0; index < result.length; index++) {
    result[index] = parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return result;
}

function array(bytes) {
  return Array.from(bytes);
}

function fill(length, value) {
  const result = new Uint8Array(length);
  result.fill(value & 0xff);
  return result;
}

function roundTrip(codec, input) {
  const encoded = codec.encode(input);
  assert.deepEqual(array(codec.decode(encoded, input.length)), array(input));
  return encoded;
}

const EMPTY = new Uint8Array(0);
const SINGLE = new Uint8Array([42]);
const BANANA = bytesOf("banana");
const ABRACADABRA = bytesOf("abracadabra abracadabra abracadabra");
const TEXT = bytesOf("Contextual coding: CABAC, BWT, ACB, DMC, CTW and PPM!");
const ALL_BYTES = new Uint8Array(256);
for (let index = 0; index < 256; index++) ALL_BYTES[index] = index;
const PATTERN = new Uint8Array(512);
for (let index = 0; index < PATTERN.length; index++) PATTERN[index] = (index * 17 + 3) & 0xff;
const SKEWED = fill(800, 0x61);
for (let index = 0; index < 30; index++) SKEWED[index * 23] = 0x62 + (index % 4);

const MODERATE = [
  ["empty", EMPTY],
  ["single", SINGLE],
  ["text", TEXT],
  ["abracadabra", ABRACADABRA],
  ["allBytes", ALL_BYTES],
  ["pattern", PATTERN],
  ["skewed", SKEWED]
];

function assertModerateRoundTrips(codec) {
  for (const [name, input] of MODERATE) {
    const encoded = roundTrip(codec, input);
    assert.deepEqual(array(codec.decode(encoded, input.length)), array(input), String(name));
  }
}

test("ArithmeticCodec matches Java wire vectors and adaptive round trips", () => {
  const codec = new ArithmeticCodec();
  assert.equal(hex(codec.encode("banana")), "62610e7346a800000000");
  assert.equal(
    hex(codec.encode(ABRACADABRA)),
    "616310694a8bb4dea5b4a91938962fee23abaf41d0877752f827a42000000000"
  );
  assert.equal(hex(codec.encode(SINGLE)), "2a4000000000");
  assert.deepEqual(array(codec.encode(EMPTY)), []);
  assert.deepEqual(array(codec.decode(EMPTY, 0)), []);

  assertModerateRoundTrips(codec);
  assert.deepEqual(array(codec.decode(codec.encode([1, 2, 3]), 3)), [1, 2, 3]);

  const input = fill(40000, 0x41);
  for (let index = 0; index < 200; index++) {
    input[index * 199] = 0x42 + (index % 3);
  }
  const encoded = codec.encode(input);
  assert.ok(encoded.length < input.length / 10);
  assert.deepEqual(array(codec.decode(encoded, input.length)), array(input));

  assert.throws(() => codec.decode(encoded.slice(0, 2), input.length), DCPError);
  assert.throws(() => codec.decode(EMPTY, 1), DCPError);
});

test("RangeCodec matches Java wire vectors, compresses and rejects truncation", () => {
  const codec = new RangeCodec();
  assert.equal(hex(codec.encode("banana")), "62610dafcd25e7f50000000000");
  assert.equal(
    hex(codec.encode(ABRACADABRA)),
    "61630fa4cb47e99d3cd850166dc28b2959b7635497e6d470e7de2f539e310000000000"
  );
  assert.equal(hex(codec.encode(SINGLE)), "29ffffd600000000");
  assert.deepEqual(array(codec.encode(EMPTY)), []);
  assert.deepEqual(array(codec.decode(EMPTY, 0)), []);

  assertModerateRoundTrips(codec);
  assert.deepEqual(array(codec.decode(codec.encode([9, 8, 7]), 3)), [9, 8, 7]);

  const input = fill(40000, 0x41);
  for (let index = 0; index < 200; index++) {
    input[index * 199] = 0x42 + (index % 4);
  }
  const encoded = codec.encode(input);
  assert.ok(encoded.length < input.length / 10);
  assert.deepEqual(array(codec.decode(encoded, input.length)), array(input));

  assert.throws(() => codec.decode(encoded.slice(0, 2), input.length), DCPError);
  assert.throws(() => codec.decode(EMPTY, 1), DCPError);
});

test("AnsCodec matches Java wire vectors, single-symbol compression and validation", () => {
  const codec = new AnsCodec();
  assert.equal(codec.isBufferingCodec(), true);
  assert.equal(hex(codec.encode("banana")), "00036108016202aa6e055500d80876e6");
  assert.equal(
    hex(codec.encode(ABRACADABRA)),
    "00062000ea6106dc6202be63015f64015f7202be29fb9215494865da50c78ad08c"
  );
  assert.equal(hex(codec.encode(SINGLE)), "00012a100000800000");
  assert.deepEqual(array(codec.encode(EMPTY)), []);
  assert.deepEqual(array(codec.decode(EMPTY, 0)), []);

  assertModerateRoundTrips(codec);
  assert.deepEqual(array(codec.decode(codec.encode([5, 5, 5, 6]), 4)), [5, 5, 5, 6]);

  const singleSymbol = fill(5000, 0);
  const singleEncoded = codec.encode(singleSymbol);
  assert.ok(singleEncoded.length < 20);
  assert.deepEqual(array(codec.decode(singleEncoded, singleSymbol.length)), array(singleSymbol));

  const skewed = fill(6000, 0x41);
  for (let index = 0; index < 100; index++) skewed[index * 59] = 0x42 + (index % 4);
  const skewedEncoded = codec.encode(skewed);
  assert.ok(skewedEncoded.length < skewed.length / 10);
  assert.deepEqual(array(codec.decode(skewedEncoded, skewed.length)), array(skewed));

  assert.throws(() => codec.decode(new Uint8Array([0, 0]), 1), InvalidArgumentError);
  assert.throws(
    () => codec.decode(new Uint8Array([0, 1, 0x61, 0x00, 0x00, 0, 0, 0, 0]), 1),
    InvalidArgumentError
  );
  assert.throws(
    () => codec.decode(new Uint8Array([0, 1, 0x61, 0x10, 0x00, 0, 0, 0, 0]), 1),
    InvalidArgumentError
  );
  assert.throws(
    () => codec.decode(new Uint8Array([0, 1, 0x61, 0x08, 0x00, 0, 0, 0, 0]), 1),
    InvalidArgumentError
  );
  assert.throws(() => codec.decode(singleEncoded.slice(0, 1), singleSymbol.length), DCPError);
});

test("InterleavedAnsCodec matches Java wire vectors and validates lanes", () => {
  const codec = new InterleavedAnsCodec();
  assert.equal(codec.isBufferingCodec(), true);
  assert.equal(codec.lanes(), 2);
  assert.equal(hex(codec.encode("banana")), "00036108016202aa6e05551b0ac87803fe8022");
  assert.equal(
    hex(codec.encode(ABRACADABRA)),
    "00062000ea6106dc6202be63015f64015f7202be074ca57a02e068d5ccfd0583dc749396af"
  );
  assert.equal(hex(codec.encode(SINGLE)), "00012a10000080000000800000");
  assert.deepEqual(array(codec.encode(EMPTY)), []);
  assert.deepEqual(array(codec.decode(EMPTY, 0)), []);

  assertModerateRoundTrips(codec);
  for (const lanes of [1, 3, 8]) {
    const other = new InterleavedAnsCodec(lanes);
    assert.equal(other.lanes(), lanes);
    roundTrip(other, TEXT);
    roundTrip(other, ALL_BYTES);
  }
  for (const badLanes of [0, 9, -1, 1.5]) {
    assert.throws(() => new InterleavedAnsCodec(badLanes), InvalidArgumentError);
  }

  const singleSymbol = fill(5000, 0);
  const singleEncoded = codec.encode(singleSymbol);
  assert.ok(singleEncoded.length < 20);
  assert.deepEqual(array(codec.decode(singleEncoded, singleSymbol.length)), array(singleSymbol));

  assert.throws(() => codec.decode(new Uint8Array([0, 0]), 1), InvalidArgumentError);
  assert.throws(
    () => codec.decode(new Uint8Array([0, 1, 0x61, 0x08, 0x00, 0, 0, 0, 0]), 1),
    InvalidArgumentError
  );
  assert.throws(() => codec.decode(singleEncoded.slice(0, 1), singleSymbol.length), DCPError);
});

test("TansCodec matches Java wire vectors for both spread modes", () => {
  const fast = new TansCodec();
  assert.equal(fast.isBufferingCodec(), true);
  assert.equal(fast.spreadMode(), TansCodec.SpreadMode.FAST);
  assert.equal(hex(fast.encode("banana")), "00036108016202aa6e0555b01e30");
  assert.equal(
    hex(fast.encode(ABRACADABRA)),
    "00062000ea6106dc6202be63015f64015f7202be4fe93102599acc1c95c2ef80"
  );
  assert.equal(hex(fast.encode(SINGLE)), "00012a10000000");
  assert.deepEqual(array(fast.encode(EMPTY)), []);
  assert.deepEqual(array(fast.decode(EMPTY, 0)), []);

  const contiguous = new TansCodec(TansCodec.SpreadMode.CONTIGUOUS);
  assert.equal(contiguous.spreadMode(), "CONTIGUOUS");
  assert.equal(hex(contiguous.encode("banana")), "00036108016202aa6e0555802e78");
  assert.equal(
    hex(contiguous.encode(ABRACADABRA)),
    "00062000ea6106dc6202be63015f64015f7202be669a221b89a221b89a2213c0"
  );
  assert.equal(hex(contiguous.encode(SINGLE)), "00012a10000000");

  assertModerateRoundTrips(fast);
  assertModerateRoundTrips(contiguous);

  const skewed = new Uint8Array(4096);
  for (let index = 0; index < skewed.length; index++) {
    skewed[index] = index % 7 === 0 ? 3 : index % 97 === 0 ? 11 : 0;
  }
  const uniform = new Uint8Array(4096);
  for (let index = 0; index < uniform.length; index++) uniform[index] = index & 0xff;
  for (const mode of [TansCodec.SpreadMode.FAST, TansCodec.SpreadMode.CONTIGUOUS]) {
    const codec = new TansCodec(mode);
    roundTrip(codec, skewed);
    roundTrip(codec, uniform);
  }

  const repeated = fill(2000, 0x6d);
  const repeatedEncoded = fast.encode(repeated);
  assert.ok(repeatedEncoded.length < repeated.length / 2);
  assert.deepEqual(array(fast.decode(repeatedEncoded, repeated.length)), array(repeated));

  assert.throws(() => new TansCodec(null), InvalidArgumentError);
  assert.throws(() => new TansCodec("BAD"), InvalidArgumentError);
  assert.throws(
    () => fast.decode(new Uint8Array([0x7f, 0xff]), 1),
    InvalidArgumentError
  );
  assert.throws(
    () => fast.decode(new Uint8Array([0, 1, 0x61, 0x00, 0x00]), 1),
    InvalidArgumentError
  );
  assert.throws(
    () => fast.decode(new Uint8Array([0, 1, 0x61, 0x08, 0x00]), 1),
    InvalidArgumentError
  );
  assert.throws(
    () => fast.decode(new Uint8Array([0, 2, 0x61, 0x08, 0x00, 0x61, 0x08, 0x00]), 1),
    InvalidArgumentError
  );
  assert.throws(() => fast.decode(fast.encode(repeated).slice(0, 1), repeated.length), DCPError);
});

test("AcbCodec matches Java wire vectors, compresses and rejects malformed hits", () => {
  const codec = new AcbCodec();
  assert.equal(hex(codec.encode("banana")), "31184dc6137184");
  assert.equal(
    hex(codec.encode(ABRACADABRA)),
    "30988e46131984c861311c8c22030988e461d555aab55500"
  );
  assert.equal(hex(codec.encode(SINGLE)), "1500");
  assert.deepEqual(array(codec.encode(EMPTY)), []);
  assert.deepEqual(array(codec.decode(EMPTY, 0)), []);

  assertModerateRoundTrips(codec);
  assert.deepEqual(array(codec.decode(codec.encode([1, 2, 1, 1, 2]), 5)), [1, 2, 1, 1, 2]);

  const repeated = fill(5000, 0x78);
  const repeatedEncoded = codec.encode(repeated);
  assert.ok(repeatedEncoded.length < repeated.length / 2);
  assert.deepEqual(array(codec.decode(repeatedEncoded, repeated.length)), array(repeated));

  assert.throws(() => codec.decode(new Uint8Array([0x80]), 1), InvalidArgumentError);
  assert.throws(() => codec.decode(new Uint8Array([0x00]), 1), DCPError);
  assert.throws(() => codec.decode(repeatedEncoded.slice(0, 1), repeated.length), DCPError);
});

test("CabacCodec matches Java wire vectors, compresses and rejects truncation", () => {
  const codec = new CabacCodec();
  assert.equal(hex(codec.encode("banana")), "6264eb2800000000");
  assert.equal(
    hex(codec.encode(ABRACADABRA)),
    "61704d885e55ac7606db37113a9812ac32a50000000000"
  );
  assert.equal(hex(codec.encode(SINGLE)), "2a4000000000");
  assert.deepEqual(array(codec.encode(EMPTY)), []);
  assert.deepEqual(array(codec.decode(EMPTY, 0)), []);

  assertModerateRoundTrips(codec);
  assert.deepEqual(array(codec.decode(codec.encode([0, 255, 128, 1]), 4)), [0, 255, 128, 1]);

  const skewed = fill(10000, 0x41);
  for (let index = 0; index < 50; index++) skewed[index * 197] = 0x42 + (index % 3);
  const encoded = codec.encode(skewed);
  assert.ok(encoded.length < skewed.length / 4);
  assert.deepEqual(array(codec.decode(encoded, skewed.length)), array(skewed));

  assert.throws(() => codec.decode(encoded.slice(0, 2), skewed.length), DCPError);
  assert.throws(() => codec.decode(EMPTY, 1), DCPError);
});

test("DmcCodec matches Java wire vectors, compresses and rejects truncation", () => {
  const codec = new DmcCodec();
  assert.equal(hex(codec.encode("banana")), "6c741dd2afd94000000000");
  assert.equal(
    hex(codec.encode(ABRACADABRA)),
    "6bf2925b2df37b2811f687f96ec476a72b40c0506a709305ade4dd9a8b8838955a5b5000000000"
  );
  assert.equal(hex(codec.encode(SINGLE)), "4a4000000000");
  assert.deepEqual(array(codec.encode(EMPTY)), []);
  assert.deepEqual(array(codec.decode(EMPTY, 0)), []);

  assertModerateRoundTrips(codec);
  assert.deepEqual(array(codec.decode(codec.encode([1, 2, 3, 2, 1]), 5)), [1, 2, 3, 2, 1]);

  const repeated = fill(5000, 0x7a);
  const encoded = codec.encode(repeated);
  assert.ok(encoded.length < repeated.length / 4);
  assert.deepEqual(array(codec.decode(encoded, repeated.length)), array(repeated));

  assert.throws(() => codec.decode(encoded.slice(0, 2), repeated.length), DCPError);
  assert.throws(() => codec.decode(EMPTY, 1), DCPError);
});

test("CtwCodec matches Java wire vectors, carries depth and validates arguments", () => {
  const depth8 = new CtwCodec();
  assert.equal(depth8.depth(), 8);
  assert.equal(hex(depth8.encode("banana")), "0871400bade0d64000000000");
  assert.equal(
    hex(depth8.encode(ABRACADABRA)),
    "0870e8b0b6de30cc6f68cac6fafb808377a4c1f52a0000000000"
  );
  assert.equal(hex(depth8.encode(SINGLE)), "08570000000000");
  assert.deepEqual(array(depth8.encode(EMPTY)), []);
  assert.deepEqual(array(depth8.decode(EMPTY, 0)), []);

  const depth4 = new CtwCodec(4);
  assert.equal(depth4.depth(), 4);
  assert.equal(hex(depth4.encode("banana")), "04713f3f79b8663000000000");
  assert.equal(
    hex(depth4.encode(ABRACADABRA)),
    "0470e859a55638cd29e00f6fc9d569db73dabe48abc7d6b67b51727aad5303c000000000"
  );
  assert.equal(hex(depth4.encode(SINGLE)), "04570000000000");

  for (const input of [TEXT, EMPTY, new Uint8Array([1, 2, 3]), fill(512, 0x71)]) {
    for (const depth of [4, 8]) {
      const encoded = new CtwCodec(depth).encode(input);
      assert.deepEqual(array(new CtwCodec().decode(encoded, input.length)), array(input));
    }
  }
  assertModerateRoundTrips(depth8);

  const repeated = fill(2000, 0x6d);
  const encoded = depth8.encode(repeated);
  assert.ok(encoded.length < repeated.length / 2);
  assert.deepEqual(array(depth8.decode(encoded, repeated.length)), array(repeated));

  assert.throws(() => new CtwCodec(0), InvalidArgumentError);
  assert.throws(() => new CtwCodec(13), InvalidArgumentError);
  assert.throws(() => new CtwCodec(1.5), InvalidArgumentError);
  assert.throws(() => depth8.decode(new Uint8Array([0, 0, 0, 0, 0]), 1), InvalidArgumentError);
  assert.throws(() => depth8.decode(new Uint8Array([13, 0, 0, 0, 0]), 1), InvalidArgumentError);
  assert.throws(() => depth8.decode(encoded.slice(0, 3), repeated.length), DCPError);
  assert.throws(() => depth8.decode(EMPTY, 1), DCPError);
});

test("PpmCodec matches Java wire vectors and compresses text", () => {
  const codec = new PpmCodec();
  assert.equal(hex(codec.encode("banana")), "62b0db8100000000");
  assert.equal(
    hex(codec.encode(ABRACADABRA)),
    "61b15c8944416c339a36cad000000000"
  );
  assert.equal(hex(codec.encode(SINGLE)), "2a4000000000");
  assert.equal(hex(codec.encode(EMPTY)), "4000000000");
  assert.deepEqual(array(codec.decode(fromHex("4000000000"), 0)), []);

  assertModerateRoundTrips(codec);
  assert.deepEqual(array(codec.decode(codec.encode([1, 2, 1, 3, 1, 2]), 6)), [1, 2, 1, 3, 1, 2]);

  const text = bytesOf(
    "Data compression primitives: prediction by partial matching. " +
      "Prediction by partial matching uses contexts. " +
      "Contexts up to order five with escape method C. "
  );
  const encoded = codec.encode(text);
  assert.ok(encoded.length < text.length);
  assert.deepEqual(array(codec.decode(encoded, text.length)), array(text));

  assert.throws(() => codec.decode(EMPTY, 0), DCPError);
  assert.throws(() => codec.decode(encoded.slice(0, 1), text.length), DCPError);
  assert.throws(() => codec.decode(new Uint8Array([1, 2]), 1), DCPError);
});

test("NgramCodec matches Java wire vectors, supports orders and validates headers", () => {
  const order4 = new NgramCodec();
  assert.equal(order4.order(), 4);
  assert.equal(hex(order4.encode("banana")), "0462616e616e614000000000");
  assert.equal(
    hex(order4.encode(ABRACADABRA)),
    "04616272616361646162726120412150ef74f84219f5d3b6940c267efc7e0151044000000000"
  );
  assert.equal(hex(order4.encode(SINGLE)), "042a4000000000");
  assert.equal(hex(order4.encode(EMPTY)), "044000000000");
  assert.deepEqual(array(order4.decode(fromHex("044000000000"), 0)), []);

  const order2 = new NgramCodec(2);
  assert.equal(order2.order(), 2);
  assert.equal(hex(order2.encode("banana")), "0262616e616e6100000000");
  assert.equal(hex(order2.encode(SINGLE)), "022a4000000000");
  assert.equal(hex(order2.encode(EMPTY)), "024000000000");

  assertModerateRoundTrips(order4);
  for (const order of [1, 2, 3, 4, 5, 6]) {
    const codec = new NgramCodec(order);
    roundTrip(codec, TEXT);
    roundTrip(codec, ALL_BYTES);
  }

  const repeated = fill(2000, 0x71);
  const encoded = order4.encode(repeated);
  assert.ok(encoded.length < repeated.length / 4);
  assert.deepEqual(array(order4.decode(encoded, repeated.length)), array(repeated));

  assert.throws(() => new NgramCodec(0), InvalidArgumentError);
  assert.throws(() => new NgramCodec(7), InvalidArgumentError);
  assert.throws(() => new NgramCodec(2.5), InvalidArgumentError);
  assert.throws(() => order4.decode(new Uint8Array([0, 0, 0, 0, 0]), 1), InvalidArgumentError);
  assert.throws(() => order4.decode(new Uint8Array([7, 0, 0, 0, 0]), 1), InvalidArgumentError);
  assert.throws(() => order4.decode(encoded.slice(0, 2), repeated.length), DCPError);
  assert.throws(() => order4.decode(EMPTY, 0), DCPError);
});

test("All statistical codecs reject invalid hints and expose stream APIs", () => {
  const codecs = [
    new ArithmeticCodec(),
    new RangeCodec(),
    new AnsCodec(),
    new InterleavedAnsCodec(),
    new TansCodec(),
    new AcbCodec(),
    new CabacCodec(),
    new DmcCodec(),
    new CtwCodec(),
    new PpmCodec(),
    new NgramCodec()
  ];

  for (const codec of codecs) {
    assert.deepEqual(array(codec.encode(EMPTY)), array(codec.encode([])));
    assert.deepEqual(array(codec.decode(codec.encode(EMPTY), 0)), []);
    assert.deepEqual(array(codec.decode(codec.encode([7]), 1)), [7]);

    for (const badHint of [-1, 1.5, 2147483648]) {
      assert.throws(() => codec.encode(new Uint8Array([1, 2, 3]), badHint), InvalidArgumentError);
      assert.throws(() => codec.decode(new Uint8Array([1, 2, 3]), badHint), InvalidArgumentError);
    }
    assert.throws(() => codec.decode(codec.encode([1, 2, 3])), InvalidArgumentError);
    assert.throws(
      () =>
        codec.encodeTo(
          new ByteArrayBitOutputStream(),
          new ByteArrayBitInputStream(new Uint8Array([1])),
          null
        ),
      InvalidArgumentError
    );
    assert.throws(
      () =>
        codec.decodeFrom(
          new ByteArrayBitInputStream(new Uint8Array([1])),
          new ByteArrayBitOutputStream(),
          null
        ),
      InvalidArgumentError
    );
    assert.throws(() => codec.decode(EMPTY, 1), DCPError);
    assert.throws(() => codec.decode(codec.encode("banana").slice(0, 1), 6), DCPError);

    const output = new ByteArrayBitOutputStream();
    codec.encodeTo(output, new ByteArrayBitInputStream(BANANA), BANANA.length);
    assert.ok(output.toBytes().length > 0);
  }
});

