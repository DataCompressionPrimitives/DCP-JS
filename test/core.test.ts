// @ts-nocheck
﻿import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import {
  Bit,
  BitBuffer,
  BitStreamMetrics,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  MockBitInputStream,
  MockBitOutputStream,
  ProgressiveHint,
  InvalidArgumentError,
  IndexOutOfBoundsError,
  InvalidStateError,
  VERSION
} from "../dist/esm/index.js";

test("version and Bit helpers", () => {
  assert.match(VERSION, /^\d+\.\d+\.\d+$/);
  assert.equal(Bit.valueOf(true), Bit.TRUE);
  assert.equal(Bit.valueOf("0"), Bit.FALSE);
  assert.equal(Bit.valueOf(1).value(), true);
  assert.equal(Bit.TRUE.intValue(), 1);
  assert.equal(Bit.FALSE.toString(), "0");
  assert.throws(() => Bit.valueOf(2), InvalidArgumentError);
  assert.throws(() => Bit.valueOf("x"), InvalidArgumentError);
});

test("BitBuffer basics and append", () => {
  const buffer = new BitBuffer("1011");
  assert.equal(buffer.getSizeInBits(), 4);
  assert.equal(buffer.getBit(0), Bit.TRUE);
  assert.equal(buffer.getBit(1), Bit.FALSE);
  buffer.setBit(1, Bit.TRUE);
  assert.equal(buffer.toString(), "1111");
  assert.throws(() => buffer.getBit(4), IndexOutOfBoundsError);
  assert.throws(() => buffer.setBit(-1, Bit.TRUE), IndexOutOfBoundsError);
  assert.equal(buffer.subBuffer(1, 3).toString(), "11");
  const extended = buffer.append(new BitBuffer("00"));
  assert.equal(extended.toString(), "111100");
  assert.equal(extended.append([Bit.TRUE, Bit.FALSE], 2).toString(), "11110010");
  assert.throws(() => new BitBuffer(0), InvalidArgumentError);
  assert.equal(buffer.iterator(1, 3).next().toString(), "1");
});

test("ByteArray streams: aligned, unaligned, flush, metrics", () => {
  const output = new ByteArrayBitOutputStream();
  output.writeBit(Bit.TRUE);
  output.writeByte(0xa5);
  output.writeBytes(new Uint8Array([0x01, 0x02]));
  assert.equal(output.size(), 3);
  const bytes = output.toBytes();
  assert.equal(output.size(), 4);
  assert.equal(bytes.length, 4);
  const check = new ByteArrayBitInputStream(bytes);
  assert.equal(check.readBit(), Bit.TRUE);
  assert.equal(check.readByte(), 0xa5);
  const payload = new Uint8Array(2);
  check.readBytes(payload);
  assert.deepEqual(Array.from(payload), [0x01, 0x02]);
  const metrics = output.metrics();
  assert.equal(metrics.getBytesWritten(), 0);
  assert.equal(metrics.getBitsWritten(), 1 + 8 + 16);

  const input = new ByteArrayBitInputStream(new Uint8Array([0xa5, 0x81, 0x02]));
  assert.equal(input.readByte(), 0xa5);
  const rest = new Uint8Array(2);
  input.readBytes(rest);
  assert.deepEqual(Array.from(rest), [0x81, 0x02]);
  assert.equal(input.available(), 0);
  assert.throws(() => input.readBit(), InvalidStateError);
  const unaligned = new ByteArrayBitInputStream(new Uint8Array([0xa5, 0x81, 0x02]));
  assert.equal(unaligned.readBit(), Bit.TRUE);
  assert.equal(unaligned.readByte(), 0x4b);
  const remaining = new Uint8Array(1);
  unaligned.readBytes(remaining);
  assert.equal(remaining[0], 0x02);
});

test("aligned byte fast paths and metrics", () => {
  const output = new ByteArrayBitOutputStream(1);
  output.writeBytes(new Uint8Array([1, 2, 3, 4]));
  assert.deepEqual(Array.from(output.toBytes()), [1, 2, 3, 4]);
  assert.equal(output.metrics().getBytesWritten(), 4);
  const input = new ByteArrayBitInputStream(new Uint8Array([1, 2, 3, 4]));
  assert.equal(input.readByte(), 1);
  assert.deepEqual(Array.from(input.readBits(8)).map((bit) => bit.intValue()), [0,0,0,0,0,0,1,0]);
  input.skipBits(8);
  assert.equal(input.readByte(), 4);
  assert.equal(input.metrics().getBitsRead(), 1 * 8 + 8 + 8 + 8);
});

test("Mock streams and BitStreamMetrics", () => {
  const output = new MockBitOutputStream();
  output.writeBits([Bit.TRUE, Bit.FALSE, Bit.TRUE]);
  output.flushBits();
  assert.equal(output.toString(), "10100000");
  const input = new MockBitInputStream("1010");
  assert.equal(input.readBit(), Bit.TRUE);
  assert.equal(input.readBits(3).map((b) => b.toString()).join(""), "010");
  const metrics = new BitStreamMetrics();
  metrics.recordBitRead();
  metrics.recordBitsRead(3);
  metrics.recordByteRead();
  metrics.recordBytesRead(2);
  metrics.recordBitWrite();
  metrics.recordBitsWritten(5);
  metrics.recordByteWrite();
  metrics.recordBytesWritten(2);
  metrics.recordFlush();
  assert.equal(metrics.toString(), "bitsRead=28 bitsWritten=30 bytesRead=3 bytesWritten=3 flushes=1");
  metrics.reset();
  assert.equal(metrics.getBitsRead(), 0);
});

test("ProgressiveHint", () => {
  const hint = new ProgressiveHint(10, 100, 2);
  assert.equal(hint.hasMaxBitsToRead(), true);
  assert.equal(hint.hasMaxQualityLayer(), true);
  assert.equal(hint.allowsQualityLayer(2), true);
  assert.equal(hint.allowsQualityLayer(3), false);
  assert.equal(hint.bitLimitReached(100), true);
  assert.equal(hint.remainingBits(40), 60);
  assert.equal(hint.remainingBits(120), 0);
  assert.equal(hint.equals(ProgressiveHint.withLimits(10, 100, 2)), true);
  assert.equal(hint.equals(new ProgressiveHint(10)), false);
  assert.equal(typeof hint.hashCode(), "number");
  assert.match(hint.toString(), /logicalUnitCount=10/);
  const unbounded = new ProgressiveHint(1);
  assert.equal(unbounded.remainingBits(99), -1);
  assert.equal(unbounded.allowsQualityLayer(100), true);
  assert.throws(() => new ProgressiveHint(-1), InvalidArgumentError);
  assert.throws(() => hint.allowsQualityLayer(-1), InvalidArgumentError);
  assert.throws(() => hint.bitLimitReached(-1), InvalidArgumentError);
  assert.equal(Object.isFrozen(hint), true);
});

test("CommonJS require and UMD browser global work", () => {
  const require = createRequire(import.meta.url);
  const cjs = require("../dist/cjs/index.js");
  assert.equal(cjs.Bit.TRUE.value(), true);
  assert.equal(cjs.VERSION, VERSION);

  const source = readFileSync(new URL("../dist/umd/dcp.js", import.meta.url), "utf8");
  const sandbox = { Uint8Array, Error, Object, Array, String, Number, Math };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  sandbox.window = sandbox;
  vm.runInNewContext(source, sandbox);
  assert.equal(typeof sandbox.DCP, "object");
  assert.equal(sandbox.DCP.Bit.TRUE.value(), true);
  const out = new sandbox.DCP.ByteArrayBitOutputStream();
  out.writeByte(0x5a);
  assert.deepEqual(Array.from(out.toBytes()), [0x5a]);
});
