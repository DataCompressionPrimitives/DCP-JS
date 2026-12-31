// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";

import { AdaptiveHuffmanCodec } from "../dist/esm/codec/adaptive_huffman_codec.js";
import {
  CanonicalHuffman,
  CanonicalHuffmanTable
} from "../dist/esm/codec/canonical_huffman.js";
import { CanonicalHuffmanCodec } from "../dist/esm/codec/canonical_huffman_codec.js";
import { ShannonFanoCodec } from "../dist/esm/codec/shannon_fano_codec.js";
import { TunstallCodec } from "../dist/esm/codec/tunstall_codec.js";
import {
  BurrowsWheelerCodec,
  BurrowsWheelerResult
} from "../dist/esm/codec/burrows_wheeler_codec.js";
import {
  TokenArithmeticCodec,
  TokenArithmeticHint
} from "../dist/esm/codec/token_arithmetic_codec.js";
import { Bit } from "../dist/esm/bit/bit.js";
import { ByteArrayBitInputStream } from "../dist/esm/io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../dist/esm/io/impl/byte_array_bit_output_stream.js";
import {
  DCPError,
  InvalidArgumentError
} from "../dist/esm/errors.js";

function hex(bytes: Uint8Array | number[]) {
  return Array.from(bytes).map((value: number) => value.toString(16).padStart(2, "0")).join("");
}

function bytesOf(value) {
  if (typeof value === "string") return new Uint8Array(Buffer.from(value, "utf8"));
  return Uint8Array.from(value);
}

function fill(length, value) {
  const result = new Uint8Array(length);
  result.fill(value & 0xff);
  return result;
}

function patternInputs() {
  const allBytes = new Uint8Array(256);
  for (let index = 0; index < 256; index++) allBytes[index] = index;
  const pattern = new Uint8Array(3000);
  for (let index = 0; index < pattern.length; index++) {
    pattern[index] = (index * 17 + 3) & 0xff;
  }
  const skewed = fill(4000, 0x61);
  for (let index = 0; index < 40; index++) {
    skewed[index * 97] = 0x62 + (index % 4);
  }
  return {
    allBytes,
    pattern,
    skewed,
    text: bytesOf("Contextual coding: CABAC, BWT, ACB, DMC, CTW and PPM!"),
    abracadabra: bytesOf("abracadabra abracadabra abracadabra"),
    single: new Uint8Array([42]),
    empty: new Uint8Array(0)
  };
}

test("CanonicalHuffman builds canonical tables and validates inputs", () => {
  const table = CanonicalHuffman.build([1, 2, 3], [5, 1, 1], 16);
  assert.ok(table instanceof CanonicalHuffmanTable);
  assert.equal(table.symbolCount(), 3);
  assert.ok(table.codeLength(1) <= table.codeLength(2));
  assert.equal(table.codeLength(2), table.codeLength(3));
  assert.ok(table.maximumLength() <= 16);
  let previousSymbol = -Infinity;
  for (let index = 0; index < table.symbolCount(); index++) {
    const symbol = table.symbolAt(index);
    assert.ok(symbol >= previousSymbol);
    previousSymbol = symbol;
    assert.ok(table.lengthAt(index) >= 1);
  }
  const output = new ByteArrayBitOutputStream();
  const sequence = [1, 2, 3, 1, 3, 2];
  for (const symbol of sequence) table.writeSymbol(output, symbol);
  const input = new ByteArrayBitInputStream(output.toBytes());
  for (const symbol of sequence) assert.equal(table.readSymbol(input), symbol);
  assert.throws(() => table.codeLength(99), InvalidArgumentError);
  assert.throws(() => table.writeSymbol(new ByteArrayBitOutputStream(), 99), InvalidArgumentError);

  assert.throws(
    () => CanonicalHuffman.fromCodeLengths([1, 2, 3], [1, 1, 1]),
    InvalidArgumentError
  );
  assert.throws(
    () => CanonicalHuffman.build([1, 2], [1, 1, 1], 16),
    InvalidArgumentError
  );
  assert.throws(() => CanonicalHuffman.build([], [], 16), InvalidArgumentError);
  assert.throws(
    () => CanonicalHuffman.build([1, 2], [1, 1], 63),
    InvalidArgumentError
  );
  assert.throws(
    () => CanonicalHuffman.build([1, 1], [1, 1], 8),
    InvalidArgumentError
  );
  assert.throws(
    () => CanonicalHuffman.build([1, 2], [0, 1], 8),
    InvalidArgumentError
  );
  const deep = CanonicalHuffman.fromCodeLengths([1, 2], [1, 62]);
  assert.equal(deep.maximumLength(), 62);
  assert.equal(deep.codeLength(2), 62);
  assert.throws(
    () => CanonicalHuffman.fromCodeLengths([1], [63]),
    InvalidArgumentError
  );
  assert.throws(
    () => CanonicalHuffman.fromCodeLengths([1], [0]),
    InvalidArgumentError
  );
});

test("CanonicalHuffmanCodec matches Java wire vectors and round trips", () => {
  const codec = new CanonicalHuffmanCodec();
  assert.equal(codec.isBufferingCodec(), true);
  assert.equal(hex(codec.encode("banana")), "000000036100016200026e00029b00");
  assert.deepEqual(Array.from(codec.encode(new Uint8Array(0))), []);
  assert.deepEqual(Array.from(codec.decode(new Uint8Array(0), 0)), []);

  const inputs = patternInputs();
  const cases = [
    inputs.empty,
    inputs.single,
    bytesOf("canonical huffman canonical huffman canonical huffman"),
    inputs.allBytes
  ];
  for (const input of cases) {
    const encoded = codec.encode(input);
    assert.deepEqual(Array.from(codec.decode(encoded, input.length)), Array.from(input));
  }
  const random = new Uint8Array(512);
  let seed = 7;
  for (let index = 0; index < random.length; index++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    random[index] = (seed >>> 16) & 0xff;
  }
  assert.deepEqual(
    Array.from(codec.decode(codec.encode(random), random.length)),
    Array.from(random)
  );
  const repeated = fill(4000, 0x7a);
  const compressed = codec.encode(repeated);
  assert.ok(compressed.length < repeated.length / 5);
  assert.deepEqual(Array.from(codec.decode(compressed, repeated.length)), Array.from(repeated));

  assert.deepEqual(Array.from(codec.decode(codec.encode([1, 2, 3]), 3)), [1, 2, 3]);
  assert.throws(() => codec.encode(inputs.single, -1), InvalidArgumentError);
  assert.throws(() => codec.encode(inputs.single, 1.5), InvalidArgumentError);
  assert.throws(() => codec.encode(inputs.single, 2147483648), InvalidArgumentError);
  assert.throws(() => codec.decode(new Uint8Array([1])), InvalidArgumentError);
  assert.throws(() => codec.decode(new Uint8Array([1]), -1), InvalidArgumentError);
  assert.throws(
    () => codec.encodeTo(new ByteArrayBitOutputStream(), new ByteArrayBitInputStream(inputs.single), null),
    InvalidArgumentError
  );
  assert.throws(
    () => codec.decodeFrom(new ByteArrayBitInputStream(new Uint8Array([1])), new ByteArrayBitOutputStream(), null),
    InvalidArgumentError
  );
});

test("CanonicalHuffmanCodec rejects malformed and truncated payloads", () => {
  const codec = new CanonicalHuffmanCodec();
  const valid = codec.encode("banana");
  assert.throws(() => codec.decode(valid.slice(0, 1), 6), DCPError);
  assert.throws(() => codec.decode(valid.slice(0, 2), 6), DCPError);

  assert.throws(
    () => codec.decode(new Uint8Array([0, 0, 0, 0]), 1),
    InvalidArgumentError
  );
  assert.throws(
    () => codec.decode(new Uint8Array([0, 0, 1, 1]), 1),
    InvalidArgumentError
  );
  const overflowHeader = new Uint8Array([
    0, 0, 0, 3,
    0x61, 0, 1,
    0x62, 0, 1,
    0x63, 0, 1
  ]);
  assert.throws(() => codec.decode(overflowHeader, 1), InvalidArgumentError);
  const invalidLength = new Uint8Array([
    0, 0, 0, 1,
    0x61, 0, 0
  ]);
  assert.throws(() => codec.decode(invalidLength, 1), InvalidArgumentError);
});

test("AdaptiveHuffmanCodec matches Java wire vectors and round trips", () => {
  const codec = new AdaptiveHuffmanCodec();
  assert.equal(hex(codec.encode("banana")), "62616c000800");
  assert.deepEqual(Array.from(codec.encode(new Uint8Array(0))), []);
  assert.deepEqual(Array.from(codec.decode(new Uint8Array(0), 0)), []);

  const input = fill(600, 0x41);
  for (let index = 0; index < 10; index++) {
    input[index * 53] = 0x42 + (index % 3);
  }
  const encoded = codec.encode(input);
  assert.deepEqual(Array.from(codec.decode(encoded, input.length)), Array.from(input));
  assert.ok(encoded.length < input.length / 4);

  const inputs = patternInputs();
  for (const sample of [inputs.single, inputs.text, inputs.allBytes]) {
    const wire = codec.encode(sample);
    assert.deepEqual(Array.from(codec.decode(wire, sample.length)), Array.from(sample));
  }
  assert.throws(() => codec.encode(inputs.single, -1), InvalidArgumentError);
  assert.throws(() => codec.encode(inputs.single, 1.5), InvalidArgumentError);
  assert.throws(() => codec.encode(inputs.single, 2147483648), InvalidArgumentError);
  assert.throws(() => codec.decode(new Uint8Array([1])), InvalidArgumentError);
  assert.throws(() => codec.decode(new Uint8Array([1]), -1), InvalidArgumentError);
  assert.throws(() => codec.encodeTo(new ByteArrayBitOutputStream(), new ByteArrayBitInputStream(inputs.single), null), InvalidArgumentError);
  assert.throws(() => codec.decode(new Uint8Array([1]), 4), DCPError);
});

test("ShannonFanoCodec matches Java wire vectors and round trips", () => {
  const codec = new ShannonFanoCodec();
  assert.equal(codec.isBufferingCodec(), true);
  assert.equal(hex(codec.encode("banana")), "9866e31690");
  assert.equal(hex(codec.encode("abracadabra abracadabra")), "987311ca6399040959c95e959c94");
  assert.deepEqual(Array.from(codec.encode(new Uint8Array(0))), []);
  assert.deepEqual(Array.from(codec.decode(new Uint8Array(0), 0)), []);

  const inputs = patternInputs();
  for (const sample of [
    inputs.single,
    inputs.empty,
    inputs.allBytes,
    bytesOf(
      "Data compression primitives make large data systems practical. " +
        "Data compression primitives are reusable and readable. " +
        "aaaaaaaaaaaaaaaabbbbbbbbccccddeefg"
    )
  ]) {
    assert.deepEqual(
      Array.from(codec.decode(codec.encode(sample), sample.length)),
      Array.from(sample)
    );
  }
  const single = fill(1000, 0x41);
  const singleEncoded = codec.encode(single);
  assert.ok(singleEncoded.length < single.length);
  assert.deepEqual(Array.from(codec.decode(singleEncoded, single.length)), Array.from(single));

  const many = new Uint8Array(256 * 7);
  for (let index = 0; index < many.length; index++) many[index] = index % 256;
  assert.deepEqual(Array.from(codec.decode(codec.encode(many), many.length)), Array.from(many));

  const skewed = fill(5000, 0);
  for (let index = 0; index < 50; index++) skewed[index * 97] = index % 5 + 1;
  const skewedEncoded = codec.encode(skewed);
  assert.ok(skewedEncoded.length < skewed.length / 4);
  assert.deepEqual(Array.from(codec.decode(skewedEncoded, skewed.length)), Array.from(skewed));

  assert.throws(() => codec.encode(inputs.single, -1), InvalidArgumentError);
  assert.throws(() => codec.decode(new Uint8Array([1])), InvalidArgumentError);
  assert.throws(() => codec.decode(new Uint8Array([1]), -1), InvalidArgumentError);
  assert.throws(() => codec.decode(new Uint8Array([0x80]), 1), DCPError);
  assert.throws(() => codec.decode(codec.encode("banana").slice(0, 1), 6), DCPError);
  assert.throws(
    () => codec.decodeFrom(new ByteArrayBitInputStream(new Uint8Array([1])), new ByteArrayBitOutputStream(), null),
    InvalidArgumentError
  );
});

test("TunstallCodec matches Java wire vectors and round trips", () => {
  const codec = new TunstallCodec();
  assert.equal(codec.isBufferingCodec(), true);
  assert.equal(hex(new TunstallCodec(3).encode("ab")), "030003006162c006131400613118a8");
  assert.equal(hex(new TunstallCodec(3).encode("aaa")), "0300020061c00618020080200800c300");
  assert.equal(hex(new TunstallCodec(3).encode("abc")), "03000400616263c00613118cc26231cb80");
  assert.deepEqual(Array.from(codec.encode(new Uint8Array(0))), []);
  assert.deepEqual(Array.from(codec.decode(new Uint8Array(0), 0)), []);

  const single = fill(2000, 0x41);
  const singleEncoded = new TunstallCodec(8).encode(single);
  assert.ok(singleEncoded.length < single.length);
  assert.deepEqual(Array.from(new TunstallCodec().decode(singleEncoded, single.length)), Array.from(single));

  const text = bytesOf(
    "Data compression primitives: Tunstall coding builds a phrase dictionary. "
  );
  for (const codeBits of [8, 9, 10]) {
    const encoded = new TunstallCodec(codeBits).encode(text);
    assert.deepEqual(
      Array.from(new TunstallCodec().decode(encoded, text.length)),
      Array.from(text)
    );
  }
  const all = new Uint8Array(256 * 3);
  for (let index = 0; index < all.length; index++) all[index] = index % 256;
  const allEncoded = codec.encode(all);
  assert.deepEqual(Array.from(codec.decode(allEncoded, all.length)), Array.from(all));

  for (const badWidth of [0, 17, 1.5, -1]) {
    assert.throws(() => new TunstallCodec(badWidth), InvalidArgumentError);
  }
  assert.throws(
    () => new TunstallCodec(1).encode(new Uint8Array([0, 1, 2, 3])),
    InvalidArgumentError
  );
  assert.throws(() => codec.decode(new Uint8Array([1]), 1), DCPError);
  assert.throws(() => codec.decode(new Uint8Array([0]), 1), InvalidArgumentError);
  assert.throws(() => codec.decode(new Uint8Array([8, 0, 0]), 1), InvalidArgumentError);
  assert.throws(
    () => codec.decode(allEncoded.slice(0, 5), all.length),
    DCPError
  );
  assert.throws(() => codec.decode(allEncoded), InvalidArgumentError);
  assert.throws(() => codec.decode(allEncoded, -1), InvalidArgumentError);
  assert.throws(() => codec.decode(allEncoded, 1.5), InvalidArgumentError);
});

test("BurrowsWheelerCodec matches known vectors and Java wire format", () => {
  const codec = new BurrowsWheelerCodec();
  assert.equal(codec.isBufferingCodec(), true);
  const banana = BurrowsWheelerCodec.forward(bytesOf("banana"));
  assert.ok(banana instanceof BurrowsWheelerResult);
  assert.equal(Buffer.from(banana.lastColumn).toString("utf8"), "nnbaaa");
  assert.equal(banana.primaryIndex, 3);
  assert.equal(Buffer.from(BurrowsWheelerCodec.inverse(banana.lastColumn, banana.primaryIndex)).toString("utf8"), "banana");
  assert.equal(hex(codec.encode("banana")), "000000036e6e62616161");
  assert.equal(hex(codec.encode(new Uint8Array(0))), "00000000");
  assert.deepEqual(Array.from(codec.decode(new Uint8Array([0, 0, 0, 0]), 0)), []);

  const inputs = patternInputs();
  for (const key of ["allBytes", "pattern", "skewed", "text", "abracadabra", "single", "empty"]) {
    const sample = inputs[key];
    const encoded = codec.encode(sample);
    assert.equal(encoded.length, sample.length + 4);
    assert.deepEqual(Array.from(codec.decode(encoded, sample.length)), Array.from(sample));
  }
  assert.deepEqual(Array.from(codec.decode(codec.encode([1, 2, 3]), 3)), [1, 2, 3]);
  assert.deepEqual(Array.from(BurrowsWheelerCodec.inverse(new Uint8Array(0), 5)), []);
  assert.equal(hex(BurrowsWheelerCodec.forward(new Uint8Array([1])).lastColumn), "01");

  assert.throws(() => BurrowsWheelerCodec.forward(null), InvalidArgumentError);
  assert.throws(() => BurrowsWheelerCodec.inverse(null, 0), InvalidArgumentError);
  assert.throws(
    () => BurrowsWheelerCodec.inverse(new Uint8Array([1, 2]), -1),
    InvalidArgumentError
  );
  assert.throws(
    () => BurrowsWheelerCodec.inverse(new Uint8Array([1, 2]), 2),
    InvalidArgumentError
  );
  assert.throws(() => codec.encode(new Uint8Array([1]), -1), InvalidArgumentError);
  assert.throws(() => codec.encode(new Uint8Array([1]), 1.5), InvalidArgumentError);
  assert.throws(() => codec.decode(new Uint8Array([0, 0, 0, 1, 0]), 1), InvalidArgumentError);
  assert.deepEqual(Array.from(codec.decode(new Uint8Array([0, 0, 0, 0, 1]), 1)), [1]);
  assert.throws(() => codec.decode(new Uint8Array([0, 0, 0, 0]), 1), DCPError);
  assert.throws(() => codec.decode(new Uint8Array([0, 0]), 1), DCPError);
  assert.throws(() => codec.decode(new Uint8Array([0, 0, 0, 0, 1])), InvalidArgumentError);
});

test("TokenArithmeticCodec matches Java wire vectors and round trips", () => {
  assert.equal(TokenArithmeticCodec.Hint, TokenArithmeticHint);
  const codec = new TokenArithmeticCodec();
  const tokens = new Uint8Array([0, 1, 2, 3, 3, 3, 2, 0, 1, 3, 3, 0]);
  const uniformTable = Array.from({ length: tokens.length }, () => [0.25, 0.25, 0.25, 0.25]);
  const skewedTable = Array.from({ length: tokens.length }, () => [0.05, 0.05, 0.2, 0.7]);
  const uniformHint = new TokenArithmeticCodec.Hint(tokens.length, 4, {
    probability: (position, token) => uniformTable[position][token]
  });
  const skewedHint = new TokenArithmeticHint(tokens.length, 4, {
    probability: (position, token) => skewedTable[position][token]
  });
  const uniformEncoded = codec.encode(tokens, uniformHint);
  assert.equal(hex(uniformEncoded), "1bf87c4000000000");
  assert.deepEqual(Array.from(codec.decode(uniformEncoded, uniformHint)), Array.from(tokens));
  const skewedEncoded = codec.encode(tokens, skewedHint);
  assert.equal(hex(skewedEncoded), "00cb4b9400000000");
  assert.deepEqual(Array.from(codec.decode(skewedEncoded, skewedHint)), Array.from(tokens));

  const emptyHint = new TokenArithmeticHint(0, 4, {
    probability: () => 0.25
  });
  assert.deepEqual(Array.from(codec.encode(new Uint8Array(0), emptyHint)), []);
  assert.deepEqual(Array.from(codec.decode(new Uint8Array(0), emptyHint)), []);

  const adaptiveTokens = new Uint8Array([2, 0, 1, 2]);
  const adaptiveTable = [
    [0, 0, 1],
    [0.8, 0.2, 0],
    [0.1, 0.9, 0],
    [0, 0, 1]
  ];
  const adaptiveHint = new TokenArithmeticHint(adaptiveTokens.length, 3, {
    probability: (position, token) => adaptiveTable[position][token]
  });
  const adaptiveEncoded = codec.encode(adaptiveTokens, adaptiveHint);
  assert.deepEqual(Array.from(codec.decode(adaptiveEncoded, adaptiveHint)), Array.from(adaptiveTokens));

  const singleHint = new TokenArithmeticCodec.Hint(4, 1, {
    probability: () => 1.0
  });
  const singleEncoded = codec.encode([0, 0, 0, 0], singleHint);
  assert.equal(hex(singleEncoded), "4000000000");
  assert.deepEqual(Array.from(codec.decode(singleEncoded, singleHint)), [0, 0, 0, 0]);

  const longTokens = new Uint8Array(64);
  const longTable = [];
  for (let index = 0; index < longTokens.length; index++) {
    longTokens[index] = (index * 5 + 1) % 3;
    longTable.push([0.2, 0.3, 0.5]);
  }
  const longHint = new TokenArithmeticHint(longTokens.length, 3, {
    probability: (position, token) => longTable[position][token]
  });
  assert.deepEqual(
    Array.from(codec.decode(codec.encode(longTokens, longHint), longHint)),
    Array.from(longTokens)
  );

  assert.throws(() => new TokenArithmeticHint(-1, 4, { probability: () => 1 }), InvalidArgumentError);
  assert.throws(() => new TokenArithmeticHint(1.5, 4, { probability: () => 1 }), InvalidArgumentError);
  assert.throws(() => new TokenArithmeticHint(1, 0, { probability: () => 1 }), InvalidArgumentError);
  assert.throws(() => new TokenArithmeticHint(1, 257, { probability: () => 1 }), InvalidArgumentError);
  assert.throws(() => new TokenArithmeticHint(1, 4, null), InvalidArgumentError);

  const zeroHint = new TokenArithmeticHint(2, 2, { probability: () => 0 });
  assert.throws(() => codec.encode(new Uint8Array([0, 1]), zeroHint), InvalidArgumentError);
  const zeroTokenHint = new TokenArithmeticHint(2, 2, {
    probability: (position, token) => (token === 0 ? 1 : 0)
  });
  assert.throws(() => codec.encode(new Uint8Array([0, 1]), zeroTokenHint), InvalidArgumentError);
  const nanHint = new TokenArithmeticHint(2, 2, {
    probability: (position, token) => (token === 0 ? (position === 0 ? NaN : 1) : 0)
  });
  assert.throws(() => codec.encode(new Uint8Array([0, 1]), nanHint), InvalidArgumentError);
  const negativeHint = new TokenArithmeticHint(2, 2, {
    probability: (position, token) => (token === 0 ? -1 : 1)
  });
  assert.throws(() => codec.encode(new Uint8Array([0, 1]), negativeHint), InvalidArgumentError);
  assert.throws(() => codec.encode(new Uint8Array([4]), { tokenCount: () => 1, alphabetSize: () => 4, distribution: () => ({ probability: () => 1 }) }), InvalidArgumentError);
  assert.throws(() => codec.encode(new Uint8Array([4]), uniformHint), InvalidArgumentError);
  assert.throws(() => codec.decode(new Uint8Array([1]), uniformHint), DCPError);
  assert.throws(() => codec.decode(uniformEncoded), InvalidArgumentError);
  assert.throws(() => codec.encode(tokens), InvalidArgumentError);
  assert.throws(
    () => codec.encodeTo(new ByteArrayBitOutputStream(), new ByteArrayBitInputStream(tokens), null),
    InvalidArgumentError
  );
  assert.throws(
    () => codec.encodeTo(null, new ByteArrayBitInputStream(tokens), uniformHint),
    InvalidArgumentError
  );
  assert.throws(
    () => codec.decodeFrom(new ByteArrayBitInputStream(new Uint8Array([1])), new ByteArrayBitOutputStream(), null),
    InvalidArgumentError
  );
});

test("Exported helpers stay ES5-safe and bit types remain usable", () => {
  assert.equal(Bit.TRUE.intValue(), 1);
  const output = new ByteArrayBitOutputStream();
  output.writeBit(Bit.TRUE);
  output.writeBit(Bit.FALSE);
  const input = new ByteArrayBitInputStream(output.toBytes());
  assert.equal(input.readBit().value(), true);
  assert.equal(input.readBit().value(), false);
});
