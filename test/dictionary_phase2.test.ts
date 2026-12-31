// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";

import { RunLengthCodec } from "../dist/esm/codec/run_length_codec.js";
import { MoveToFrontCodec } from "../dist/esm/codec/move_to_front_codec.js";
import { BpeCodec } from "../dist/esm/codec/bpe_codec.js";
import { Lz77MatchFinder } from "../dist/esm/codec/lz77_match_finder.js";
import { LzCodec } from "../dist/esm/codec/lz_codec.js";
import { LzwCodec } from "../dist/esm/codec/lzw_codec.js";
import { SnappyCodec } from "../dist/esm/codec/snappy_codec.js";
import { ZstandardCodec } from "../dist/esm/codec/zstandard_codec.js";
import { BrotliCodec } from "../dist/esm/codec/brotli_codec.js";
import { DeltaCodec } from "../dist/esm/codec/delta_codec.js";
import { StreamDeltaEncoder } from "../dist/esm/codec/stream_delta_encoder.js";
import { AlpCodec } from "../dist/esm/codec/alp_codec.js";
import { FsstCodec } from "../dist/esm/codec/fsst_codec.js";
import { FrameOfReference } from "../dist/esm/codec/frame_of_reference.js";
import { ByteStreamSplit } from "../dist/esm/codec/byte_stream_split.js";
import { RoaringBitmap } from "../dist/esm/codec/roaring_bitmap.js";
import { SharedDictionaryHint } from "../dist/esm/codec/shared_dictionary_hint.js";
import { DcbCodec } from "../dist/esm/codec/dcb_codec.js";
import { DczCodec } from "../dist/esm/codec/dcz_codec.js";
import { DictionaryTransportSupport } from "../dist/esm/codec/dictionary_transport_support.js";
import { Sha256 } from "../dist/esm/codec/sha256.js";
import { Trie } from "../dist/esm/codec/trie.js";
import {
  Bit,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  IndexOutOfBoundsError,
  InvalidArgumentError,
  UnsignedInteger,
  writeUnsigned
} from "../dist/esm/index.js";

const hex = (bytes) => Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
const bytes = (...values) => new Uint8Array(values);
const ascii = (text) => new Uint8Array(Buffer.from(text, "utf8"));
const array = (bytesLike) => Array.from(bytesLike);
const rawDouble = (value) => {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return [view.getUint32(0), view.getUint32(4)];
};
const rawFloat = (value) => {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat32(0, value);
  return view.getUint32(0);
};
const encodeBit = (callback) => {
  const output = new ByteArrayBitOutputStream();
  callback(output);
  output.flushBits();
  return output.toBytes();
};
const decodeBit = (bytesLike, callback) => {
  const output = new ByteArrayBitOutputStream();
  callback(new ByteArrayBitInputStream(bytesLike), output);
  output.flushBits();
  return output.toBytes();
};

test("SHA-256 helper vectors and base64 Available-Dictionary header", () => {
  assert.equal(hex(Sha256.digest(ascii("abc"))),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(Sha256.hex(Sha256.digest(bytes())),
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.equal(DictionaryTransportSupport.availableDictionaryHeader(ascii("abc")),
    ":ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=:");
  assert.equal(Sha256.matches(Sha256.digest(ascii("abc")), Sha256.digest(ascii("abc"))), true);
  assert.equal(Sha256.matches(Sha256.digest(ascii("abc")), Sha256.digest(ascii("abd"))), false);
  assert.throws(() => Sha256.digest(null), InvalidArgumentError);
  assert.throws(() => Sha256.hex(null), InvalidArgumentError);
  assert.throws(() => Sha256.matches(null, new Uint8Array(32)), InvalidArgumentError);
  assert.throws(() => Sha256.digest(bytes(1, 2), -1, 1), IndexOutOfBoundsError);
});

test("RunLengthCodec wire, long runs, hints and malformed streams", () => {
  const codec = new RunLengthCodec();
  const input = ascii("aaaaabbbccd");
  const encoded = codec.encode(input);
  assert.equal(hex(encoded), "610005620003630002640001");
  assert.equal(encoded.length, 12);
  assert.deepEqual(array(codec.decode(encoded, input.length)), array(input));
  assert.deepEqual(array(codec.encode(bytes())), []);
  assert.deepEqual(array(codec.decode(bytes(), 0)), []);

  const longRun = new Uint8Array(70000).fill("x".charCodeAt(0));
  const longEncoded = codec.encode(longRun);
  assert.equal(longEncoded.length, 6);
  assert.deepEqual(array(codec.decode(longEncoded, longRun.length)), array(longRun));

  const allBytes = new Uint8Array(256);
  for (let index = 0; index < 256; index++) allBytes[index] = index;
  assert.deepEqual(array(codec.decode(codec.encode(allBytes), 256)), array(allBytes));

  assert.throws(() => codec.decode(bytes(1, 0), 1));
  assert.throws(() => codec.decode(bytes(1, 0, 0), 1), InvalidArgumentError);
  assert.throws(() => codec.decode(bytes(97, 0, 5), 4), InvalidArgumentError);
  assert.throws(() => codec.encode(input, -1), InvalidArgumentError);
  assert.throws(() => codec.decode(encoded, -1), InvalidArgumentError);
  assert.throws(() => codec.encodeTo(new ByteArrayBitOutputStream(),
    new ByteArrayBitInputStream(input), null), InvalidArgumentError);
  assert.throws(() => codec.decodeFrom(new ByteArrayBitInputStream(encoded),
    new ByteArrayBitOutputStream(), null), InvalidArgumentError);
  assert.throws(() => codec.decode(bytes(97, 0), 1));
});

test("MoveToFrontCodec wire, all bytes and validation", () => {
  const codec = new MoveToFrontCodec();
  const banana = ascii("banana");
  const encoded = codec.encode(banana);
  assert.equal(hex(encoded), "62626e010101");
  assert.deepEqual(array(codec.decode(encoded, banana.length)), array(banana));
  const repeated = ascii("aaaa");
  const repeatedEncoded = codec.encode(repeated);
  assert.equal(hex(repeatedEncoded), "61000000");
  assert.equal(repeatedEncoded[0], 97);
  assert.equal(repeatedEncoded[1], 0);
  assert.deepEqual(array(codec.decode(repeatedEncoded, 4)), array(repeated));

  const allBytes = new Uint8Array(256 * 3);
  for (let index = 0; index < allBytes.length; index++) allBytes[index] = index % 256;
  assert.deepEqual(array(codec.decode(codec.encode(allBytes), allBytes.length)), array(allBytes));
  assert.deepEqual(array(codec.encode(bytes())), []);
  assert.deepEqual(array(codec.decode(bytes(), 0)), []);
  assert.throws(() => codec.encode(banana, -1), InvalidArgumentError);
  assert.throws(() => codec.decode(encoded, null), InvalidArgumentError);
  assert.throws(() => codec.decode(bytes(98), 2));
});

test("BpeCodec round trips, compression, hints and malformed headers", () => {
  const codec = new BpeCodec();
  assert.equal(codec.isBufferingCodec(), true);
  const allBytes = new Uint8Array(256);
  for (let index = 0; index < 256; index++) allBytes[index] = index;
  const pattern = new Uint8Array(2048);
  for (let index = 0; index < pattern.length; index++) pattern[index] = "abcde".charCodeAt(index % 5);
  const inputs = [
    ascii("Dictionary encoding: BPE, n-gram, LZ, Snappy, Zstandard, Brotli."),
    ascii("abracadabra abracadabra abracadabra"),
    bytes(),
    bytes(7),
    allBytes,
    pattern
  ];
  for (const input of inputs) {
    const encoded = codec.encode(input);
    assert.deepEqual(array(codec.decode(encoded, input.length)), array(input));
    assert.deepEqual(array(codec.decode(encoded)), array(input));
  }
  const repeated = new Uint8Array(4096).fill("a".charCodeAt(0));
  const encoded = codec.encode(repeated);
  assert.ok(encoded.length < repeated.length / 4);
  assert.deepEqual(array(codec.decode(encoded, repeated.length)), array(repeated));
  assert.deepEqual(array(codec.encode(bytes())), [0, 0, 0, 0]);

  const badWidth = encodeBit((output) => {
    writeUnsigned(output, 1, 32);
    writeUnsigned(output, 7, 8);
  });
  assert.throws(() => codec.decode(badWidth), InvalidArgumentError);

  const badTokenCount = encodeBit((output) => writeUnsigned(output, 0xffffffff, 32));
  assert.throws(() => codec.decode(badTokenCount), InvalidArgumentError);

  const badMerge = encodeBit((output) => {
    writeUnsigned(output, 1, 32);
    writeUnsigned(output, 8, 8);
    writeUnsigned(output, 1, 16);
    writeUnsigned(output, 5, 16);
    writeUnsigned(output, 300, 16);
    writeUnsigned(output, 5, 8);
  });
  assert.throws(() => codec.decode(badMerge), InvalidArgumentError);

  const badToken = encodeBit((output) => {
    writeUnsigned(output, 1, 32);
    writeUnsigned(output, 16, 8);
    writeUnsigned(output, 0, 16);
    writeUnsigned(output, 1000, 16);
  });
  assert.throws(() => codec.decode(badToken), InvalidArgumentError);

  assert.throws(() => codec.encode(repeated, -1), InvalidArgumentError);
  assert.throws(() => codec.encodeTo(new ByteArrayBitOutputStream(),
    new ByteArrayBitInputStream(repeated), null), InvalidArgumentError);
  assert.throws(() => codec.encode(repeated, 2147483648), InvalidArgumentError);
  assert.throws(() => codec.encode(repeated, 1.5), InvalidArgumentError);
  assert.throws(() => codec.encodeTo(new ByteArrayBitOutputStream(),
    new ByteArrayBitInputStream(repeated), 2147483648), InvalidArgumentError);
});

test("Lz77MatchFinder known Java vectors and parameter checks", () => {
  const input = ascii("abcabcabcabc");
  const finder = new Lz77MatchFinder(input, 64, 3, 32);
  assert.equal(finder.findLongestMatch(0).found(), false);
  for (let position = 0; position < input.length; position++) {
    if (position + 3 < input.length) finder.insert(position);
  }
  const match = finder.findLongestMatch(3);
  assert.equal(match.found(), true);
  assert.equal(match.distance, 3);
  assert.equal(match.length, 9);
  const smallWindow = new Lz77MatchFinder(input, 2, 3, 32);
  for (let position = 0; position < input.length; position++) {
    if (position + 3 < input.length) smallWindow.insert(position);
  }
  assert.equal(smallWindow.findLongestMatch(3).found(), false);
  assert.equal(Lz77MatchFinder.Match.NONE.found(), false);
  assert.throws(() => new Lz77MatchFinder(null, 64, 3, 32), InvalidArgumentError);
  assert.throws(() => new Lz77MatchFinder(input, 0, 3, 32), InvalidArgumentError);
  assert.throws(() => finder.findLongestMatch(input.length), InvalidArgumentError);
  assert.throws(() => finder.insert(-1), InvalidArgumentError);
});

test("LzCodec and BrotliCodec round trips, compression and distance errors", () => {
  const inputs = [
    ascii("Dictionary encoding: BPE, n-gram, LZ, Snappy, Zstandard, Brotli."),
    ascii("abracadabra abracadabra abracadabra"),
    bytes(),
    bytes(7),
    new Uint8Array(256).map((_, index) => index)
  ];
  for (const codec of [new LzCodec(), new BrotliCodec()]) {
    assert.equal(codec.isBufferingCodec(), true);
    for (const input of inputs) {
      const encoded = codec.encode(input);
      assert.deepEqual(array(codec.decode(encoded, input.length)), array(input));
    }
    assert.deepEqual(array(codec.encode(bytes())), []);
  }
  const repeatedLz = new Uint8Array(10000).fill("r".charCodeAt(0));
  const lzEncoded = new LzCodec().encode(repeatedLz);
  assert.ok(lzEncoded.length < repeatedLz.length / 10);
  assert.deepEqual(array(new LzCodec().decode(lzEncoded, repeatedLz.length)), array(repeatedLz));

  const repeatedBrotli = new Uint8Array(10000).fill("b".charCodeAt(0));
  const brotliEncoded = new BrotliCodec().encode(repeatedBrotli);
  assert.ok(brotliEncoded.length < repeatedBrotli.length / 10);
  assert.deepEqual(array(new BrotliCodec().decode(brotliEncoded, repeatedBrotli.length)),
    array(repeatedBrotli));

  const badLzDistance = encodeBit((output) => {
    output.writeBit(Bit.TRUE);
    new UnsignedInteger(0, 12).writeTo(output);
    new UnsignedInteger(0, 8).writeTo(output);
  });
  assert.throws(() => new LzCodec().decode(badLzDistance, 1), InvalidArgumentError);
  const longLzMatch = encodeBit((output) => {
    output.writeBit(Bit.FALSE);
    new UnsignedInteger(97, 8).writeTo(output);
    output.writeBit(Bit.TRUE);
    new UnsignedInteger(1, 12).writeTo(output);
    new UnsignedInteger(0, 8).writeTo(output);
  });
  assert.throws(() => new LzCodec().decode(longLzMatch, 2), InvalidArgumentError);

  const badBrotliDistance = encodeBit((output) => {
    output.writeBit(Bit.TRUE);
    new UnsignedInteger(0, 16).writeTo(output);
    new UnsignedInteger(0, 8).writeTo(output);
  });
  assert.throws(() => new BrotliCodec().decode(badBrotliDistance, 1), InvalidArgumentError);
  const longBrotliMatch = encodeBit((output) => {
    output.writeBit(Bit.FALSE);
    new UnsignedInteger(97, 8).writeTo(output);
    output.writeBit(Bit.TRUE);
    new UnsignedInteger(1, 16).writeTo(output);
    new UnsignedInteger(0, 8).writeTo(output);
  });
  assert.throws(() => new BrotliCodec().decode(longBrotliMatch, 2), InvalidArgumentError);
});

test("LzwCodec round trips, full-dictionary reset, Trie utility and hint errors", () => {
  const codec = new LzwCodec();
  assert.equal(codec.isBufferingCodec(), true);
  const allBytes = new Uint8Array(256);
  for (let index = 0; index < 256; index++) allBytes[index] = index;
  const inputs = [
    bytes(),
    ascii("TOBEORNOTTOBEORTOBEORNOT"),
    ascii("abracadabra abracadabra abracadabra"),
    allBytes,
    new Uint8Array(4096).map((_, index) => (index * 31 + 7) & 0xff)
  ];
  for (const input of inputs) {
    const encoded = codec.encode(input);
    assert.deepEqual(array(codec.decode(encoded, input.length)), array(input));
  }
  const repeated = new Uint8Array(20000).fill("a".charCodeAt(0));
  const encoded = codec.encode(repeated);
  assert.ok(encoded.length < repeated.length / 15);
  assert.deepEqual(array(codec.decode(encoded, repeated.length)), array(repeated));

  const randomInput = new Uint8Array(20000);
  let state = 17;
  for (let index = 0; index < randomInput.length; index++) {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    randomInput[index] = (state >>> 16) & 0xff;
  }
  const randomEncoded = codec.encode(randomInput);
  assert.deepEqual(array(codec.decode(randomEncoded, randomInput.length)), array(randomInput));

  const trie = new Trie();
  trie.insert([1, 2], 2, 7);
  trie.insert([1, 2, 3, 4], 4, 9);
  assert.equal(trie.longestPrefixLength([1, 2, 3, 4, 5, 6], 0), 4);
  assert.equal(trie.codeFor([1, 2, 3, 4, 5, 6], 2), 7);
  assert.equal(trie.codeFor([1, 2, 3, 4, 5, 6], 3), -1);
  assert.equal(trie.size(), 2);
  assert.equal(trie.contains([1, 2]), true);
  assert.equal(trie.startsWith([1, 2, 3]), true);
  trie.clear();
  assert.equal(trie.codeFor([1, 2], 2), -1);

  assert.throws(() => codec.encode(repeated, -1), InvalidArgumentError);
  assert.throws(() => codec.decode(encoded, -1), InvalidArgumentError);
  assert.throws(() => codec.encode(repeated, 2147483648), InvalidArgumentError);
  assert.throws(() => codec.decode(encoded, null), InvalidArgumentError);
  const badCode = encodeBit((output) => new UnsignedInteger(4000, 12).writeTo(output));
  assert.throws(() => codec.decode(badCode, 1), InvalidArgumentError);
});

test("SnappyCodec round trips, Java vectors and malformed streams", () => {
  const codec = new SnappyCodec();
  assert.equal(codec.isBufferingCodec(), true);
  const allBytes = new Uint8Array(256);
  for (let index = 0; index < 256; index++) allBytes[index] = index;
  const inputs = [
    ascii("Dictionary encoding: BPE, n-gram, LZ, Snappy, Zstandard, Brotli."),
    ascii("abracadabra abracadabra abracadabra"),
    bytes(),
    bytes(7),
    allBytes,
    new Uint8Array(2048).fill("abcde".charCodeAt(0))
  ];
  for (const input of inputs) {
    const encoded = codec.encode(input);
    assert.deepEqual(array(codec.decode(encoded, input.length)), array(input));
    assert.deepEqual(array(codec.decode(encoded)), array(input));
  }
  const repeated = new Uint8Array(10000).fill("s".charCodeAt(0));
  const encoded = codec.encode(repeated);
  assert.ok(encoded.length < repeated.length / 10);
  assert.deepEqual(array(codec.decode(encoded, repeated.length)), array(repeated));

  assert.deepEqual(array(codec.decode(bytes(8, 0x0c, 97, 98, 99, 100, 0x01, 4))),
    array(ascii("abcdabcd")));
  assert.deepEqual(array(codec.decode(bytes(8, 0x0c, 97, 98, 99, 100, 0x0f, 4, 0, 0, 0))),
    array(ascii("abcdabcd")));
  const malformed = [
    bytes(0x80),
    bytes(0x80, 0x80, 0x80, 0x80, 0x80, 0x80),
    bytes(0xff, 0xff, 0xff, 0xff, 0x0f),
    bytes(1, 0x04),
    bytes(1, 0xf0),
    bytes(1, 0xf4, 0xff, 0xff, 0xff, 0xff),
    bytes(1, 0x00),
    bytes(8, 1),
    bytes(8, 0x0c, 97, 98, 99, 100, 0x05),
    bytes(8, 0x0c, 97, 98, 99, 100, 0x07, 4, 0),
    bytes(8, 0x0c, 97, 98, 99, 100, 0x01, 0),
    bytes(8, 0x0c, 97, 98, 99, 100, 0x01, 5),
    bytes(8, 0x0c, 97, 98, 99, 100, 0x11, 4),
    bytes(9, 0x0c, 97, 98, 99, 100, 0x02, 4, 0)
  ];
  for (const malformedInput of malformed) {
    assert.throws(() => codec.decode(malformedInput));
  }
  assert.throws(() => codec.encode(repeated, -1), InvalidArgumentError);
  assert.throws(() => codec.encode(repeated, 2147483648), InvalidArgumentError);
});

test("ZstandardCodec round trips, headers, compression and malformed frames", () => {
  const codec = new ZstandardCodec();
  const allBytes = new Uint8Array(256);
  for (let index = 0; index < 256; index++) allBytes[index] = index;
  const inputs = [
    ascii("Dictionary encoding: BPE, n-gram, LZ, Snappy, Zstandard, Brotli."),
    ascii("abracadabra abracadabra abracadabra"),
    bytes(),
    bytes(7),
    allBytes,
    new Uint8Array(2048).map((_, index) => index % 251)
  ];
  for (const input of inputs) {
    const encoded = codec.encode(input);
    assert.deepEqual(array(codec.decode(encoded, input.length)), array(input));
    assert.deepEqual(array(codec.decode(encoded)), array(input));
  }
  const repeated = new Uint8Array(20000).fill("w".charCodeAt(0));
  const encoded = codec.encode(repeated);
  assert.ok(encoded.length < repeated.length / 100);
  assert.deepEqual(array(codec.decode(encoded, repeated.length)), array(repeated));

  const base = [0x28, 0xb5, 0x2f, 0xfd];
  const writeLE = (destination, value, count) => {
    for (let index = 0; index < count; index++) {
      destination.push((value >>> (8 * index)) & 0xff);
    }
  };
  const emptyFrame = base.slice();
  emptyFrame.push(0x00, 0x00, 0x01, 0x00, 0x00);
  assert.deepEqual(array(codec.decode(bytes(...emptyFrame))), []);

  const data300 = new Uint8Array(300);
  for (let index = 0; index < 300; index++) data300[index] = (index + 1) & 0xff;
  const fcs2 = base.slice();
  fcs2.push(0x60);
  writeLE(fcs2, 300 - 256, 2);
  writeLE(fcs2, 1 | (300 << 3), 3);
  fcs2.push(...data300);
  assert.deepEqual(array(codec.decode(bytes(...fcs2))), array(data300));

  const fcs8 = base.slice();
  fcs8.push(0xe0);
  writeLE(fcs8, 0, 8);
  writeLE(fcs8, 1, 3);
  assert.deepEqual(array(codec.decode(bytes(...fcs8))), []);

  const reserved = base.slice();
  reserved.push(0xa8);
  writeLE(reserved, 0, 4);
  assert.throws(() => codec.decode(bytes(...reserved)), InvalidArgumentError);

  const checksum = base.slice();
  checksum.push(0xa4);
  writeLE(checksum, 0, 4);
  assert.throws(() => codec.decode(bytes(...checksum)), InvalidArgumentError);

  const compressedBlock = base.slice();
  compressedBlock.push(0xa0);
  writeLE(compressedBlock, 0, 4);
  writeLE(compressedBlock, 1 | (2 << 1), 3);
  assert.throws(() => codec.decode(bytes(...compressedBlock)), InvalidArgumentError);

  const reservedBlock = base.slice();
  reservedBlock.push(0xa0);
  writeLE(reservedBlock, 0, 4);
  writeLE(reservedBlock, 1 | (3 << 1), 3);
  assert.throws(() => codec.decode(bytes(...reservedBlock)), InvalidArgumentError);

  const sizeMismatch = base.slice();
  sizeMismatch.push(0xa0);
  writeLE(sizeMismatch, 2, 4);
  writeLE(sizeMismatch, 1, 3);
  sizeMismatch.push(7);
  assert.throws(() => codec.decode(bytes(...sizeMismatch)), InvalidArgumentError);

  assert.throws(() => codec.decode(bytes(0, 0, 0, 0, 0, 0, 0, 0, 0)), InvalidArgumentError);
  assert.throws(() => codec.decode(bytes(...base.slice(0, 2))));
  assert.throws(() => codec.decode(bytes(...base, 0xa0)));
  assert.throws(() => codec.decode(encoded, repeated.length + 1), InvalidArgumentError);
  assert.throws(() => codec.encode(repeated, -1), InvalidArgumentError);
  assert.throws(() => codec.encode(repeated, 0x100000000), InvalidArgumentError);
  assert.throws(() => codec.encodeTo(new ByteArrayBitOutputStream(),
    new ByteArrayBitInputStream(repeated), null), InvalidArgumentError);
});

test("DeltaCodec and StreamDeltaEncoder transforms, serialization and errors", () => {
  const values = [100, 103, 100, 50, -25, -25, 0];
  assert.deepEqual(DeltaCodec.encode(values), [100, 3, -3, -50, -75, 0, 25]);
  assert.deepEqual(DeltaCodec.decode(DeltaCodec.encode(values)), values);
  assert.deepEqual(DeltaCodec.encode([]), []);
  assert.deepEqual(DeltaCodec.decode([]), []);
  assert.throws(() => DeltaCodec.encode(null), InvalidArgumentError);
  assert.throws(() => DeltaCodec.decode(null), InvalidArgumentError);
  assert.throws(() => DeltaCodec.encode([Number.MAX_SAFE_INTEGER, -2]), InvalidArgumentError);
  assert.throws(() => DeltaCodec.decode([Number.MAX_SAFE_INTEGER, 2]), InvalidArgumentError);

  const output = new ByteArrayBitOutputStream();
  DeltaCodec.writeTo(output, values, 10);
  output.flushBits();
  assert.deepEqual(DeltaCodec.readFrom(new ByteArrayBitInputStream(output.toBytes()), 10), values);

  const wideOutput = new ByteArrayBitOutputStream();
  const wideValues = [1000, 1003, 998, -5];
  DeltaCodec.writeTo(wideOutput, wideValues, 58);
  wideOutput.flushBits();
  assert.deepEqual(DeltaCodec.readFrom(new ByteArrayBitInputStream(wideOutput.toBytes()), 58),
    wideValues);

  assert.throws(() => DeltaCodec.writeTo(null, values, 10), InvalidArgumentError);
  assert.throws(() => DeltaCodec.writeTo(new ByteArrayBitOutputStream(), null, 10), InvalidArgumentError);
  assert.throws(() => DeltaCodec.writeTo(new ByteArrayBitOutputStream(), values, 0), InvalidArgumentError);
  assert.throws(() => DeltaCodec.writeTo(new ByteArrayBitOutputStream(), values, 65), InvalidArgumentError);
  assert.throws(() => DeltaCodec.readFrom(null, 10), InvalidArgumentError);
  assert.throws(() => DeltaCodec.readFrom(new ByteArrayBitInputStream(new Uint8Array(0)), 0),
    InvalidArgumentError);
  const badCount = encodeBit((bitOutput) => writeUnsigned(bitOutput, 0xffffffff, 32));
  assert.throws(() => DeltaCodec.readFrom(new ByteArrayBitInputStream(badCount), 8),
    InvalidArgumentError);

  const codec = new StreamDeltaEncoder();
  const input = ascii("hello delta");
  const encoded = codec.encode(input);
  assert.deepEqual(array(codec.decode(encoded, input.length)), array(input));
  assert.deepEqual(array(codec.encode(bytes())), []);
  assert.deepEqual(array(codec.decode(bytes(), 0)), []);
  assert.deepEqual(array(codec.decode(codec.encode(bytes(0, 255, 0, 255)), 4)), [0, 255, 0, 255]);
  assert.throws(() => codec.encode(input, -1), InvalidArgumentError);
  assert.throws(() => codec.decode(encoded, null), InvalidArgumentError);
});

test("AlpCodec lossless raw bit round trips and validation", () => {
  const doubles = [12.34, 56.78, -0.0, 100.0, NaN, Infinity, -Infinity, 0.0001, 123456.789, 1e-9];
  const doubleOutput = new ByteArrayBitOutputStream();
  AlpCodec.writeDoubles(doubleOutput, doubles);
  doubleOutput.flushBits();
  const decodedDoubles = AlpCodec.readDoubles(
    new ByteArrayBitInputStream(doubleOutput.toBytes()));
  assert.equal(decodedDoubles.length, doubles.length);
  for (let index = 0; index < doubles.length; index++) {
    assert.deepEqual(rawDouble(decodedDoubles[index]), rawDouble(doubles[index]), "double " + index);
  }
  const emptyDoubles = new ByteArrayBitOutputStream();
  AlpCodec.writeDoubles(emptyDoubles, []);
  emptyDoubles.flushBits();
  assert.deepEqual(AlpCodec.readDoubles(new ByteArrayBitInputStream(emptyDoubles.toBytes())), []);

  const floats = [1.25, -3.5, -0.0, 0.0, 100000.0, NaN, -Infinity, 0.1, 3.14159];
  const floatOutput = new ByteArrayBitOutputStream();
  AlpCodec.writeFloats(floatOutput, floats);
  floatOutput.flushBits();
  const decodedFloats = AlpCodec.readFloats(new ByteArrayBitInputStream(floatOutput.toBytes()));
  assert.equal(decodedFloats.length, floats.length);
  for (let index = 0; index < floats.length; index++) {
    assert.equal(rawFloat(decodedFloats[index]), rawFloat(floats[index]), "float " + index);
  }

  const badExponent = encodeBit((output) => {
    writeUnsigned(output, 0, 32);
    writeUnsigned(output, 19, 8);
  });
  assert.throws(() => AlpCodec.readDoubles(new ByteArrayBitInputStream(badExponent)),
    InvalidArgumentError);
  assert.throws(() => AlpCodec.readFloats(new ByteArrayBitInputStream(badExponent)),
    InvalidArgumentError);
  const badCount = encodeBit((output) => writeUnsigned(output, 0xffffffff, 32));
  assert.throws(() => AlpCodec.readDoubles(new ByteArrayBitInputStream(badCount)),
    InvalidArgumentError);
  assert.throws(() => AlpCodec.readFloats(new ByteArrayBitInputStream(badCount)),
    InvalidArgumentError);
  assert.throws(() => AlpCodec.writeDoubles(null, doubles), InvalidArgumentError);
  assert.throws(() => AlpCodec.writeDoubles(new ByteArrayBitOutputStream(), null),
    InvalidArgumentError);
  assert.throws(() => AlpCodec.writeFloats(null, floats), InvalidArgumentError);
  assert.throws(() => AlpCodec.readDoubles(null), InvalidArgumentError);
  assert.throws(() => AlpCodec.readFloats(null), InvalidArgumentError);
});

test("FrameOfReference ints/longs, blocks and malformed headers", () => {
  const intOutput = new ByteArrayBitOutputStream();
  const ints = [0, 1, 2, 100, 65535, -5, -2147483648, 2147483647];
  FrameOfReference.writeInts(intOutput, ints, 2);
  intOutput.flushBits();
  assert.deepEqual(FrameOfReference.readInts(new ByteArrayBitInputStream(intOutput.toBytes())), ints);

  const sortedBytes = new Uint8Array(256).map((_, index) => index);
  const sortedOutput = new ByteArrayBitOutputStream();
  FrameOfReference.writeInts(sortedOutput, sortedBytes, 128);
  sortedOutput.flushBits();
  assert.deepEqual(
    FrameOfReference.readInts(new ByteArrayBitInputStream(sortedOutput.toBytes())),
    array(sortedBytes));

  const emptyOutput = new ByteArrayBitOutputStream();
  FrameOfReference.writeInts(emptyOutput, [], 4);
  emptyOutput.flushBits();
  assert.deepEqual(FrameOfReference.readInts(new ByteArrayBitInputStream(emptyOutput.toBytes())), []);

  const longs = [1000, 1001, 1001, 1002, 1005, 1010, 1000000, 1000005];
  const longOutput = new ByteArrayBitOutputStream();
  FrameOfReference.writeLongs(longOutput, longs, 4);
  longOutput.flushBits();
  assert.deepEqual(FrameOfReference.readLongs(new ByteArrayBitInputStream(longOutput.toBytes())), longs);

  const negative = [-50, -49, -48, -10, 0, 20];
  const negativeOutput = new ByteArrayBitOutputStream();
  FrameOfReference.writeLongs(negativeOutput, negative, 0);
  negativeOutput.flushBits();
  assert.deepEqual(
    FrameOfReference.readLongs(new ByteArrayBitInputStream(negativeOutput.toBytes())), negative);

  const emptyLongOutput = new ByteArrayBitOutputStream();
  FrameOfReference.writeLongs(emptyLongOutput, [], 0);
  emptyLongOutput.flushBits();
  assert.deepEqual(FrameOfReference.readLongs(new ByteArrayBitInputStream(emptyLongOutput.toBytes())), []);

  const badHeader = encodeBit((output) => {
    writeUnsigned(output, 0xffffffff, 32);
    writeUnsigned(output, 0, 32);
  });
  assert.throws(() => FrameOfReference.readInts(new ByteArrayBitInputStream(badHeader)),
    InvalidArgumentError);
  assert.throws(() => FrameOfReference.readLongs(new ByteArrayBitInputStream(badHeader)),
    InvalidArgumentError);
  const badWidth = encodeBit((output) => {
    writeUnsigned(output, 1, 32);
    writeUnsigned(output, 0, 32);
    writeUnsigned(output, 0, 32);
    writeUnsigned(output, 33, 8);
  });
  assert.throws(() => FrameOfReference.readInts(new ByteArrayBitInputStream(badWidth)),
    InvalidArgumentError);
  assert.throws(() => FrameOfReference.writeInts(null, ints, 2), InvalidArgumentError);
  assert.throws(() => FrameOfReference.writeInts(new ByteArrayBitOutputStream(), null, 2),
    InvalidArgumentError);
  assert.throws(() => FrameOfReference.writeLongs(null, longs, 2), InvalidArgumentError);
  assert.throws(() => FrameOfReference.writeLongs(new ByteArrayBitOutputStream(), null, 2),
    InvalidArgumentError);
  assert.throws(() => FrameOfReference.writeLongs(new ByteArrayBitOutputStream(),
    [Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER], 0), InvalidArgumentError);
  assert.throws(() => FrameOfReference.readInts(null), InvalidArgumentError);
  assert.throws(() => FrameOfReference.readLongs(null), InvalidArgumentError);
});

test("ByteStreamSplit raw bits for floats and doubles plus validation", () => {
  const floats = [0.0, -0.0, 1.5, NaN, Infinity, -Infinity, -12.25];
  const floatOutput = new ByteArrayBitOutputStream();
  ByteStreamSplit.writeFloats(floatOutput, floats);
  floatOutput.flushBits();
  const decodedFloats = ByteStreamSplit.readFloats(
    new ByteArrayBitInputStream(floatOutput.toBytes()));
  assert.equal(decodedFloats.length, floats.length);
  for (let index = 0; index < floats.length; index++) {
    assert.equal(rawFloat(decodedFloats[index]), rawFloat(floats[index]), "float " + index);
  }

  const doubles = [0.0, -0.0, Math.PI, NaN, NaN, -Infinity, 42.125];
  const doubleOutput = new ByteArrayBitOutputStream();
  ByteStreamSplit.writeDoubles(doubleOutput, doubles);
  doubleOutput.flushBits();
  const decodedDoubles = ByteStreamSplit.readDoubles(
    new ByteArrayBitInputStream(doubleOutput.toBytes()));
  assert.equal(decodedDoubles.length, doubles.length);
  for (let index = 0; index < doubles.length; index++) {
    assert.deepEqual(rawDouble(decodedDoubles[index]), rawDouble(doubles[index]), "double " + index);
  }

  const emptyFloats = new ByteArrayBitOutputStream();
  ByteStreamSplit.writeFloats(emptyFloats, []);
  emptyFloats.flushBits();
  assert.deepEqual(ByteStreamSplit.readFloats(new ByteArrayBitInputStream(emptyFloats.toBytes())), []);
  const emptyDoubles = new ByteArrayBitOutputStream();
  ByteStreamSplit.writeDoubles(emptyDoubles, []);
  emptyDoubles.flushBits();
  assert.deepEqual(ByteStreamSplit.readDoubles(new ByteArrayBitInputStream(emptyDoubles.toBytes())), []);

  const badCount = encodeBit((output) => writeUnsigned(output, 0xffffffff, 32));
  assert.throws(() => ByteStreamSplit.readFloats(new ByteArrayBitInputStream(badCount)),
    InvalidArgumentError);
  assert.throws(() => ByteStreamSplit.readDoubles(new ByteArrayBitInputStream(badCount)),
    InvalidArgumentError);
  assert.throws(() => ByteStreamSplit.writeFloats(null, floats), InvalidArgumentError);
  assert.throws(() => ByteStreamSplit.writeFloats(new ByteArrayBitOutputStream(), null),
    InvalidArgumentError);
  assert.throws(() => ByteStreamSplit.writeDoubles(null, doubles), InvalidArgumentError);
  assert.throws(() => ByteStreamSplit.writeDoubles(new ByteArrayBitOutputStream(), null),
    InvalidArgumentError);
  assert.throws(() => ByteStreamSplit.readFloats(null), InvalidArgumentError);
  assert.throws(() => ByteStreamSplit.readDoubles(null), InvalidArgumentError);
});

test("FsstCodec round trips, compression and malformed symbols", () => {
  const codec = new FsstCodec();
  assert.equal(codec.isBufferingCodec(), true);
  for (const input of [bytes(), ascii("a"), ascii("abcabcabc"), ascii("banana banana")]) {
    const encoded = codec.encode(input);
    assert.deepEqual(array(codec.decode(encoded, input.length)), array(input));
  }
  const text = "Data compression primitives: dictionary, columnar and shared dictionary codecs. ";
  const input = ascii(text.repeat(16));
  const encoded = codec.encode(input);
  assert.ok(encoded.length < input.length);
  assert.deepEqual(array(codec.decode(encoded, input.length)), array(input));

  const badSymbolLength = bytes(1, 5, 1, 2, 3, 4, 5);
  assert.throws(() => codec.decode(badSymbolLength, 1), InvalidArgumentError);
  const badSymbolCode = bytes(0, 61);
  assert.throws(() => codec.decode(badSymbolCode, 1), InvalidArgumentError);
  const overflowSymbol = bytes(1, 2, 97, 98, 0);
  assert.throws(() => codec.decode(overflowSymbol, 1), InvalidArgumentError);
  assert.throws(() => codec.encode(input, -1), InvalidArgumentError);
  assert.throws(() => codec.decode(encoded, -1), InvalidArgumentError);
  assert.throws(() => codec.encode(input, 2147483648), InvalidArgumentError);
});

test("RoaringBitmap operations, boundaries, serialization and malformed data", () => {
  const bitmap = new RoaringBitmap();
  assert.equal(bitmap.isEmpty(), true);
  assert.equal(bitmap.cardinality(), 0);
  bitmap.add(0);
  bitmap.add(65535);
  bitmap.add(65536);
  bitmap.add(-1);
  bitmap.add(65535);
  assert.equal(bitmap.cardinality(), 4);
  assert.equal(bitmap.contains(0), true);
  assert.equal(bitmap.contains(65535), true);
  assert.equal(bitmap.contains(65536), true);
  assert.equal(bitmap.contains(-1), true);
  assert.equal(bitmap.contains(1), false);
  assert.deepEqual(bitmap.toArray(), [0, 65535, 65536, -1]);
  assert.equal(bitmap.remove(65535), true);
  assert.equal(bitmap.remove(65535), false);
  assert.equal(bitmap.cardinality(), 3);
  bitmap.clear();
  assert.equal(bitmap.isEmpty(), true);

  const promoted = new RoaringBitmap();
  for (let value = 0; value < 5000; value++) promoted.add(value);
  assert.equal(promoted.cardinality(), 5000);
  assert.equal(promoted.contains(4999), true);
  const promotedOutput = new ByteArrayBitOutputStream();
  promoted.writeTo(promotedOutput);
  promotedOutput.flushBits();
  const promotedDecoded = new RoaringBitmap().readFrom(
    new ByteArrayBitInputStream(promotedOutput.toBytes()));
  assert.equal(promoted.equals(promotedDecoded), true);
  assert.equal(promotedDecoded.cardinality(), 5000);
  for (let value = 0; value < 4900; value++) {
    assert.equal(promoted.remove(value), true);
  }
  assert.equal(promoted.cardinality(), 100);
  const remaining = promoted.toArray();
  assert.equal(remaining[0], 4900);
  assert.equal(remaining[99], 4999);
  const demotedOutput = new ByteArrayBitOutputStream();
  promoted.writeTo(demotedOutput);
  demotedOutput.flushBits();
  assert.equal(promoted.equals(new RoaringBitmap().readFrom(
    new ByteArrayBitInputStream(demotedOutput.toBytes()))), true);

  const boundaries = new RoaringBitmap();
  const values = [0, 1, 65535, 65536, 65537, 0x10000, 0x12345678, -2147483648, 2147483647, -1];
  for (const value of values) boundaries.add(value);
  const boundaryOutput = new ByteArrayBitOutputStream();
  boundaries.writeTo(boundaryOutput);
  boundaryOutput.flushBits();
  const boundaryDecoded = new RoaringBitmap().readFrom(
    new ByteArrayBitInputStream(boundaryOutput.toBytes()));
  assert.equal(boundaries.equals(boundaryDecoded), true);
  assert.deepEqual(boundaryDecoded.toArray(), boundaries.toArray());

  const first = new RoaringBitmap();
  const second = new RoaringBitmap();
  for (let value = 0; value < 100; value++) first.add(value);
  for (let value = 50; value < 150; value++) second.add(value);
  const copyOf = (source) => {
    const copy = new RoaringBitmap();
    for (const value of source.toArray()) copy.add(value);
    return copy;
  };
  const union = copyOf(first);
  union.or(second);
  assert.equal(union.cardinality(), 150);
  assert.equal(union.contains(0), true);
  assert.equal(union.contains(149), true);
  const intersection = copyOf(first);
  intersection.and(second);
  assert.equal(intersection.cardinality(), 50);
  assert.equal(intersection.contains(50), true);
  assert.equal(intersection.contains(99), true);
  assert.equal(intersection.contains(100), false);
  const difference = copyOf(first);
  difference.xor(second);
  assert.equal(difference.cardinality(), 100);
  assert.equal(difference.contains(0), true);
  assert.equal(difference.contains(149), true);
  assert.equal(difference.contains(75), false);

  const largeFirst = new RoaringBitmap();
  const largeSecond = new RoaringBitmap();
  for (let value = 0; value < 6000; value++) largeFirst.add(value);
  for (let value = 3000; value < 9000; value++) largeSecond.add(value);
  largeFirst.and(largeSecond);
  assert.equal(largeFirst.cardinality(), 3000);
  assert.equal(largeFirst.contains(3000), true);
  assert.equal(largeFirst.contains(5999), true);
  assert.equal(largeFirst.contains(2999), false);
  assert.equal(largeFirst.contains(6000), false);

  const iteratorBitmap = new RoaringBitmap();
  iteratorBitmap.add(1);
  iteratorBitmap.add(66000);
  const iterator = iteratorBitmap.iterator();
  const seen = [];
  while (iterator.hasNext()) seen.push(iterator.next());
  assert.deepEqual(seen, [1, 66000]);
  assert.equal(iteratorBitmap.equals(iteratorBitmap), true);
  assert.equal(iteratorBitmap.equals(null), false);
  assert.equal(iteratorBitmap.equals("bitmap"), false);
  const same = new RoaringBitmap();
  same.add(66000);
  same.add(1);
  assert.equal(iteratorBitmap.equals(same), true);
  same.remove(1);
  assert.equal(iteratorBitmap.equals(same), false);

  const tooManyContainers = encodeBit((output) => writeUnsigned(output, 65537, 32));
  assert.throws(() => new RoaringBitmap().readFrom(new ByteArrayBitInputStream(tooManyContainers)),
    InvalidArgumentError);
  const badArrayCardinality = encodeBit((output) => {
    writeUnsigned(output, 1, 32);
    writeUnsigned(output, 0, 16);
    output.writeBit(Bit.FALSE);
    writeUnsigned(output, 4097, 32);
  });
  assert.throws(() => new RoaringBitmap().readFrom(
    new ByteArrayBitInputStream(badArrayCardinality)), InvalidArgumentError);
  const badBitmapCardinality = encodeBit((output) => {
    writeUnsigned(output, 1, 32);
    writeUnsigned(output, 0, 16);
    output.writeBit(Bit.TRUE);
    writeUnsigned(output, 65537, 32);
  });
  assert.throws(() => new RoaringBitmap().readFrom(
    new ByteArrayBitInputStream(badBitmapCardinality)), InvalidArgumentError);
  assert.throws(() => new RoaringBitmap().readFrom(
    new ByteArrayBitInputStream(bytes(0, 0, 0, 1, 0, 0, 0, 0))), InvalidArgumentError);
});

test("SharedDictionaryHint, DcbCodec and DczCodec round trips and verification", () => {
  const dictionary = ascii(
    "dictionary shared web assets with rolling matches and stable digests. ".repeat(32));
  const content = new Uint8Array([
    ...ascii("HTTP shared dictionary content: "),
    ...dictionary,
    ...ascii(" with change.")
  ]);
  const hint = new SharedDictionaryHint(dictionary, content.length);
  assert.deepEqual(array(hint.dictionary()), array(dictionary));
  assert.deepEqual(array(hint.digest()), array(Sha256.digest(dictionary)));
  assert.equal(hint.contentLength(), content.length);
  assert.equal(hint.totalLength(), dictionary.length + content.length);

  const dcb = new DcbCodec();
  const dcz = new DczCodec();
  assert.equal(dcb.isBufferingCodec(), true);
  assert.equal(dcz.isBufferingCodec(), true);
  const dcbEncoded = dcb.encode(content, hint);
  const dczEncoded = dcz.encode(content, hint);
  assert.deepEqual(array(dcb.decode(dcbEncoded, hint)), array(content));
  assert.deepEqual(array(dcz.decode(dczEncoded, hint)), array(content));
  assert.ok(dcbEncoded.length > 36);
  assert.ok(dczEncoded.length > 40);
  assert.equal(hex(dcbEncoded.subarray(0, 4)), "ff444342");
  assert.equal(hex(dczEncoded.subarray(0, 8)), "5e2a4d1820000000");
  assert.deepEqual(array(dcbEncoded.subarray(4, 36)), array(Sha256.digest(dictionary)));
  assert.deepEqual(array(dczEncoded.subarray(8, 40)), array(Sha256.digest(dictionary)));

  const original = new Uint8Array(dictionary);
  const emptyHint = new SharedDictionaryHint(dictionary, 0);
  dictionary[0] ^= 0x7f;
  assert.deepEqual(array(emptyHint.dictionary()), array(original));
  assert.deepEqual(array(dcb.decode(dcb.encode(bytes(), emptyHint), emptyHint)), []);
  assert.deepEqual(array(dcz.decode(dcz.encode(bytes(), emptyHint), emptyHint)), []);

  const alternate = new Uint8Array(original);
  alternate[0] ^= 0x01;
  const wrongHint = new SharedDictionaryHint(alternate, content.length);
  assert.throws(() => dcb.decode(dcbEncoded, wrongHint), InvalidArgumentError);
  assert.throws(() => dcz.decode(dczEncoded, wrongHint), InvalidArgumentError);

  const badMagic = new Uint8Array(dcbEncoded);
  badMagic[0] ^= 1;
  assert.throws(() => dcb.decode(badMagic, hint), InvalidArgumentError);
  assert.throws(() => dcb.decode(dcbEncoded.subarray(0, 3), hint));
  assert.throws(() => dcz.decode(dczEncoded.subarray(0, 5), hint));
  assert.throws(() => dcb.decode(dcbEncoded, null), InvalidArgumentError);
  assert.throws(() => dcz.encode(content, null), InvalidArgumentError);
  assert.throws(() => new SharedDictionaryHint(null, 1), InvalidArgumentError);
  assert.throws(() => new SharedDictionaryHint(bytes(1), -1), InvalidArgumentError);
  assert.throws(() => dcb.encode(content, null), InvalidArgumentError);
  assert.throws(() => dcb.encode(content), InvalidArgumentError);
  assert.throws(() => dcb.encodeTo(new ByteArrayBitOutputStream(),
    new ByteArrayBitInputStream(bytes()), null), InvalidArgumentError);
});

test("DictionaryTransportSupport headers and rolling match ratio", () => {
  const dictionary = ascii(
    "dictionary shared web assets with rolling matches and stable digests. ".repeat(32));
  const available = DictionaryTransportSupport.availableDictionaryHeader(dictionary);
  assert.ok(available.startsWith(":"));
  assert.ok(available.endsWith(":"));
  assert.equal(DictionaryTransportSupport.matchesAvailableDictionary(available, dictionary), true);
  assert.equal(DictionaryTransportSupport.matchesAvailableDictionary(available, bytes(1)), false);
  assert.equal(DictionaryTransportSupport.matchesAvailableDictionary("invalid", dictionary), false);
  assert.equal(DictionaryTransportSupport.matchesAvailableDictionary(":not-base64:", dictionary), false);
  assert.equal(DictionaryTransportSupport.matchesAvailableDictionary("::", dictionary), false);
  assert.equal(DictionaryTransportSupport.useAsDictionaryHeader("/assets/*"), 'match="/assets/*"');
  assert.equal(DictionaryTransportSupport.useAsDictionaryMatches(
    'match="/assets/*"', "/assets/app.js"), true);
  assert.equal(DictionaryTransportSupport.useAsDictionaryMatches(
    'match="/assets/app.js"', "/assets/app.js"), true);
  assert.equal(DictionaryTransportSupport.useAsDictionaryMatches(
    'match="/assets/*"', "/other/app.js"), false);
  assert.equal(DictionaryTransportSupport.useAsDictionaryMatches("invalid", "/assets/app.js"), false);

  const content = new Uint8Array([
    ...ascii("prefix "),
    ...dictionary,
    ...ascii(" suffix")
  ]);
  const ratio = DictionaryTransportSupport.dictionaryMatchRatio(dictionary, content);
  assert.ok(ratio > 0.8, "expected high ratio, got " + ratio);
  assert.equal(DictionaryTransportSupport.dictionaryMatchRatio(bytes(1, 2), content), 0.0);
  assert.equal(DictionaryTransportSupport.dictionaryMatchRatio(dictionary, bytes(1, 2)), 0.0);

  assert.throws(() => DictionaryTransportSupport.availableDictionaryHeader(null),
    InvalidArgumentError);
  assert.throws(() => DictionaryTransportSupport.matchesAvailableDictionary(null, dictionary),
    InvalidArgumentError);
  assert.throws(() => DictionaryTransportSupport.matchesAvailableDictionary(available, null),
    InvalidArgumentError);
  assert.throws(() => DictionaryTransportSupport.useAsDictionaryHeader(""), InvalidArgumentError);
  assert.throws(() => DictionaryTransportSupport.useAsDictionaryHeader('a"b'),
    InvalidArgumentError);
  assert.throws(() => DictionaryTransportSupport.useAsDictionaryMatches(null, "/a"),
    InvalidArgumentError);
  assert.throws(() => DictionaryTransportSupport.useAsDictionaryMatches('match="a"', null),
    InvalidArgumentError);
  assert.throws(() => DictionaryTransportSupport.dictionaryMatchRatio(null, content),
    InvalidArgumentError);
  assert.throws(() => DictionaryTransportSupport.dictionaryMatchRatio(dictionary, null),
    InvalidArgumentError);
});
