// @ts-nocheck
﻿import test from "node:test";
import assert from "node:assert/strict";
import {
  Bit,
  BitBuffer,
  BitInputStream,
  BitOutputStream,
  BitStreamMetrics,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  MockBitInputStream,
  MockBitOutputStream,
  ProgressiveHint,
  UnsignedInteger,
  PrefixNode,
  PrefixCodecSupport,
  DCPError,
  InvalidArgumentError,
  IndexOutOfBoundsError,
  InvalidStateError,
  invalidArgument,
  indexOutOfBounds,
  invalidState
} from "../dist/esm/index.js";

test("error helpers and formatting", () => {
  assert.equal(new DCPError("boom", "CODE").code, "CODE");
  assert.equal(new InvalidArgumentError("bad").toString(), "InvalidArgumentError: bad");
  assert.equal(new IndexOutOfBoundsError("out").name, "IndexOutOfBoundsError");
  assert.equal(new InvalidStateError("state").name, "InvalidStateError");
  assert.equal(invalidArgument("value %s and %d", "x", 2).message, "value x and 2");
  assert.equal(indexOutOfBounds("range %d").message, "range %d");
  assert.equal(indexOutOfBounds("range %d", 3).message, "range 3");
  assert.equal(invalidState("state %s %s", "a").message, "state a %s");
  assert.equal(new InvalidArgumentError("x") instanceof DCPError, true);
  assert.equal(new InvalidArgumentError("x") instanceof Error, true);
});

test("ProgressiveHint validation and option factory", () => {
  assert.equal(Bit.fromBoolean(true), Bit.TRUE);
  assert.equal(Bit.TRUE.i(), 1);
  assert.equal(Bit.valueOf(0), Bit.FALSE);
  assert.equal(Bit.valueOf("1"), Bit.TRUE);
  const hint = ProgressiveHint.fromOptions(4, { maxBitsToRead: 12, maxQualityLayer: 1 });
  assert.equal(hint.logicalUnitCount, 4);
  assert.equal(hint.maxBitsToRead, 12);
  assert.equal(hint.maxQualityLayer, 1);
  const defaults = ProgressiveHint.fromOptions(3);
  assert.equal(defaults.hasMaxBitsToRead(), false);
  assert.equal(defaults.hasMaxQualityLayer(), false);
  assert.throws(() => ProgressiveHint.fromOptions(3, { maxBitsToRead: -2 }), InvalidArgumentError);
  assert.throws(() => ProgressiveHint.fromOptions(3, { maxQualityLayer: -2 }), InvalidArgumentError);
  assert.throws(() => new ProgressiveHint(1, 1.5), InvalidArgumentError);
  assert.throws(() => new ProgressiveHint(1, 1, 1.5), InvalidArgumentError);
  assert.throws(() => new ProgressiveHint(1.5), InvalidArgumentError);
  assert.equal(new ProgressiveHint(1, null, null).maxBitsToRead, -1);
});

test("BitBuffer edge branches", () => {
  const zero = new BitBuffer(2);
  assert.equal(zero.toString(), "00");
  assert.equal(zero.getSizeInSegments(), 1);
  assert.equal(new BitBuffer([Bit.TRUE, Bit.FALSE]).toString(), "10");
  const three = new BitBuffer("101");
  assert.throws(() => three.subBuffer(-1), IndexOutOfBoundsError);
  assert.throws(() => three.subBuffer(0, 4), IndexOutOfBoundsError);
  assert.throws(() => three.iterator(-1), IndexOutOfBoundsError);
  assert.throws(() => three.iterator(0, 4), IndexOutOfBoundsError);
  assert.throws(() => three.setBit(3, Bit.TRUE), IndexOutOfBoundsError);
  assert.deepEqual(three.toArray().map((bit) => bit.toString()), ["1", "0", "1"]);
  const appended = three.append([Bit.TRUE], 1);
  assert.equal(appended.toString(), "1011");
  assert.equal(three.append(three).toString(), "101101");
  const iter = three.iterator();
  assert.equal(iter.hasNext(), true);
  assert.equal(iter.next().toString(), "1");
  assert.equal(new BitBuffer("1").append([], 0).toString(), "1");
  assert.throws(() => new BitBuffer([]), InvalidArgumentError);
  assert.throws(() => new BitBuffer(""), InvalidArgumentError);
});

class CollectBitOutput extends BitOutputStream {
  bits = [];
  writeBit(bit) { this.bits.push(bit.toString()); }
  flushBits() { this.flushed = (this.flushed || 0) + 1; }
}

class FixedBitInput extends BitInputStream {
  constructor(bits) { super(); this.bits = bits; this.index = 0; }
  readBit() { return this.bits[this.index++] || Bit.FALSE; }
}

test("abstract stream defaults and range errors", () => {
  const input = new FixedBitInput([Bit.TRUE, Bit.FALSE, Bit.TRUE, Bit.FALSE, Bit.TRUE, Bit.FALSE, Bit.TRUE, Bit.FALSE]);
  assert.equal(input.readByte(), 0xaa);
  input.skipBits(0);
  assert.equal(input.metrics(), BitStreamMetrics.EMPTY);
  assert.throws(() => input.readBytes(new Uint8Array(1), 1, 1), IndexOutOfBoundsError);
  const output = new CollectBitOutput();
  output.writeByte(0x0f);
  assert.equal(output.bits.join(""), "00001111");
  output.writeBytes(new Uint8Array([1, 2]));
  assert.equal(output.bits.length, 24);
  output.writeBits([Bit.TRUE, Bit.FALSE]);
  output.close();
  assert.equal(output.flushed, 1);
  assert.throws(() => output.writeBytes(new Uint8Array(1), -1, 1), IndexOutOfBoundsError);
  assert.throws(() => output.writeBytes(new Uint8Array(1), 0, 2), IndexOutOfBoundsError);
});

test("byte-array stream validation and edge paths", () => {
  assert.throws(() => new ByteArrayBitInputStream(null), InvalidArgumentError);
  assert.throws(() => new ByteArrayBitInputStream(new Uint8Array(1), -1), IndexOutOfBoundsError);
  assert.throws(() => new ByteArrayBitInputStream(new Uint8Array(1), 0, 2), IndexOutOfBoundsError);
  const empty = new ByteArrayBitInputStream(new Uint8Array(0));
  assert.throws(() => empty.readByte(), InvalidStateError);
  const input = new ByteArrayBitInputStream(new Uint8Array([0xff, 0x00]));
  assert.equal(input.readBits(1)[0], Bit.TRUE);
  assert.throws(() => input.readBytes(new Uint8Array(2), 0, 2), InvalidStateError);
  assert.throws(() => input.readBytes(new Uint8Array(2), 2, 1), IndexOutOfBoundsError);
  const out = new ByteArrayBitOutputStream(0);
  out.writeBit(Bit.TRUE);
  assert.equal(out.toBytes()[0], 0x80);
  out.flushBits();
  out.flushBits();
  assert.equal(out.metrics().getFlushes(), 3);
  assert.throws(() => out.writeBytes(null), TypeError);
  assert.throws(() => out.writeBytes(new Uint8Array(1), 0, 2), IndexOutOfBoundsError);
  assert.equal(new ByteArrayBitOutputStream().size(), 0);
});

test("mock streams and UnsignedInteger validation", () => {
  assert.throws(() => new MockBitInputStream(null), InvalidArgumentError);
  const mockIn = new MockBitInputStream("01");
  assert.equal(mockIn.toString(), "01");
  assert.equal(mockIn.readBits(2).map((bit) => bit.toString()).join(""), "01");
  const mockOut = new MockBitOutputStream(1);
  mockOut.writeByte(0xff);
  mockOut.flushBits();
  assert.equal(mockOut.length(), 8);
  assert.equal(mockOut.toBitString(), "11111111");
  assert.equal(new UnsignedInteger(0).value(), 0);
  assert.equal(new UnsignedInteger(1, 53).value(), 1);
  assert.equal(new UnsignedInteger(new ArrayLikeBits([]), 0).value(), 0);
  assert.throws(() => new UnsignedInteger(1, 54), InvalidArgumentError);
  assert.throws(() => new UnsignedInteger(new ArrayLikeBits([]), 54), InvalidArgumentError);
  assert.throws(() => new UnsignedInteger(1.5, 4), InvalidArgumentError);
  const wide = new UnsignedInteger(Number.MAX_SAFE_INTEGER, 53);
  assert.equal(wide.toBits().length, 53);
});

class ArrayLikeBits {
  constructor(values) { this.values = values; this.length = values.length; }
  get(i) { return this.values[i]; }
}

test("prefix tree depth and range guards", () => {
  const support = new PrefixCodecSupport();
  const out = new ByteArrayBitOutputStream();
  const badLeaf = new PrefixNode(-1, 1, -1, null, null);
  assert.throws(() => support.encodePrefixPayload(out, new Uint8Array([0]), badLeaf), InvalidArgumentError);
  const root = PrefixNode.leaf(0, 1);
  assert.throws(() => support.encodePrefixPayload(out, new Uint8Array([1]), root), InvalidArgumentError);
  let deep = PrefixNode.leaf(0, 1);
  for (let index = 0; index < 257; index++) deep = PrefixNode.internal(deep, PrefixNode.leaf(1, 1));
  assert.throws(() => support.encodePrefixPayload(new ByteArrayBitOutputStream(), new Uint8Array([0]), deep), InvalidArgumentError);
  const deepBits = "1".repeat(257);
  assert.throws(() => support.decodePrefixPayload(new MockBitInputStream(deepBits), new ByteArrayBitOutputStream(), 1), InvalidArgumentError);
});
