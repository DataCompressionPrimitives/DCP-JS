// @ts-nocheck
﻿import test from "node:test";
import assert from "node:assert/strict";
import {
  HuffmanCodec,
  Bit,
  BitInputStream,
  BitOutputStream,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  InvalidArgumentError,
  InvalidStateError,
  UnsignedInteger,
  PrefixCodecSupport,
  PrefixNode,
  checkedIntLength,
  readBytes,
  writeBytes,
  writeUnsigned,
  readUnsigned,
  writeUnsignedLong,
  readUnsignedLong,
  writeInt,
  readInt,
  writeLittleEndian,
  readLittleEndian,
  validateRange,
  validateIndexRange,
  normalizeBytes,
  utf8Encode
} from "../dist/esm/index.js";

function hex(bytes) {
  return Array.from(bytes).map((value) => value.toString(16).padStart(2, "0")).join("");
}

test("Huffman wire output and round trip match other DCP implementations", () => {
  const codec = new HuffmanCodec();
  const input = "compression primitives";
  const encoded = codec.encode(input);
  assert.equal(encoded.length, 25);
  assert.equal(hex(encoded), "f371d0df381cb9da20319cf329b4d333a9e5bc8493fbc7c650");
  const decoded = codec.decode(encoded, utf8Encode(input).length);
  assert.equal(Buffer.from(decoded).toString("utf8"), input);
  assert.equal(codec.isBufferingCodec(), true);
});

test("Huffman handles bytes, empty input, hint rules and errors", () => {
  const codec = new HuffmanCodec();
  const data = new Uint8Array([0, 1, 2, 255, 255, 0]);
  const encoded = codec.encode(data);
  assert.deepEqual(Array.from(codec.decode(encoded, data.length)), Array.from(data));
  assert.deepEqual(Array.from(codec.encode(new Uint8Array(0))), []);
  assert.deepEqual(Array.from(codec.decode(new Uint8Array(0), 0)), []);
  assert.deepEqual(Array.from(codec.encode([1, 2, 3])).length > 0, true);
  assert.throws(() => codec.encode(data, -1), InvalidArgumentError);
  assert.throws(() => codec.decode(encoded), InvalidArgumentError);
  assert.throws(() => codec.decode(encoded, -1), InvalidArgumentError);
  assert.throws(() => codec.decode(encoded, 1.5), InvalidArgumentError);
  const output = new ByteArrayBitOutputStream();
  assert.throws(() => codec.encodeTo(output, new ByteArrayBitInputStream(data), null), InvalidArgumentError);
  assert.throws(() => codec.decodeFrom(new ByteArrayBitInputStream(encoded), output, null), InvalidArgumentError);
});

test("Huffman malformed streams and UTF-8 helper", () => {
  const codec = new HuffmanCodec();
  const empty = codec.encode(new Uint8Array(0));
  const encoded = codec.encode("a");
  assert.throws(() => codec.decode(new Uint8Array([0]), 1), InvalidStateError);
  assert.equal(Buffer.from(utf8Encode("héllo € 😀")).toString("utf8"), "héllo € 😀");
  assert.deepEqual(Array.from(normalizeBytes([1, 2], "Data")), [1, 2]);
  assert.equal(normalizeBytes("abc", "Data").length, 3);
  assert.throws(() => normalizeBytes(null, "Data"), InvalidArgumentError);
  assert.throws(() => normalizeBytes({}, "Data"), InvalidArgumentError);
  assert.equal(empty.length, 0);
  assert.ok(encoded.length > 0);
});

test("prefix helpers cover tree and payload edge cases", () => {
  const support = new PrefixCodecSupport();
  const leaf = PrefixNode.leaf(65, 1);
  assert.equal(leaf.isLeaf(), true);
  const internal = PrefixNode.internal(leaf, PrefixNode.leaf(66, 1));
  assert.equal(internal.isLeaf(), false);
  const output = new ByteArrayBitOutputStream();
  support.encodePrefixPayload(output, new Uint8Array(0), null);
  assert.equal(output.size(), 0);
  assert.throws(() => support.encodePrefixPayload(output, new Uint8Array([65]), null), InvalidArgumentError);
  const root = PrefixCodecSupport.buildTreeFromFrequencies([1, 2, 3]);
  assert.ok(root !== null);
  assert.equal(PrefixCodecSupport.compare(leaf, PrefixNode.leaf(66, 1)) < 0, true);
  assert.equal(PrefixCodecSupport.compare(PrefixNode.leaf(65, 2), leaf) > 0, true);
  assert.equal(PrefixCodecSupport.buildTreeFromFrequencies([]), null);
  const single = PrefixCodecSupport.buildTreeFromFrequencies([0, 5]);
  const encoded = new ByteArrayBitOutputStream();
  support.encodePrefixPayload(encoded, new Uint8Array([1, 1]), single);
  const decoded = new ByteArrayBitOutputStream();
  support.decodePrefixPayload(new ByteArrayBitInputStream(encoded.toBytes()), decoded, 2);
  assert.deepEqual(Array.from(decoded.toBytes()), [1, 1]);
});

test("UnsignedInteger validation, serialization and helpers", () => {
  const value = new UnsignedInteger(5, 3);
  assert.equal(value.value(), 5);
  assert.equal(value.getSizeInBits(), 3);
  assert.equal(value.toString(), "5");
  assert.equal(value.hashCode(), 5);
  assert.equal(value.equals(5), true);
  assert.equal(value.equals(new UnsignedInteger(5, 3)), true);
  assert.equal(value.equals(6), false);
  const output = new ByteArrayBitOutputStream();
  value.writeTo(output);
  const read = new UnsignedInteger(3).readFrom(new ByteArrayBitInputStream(output.toBytes()));
  assert.equal(read.value(), 5);
  assert.throws(() => new UnsignedInteger(-1, 3), InvalidArgumentError);
  assert.throws(() => new UnsignedInteger(8, 3), InvalidArgumentError);
  assert.throws(() => new UnsignedInteger(1.5, 3), InvalidArgumentError);
  assert.throws(() => new UnsignedInteger(0, 54), InvalidArgumentError);
  assert.throws(() => new UnsignedInteger(0, -1), InvalidArgumentError);
  assert.equal(new UnsignedInteger([Bit.TRUE, Bit.FALSE], 2).value(), 2);
});

test("codec support helpers and factories", () => {
  assert.equal(checkedIntLength(5, "Test"), 5);
  assert.throws(() => checkedIntLength(null, "Test"), InvalidArgumentError);
  assert.throws(() => checkedIntLength(-1, "Test"), InvalidArgumentError);
  assert.throws(() => checkedIntLength(1.5, "Test"), InvalidArgumentError);
  assert.throws(() => checkedIntLength(2147483648, "Test"), InvalidArgumentError);
  assert.throws(() => readBytes(new MockIn(), -1), InvalidArgumentError);
  const output = new ByteArrayBitOutputStream();
  writeBytes(output, new Uint8Array([1, 2]));
  writeUnsigned(output, 5, 4);
  writeUnsignedLong(output, 3, 2);
  writeInt(output, -2);
  writeLittleEndian(output, 0x030201, 3);
  const input = new ByteArrayBitInputStream(output.toBytes());
  assert.deepEqual(Array.from(readBytes(input, 2)), [1, 2]);
  assert.equal(readUnsigned(input, 4), 5);
  assert.equal(readUnsignedLong(input, 2), 3);
  assert.equal(readInt(input), -2);
  assert.equal(readLittleEndian(input, 3), 0x030201);
  const out2 = new ByteArrayBitOutputStream();
  writeUnsigned(out2, 3, 32);
  const in2 = new ByteArrayBitInputStream(out2.toBytes());
  assert.equal(readUnsigned(in2, 32), 3);
  assert.throws(() => writeUnsignedLong(output, 4, 2), InvalidArgumentError);
  assert.throws(() => writeUnsignedLong(output, -1, 2), InvalidArgumentError);
  assert.throws(() => writeUnsignedLong(output, 1, 54), InvalidArgumentError);
  assert.throws(() => writeUnsignedLong(output, 1, -1), InvalidArgumentError);
  assert.throws(() => readUnsignedLong(input, -1), InvalidArgumentError);
  assert.throws(() => readUnsignedLong(input, 54), InvalidArgumentError);
  assert.throws(() => readLittleEndian(input, 7), InvalidArgumentError);
  assert.throws(() => writeLittleEndian(output, 1, -1), InvalidArgumentError);
  validateRange([1, 2], 0, 2);
  assert.throws(() => validateRange(null, 0, 0), InvalidArgumentError);
  assert.throws(() => validateRange([1], 1, 1), InvalidArgumentError);
  validateIndexRange(0, 1, 2, "data");
  assert.throws(() => validateIndexRange(2, 1, 2, "data"));
  assert.throws(() => writeBytes(null, new Uint8Array(0)));
});

class MockIn extends BitInputStream {
  readBit() { return Bit.FALSE; }
}
