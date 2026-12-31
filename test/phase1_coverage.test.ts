// @ts-nocheck
﻿import test from "node:test";
import assert from "node:assert/strict";
import {
  Bit,
  BitUtil,
  ZigZagUtil,
  EntropyUtil,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  MockBitInputStream,
  writeSigned,
  readSigned,
  validateFixedWidth,
  writeFixedWidth,
  readFixedWidth,
  writeFixedWidthValues,
  readFixedWidthValues,
  writeDouble,
  readDouble,
  writeDoubles,
  readDoubles,
  writeUnsigned,
  readUnsigned,
  writeBytes,
  readBytes,
  BigUnsignedInteger,
  BigInteger,
  BigDecimal,
  Decimal,
  DecimalIntegral,
  DecimalFormat,
  IntegralDecimal,
  parseUnsignedDecimalBits,
  bitsToUnsignedDecimal,
  bitLengthOfBits,
  InvalidArgumentError
} from "../dist/esm/index.js";

test("BitUtil and ZigZagUtil public methods", () => {
  assert.ok(new BitUtil() instanceof BitUtil);
  assert.ok(new ZigZagUtil() instanceof ZigZagUtil);
  const out = new ByteArrayBitOutputStream();
  BitUtil.writeBit(out, Bit.FALSE);
  BitUtil.writeUnsignedLong(out, 7, 3);
  const input = new ByteArrayBitInputStream(out.toBytes());
  assert.equal(BitUtil.readBit(input), Bit.FALSE);
  assert.equal(BitUtil.readUnsignedLong(input, 3), 7);
  BitUtil.validateWidth(0);
  assert.throws(() => BitUtil.validateWidth(-1), InvalidArgumentError);
  assert.equal(ZigZagUtil.zigzagEncode32(-2147483648), -1);
  assert.equal(ZigZagUtil.zigzagDecode32(-1), -2147483648);
  assert.equal(ZigZagUtil.zigzagEncode32(5), 10);
  assert.equal(ZigZagUtil.zigzagDecode32(10), 5);
  assert.equal(ZigZagUtil.zigzagEncode(0), 0);
  assert.equal(ZigZagUtil.zigzagDecode(0), 0);
  assert.deepEqual(ZigZagUtil.zigzagOrder(1), [0]);
  assert.throws(() => ZigZagUtil.zigzagOrder(-1), InvalidArgumentError);
});

test("BitStreamCodecSupport signed, fixed-width and double helpers", () => {
  const out = new ByteArrayBitOutputStream();
  writeSigned(out, -5, 8);
  writeSigned(out, 5, 8);
  writeFixedWidth(out, 5, 4);
  writeFixedWidthValues(out, [1, 2, 3], 1, 2, 4);
  writeSigned(out, 1234567890123, 54);
  writeFixedWidth(out, 7, 60);
  writeDouble(out, 1.5);
  writeDoubles(out, [1.5, -2.5]);
  writeUnsigned(out, 3, 32);
  writeBytes(out, new Uint8Array([9, 8]));
  const input = new ByteArrayBitInputStream(out.toBytes());
  assert.equal(readSigned(input, 8), -5);
  assert.equal(readSigned(input, 8), 5);
  assert.equal(readFixedWidth(input, 4), 5);
  assert.deepEqual(readFixedWidthValues(input, 2, 4), [2, 3]);
  assert.equal(readSigned(input, 54), 1234567890123);
  assert.equal(readFixedWidth(input, 60), 7);
  assert.equal(readDouble(input), 1.5);
  assert.deepEqual(readDoubles(input), [1.5, -2.5]);
  assert.equal(readUnsigned(input, 32), 3);
  assert.deepEqual(Array.from(readBytes(input, 2)), [9, 8]);
  assert.throws(() => validateFixedWidth(-1), InvalidArgumentError);
  assert.throws(() => validateFixedWidth(65), InvalidArgumentError);
  assert.throws(() => validateFixedWidth(1.5), InvalidArgumentError);
  assert.throws(() => readFixedWidthValues(input, -1, 4), InvalidArgumentError);
  assert.throws(() => writeFixedWidthValues(out, [1], 0, 2, 4), InvalidArgumentError);
  assert.throws(() => writeDoubles(out, null), InvalidArgumentError);
  assert.throws(() => writeSigned(null, 1, 8));
  assert.throws(() => readSigned(null, 8));
});

test("Big integer helpers and extra branches", () => {
  assert.deepEqual(parseUnsignedDecimalBits("0"), []);
  assert.equal(bitsToUnsignedDecimal([]), "0");
  assert.equal(bitLengthOfBits(parseUnsignedDecimalBits("255")), 8);
  const zero = new BigUnsignedInteger(8);
  assert.equal(zero.value(), "0");
  assert.equal(zero.bitLength(), 0);
  assert.equal(zero.testBit(-1), false);
  assert.equal(zero.equals("0"), true);
  assert.equal(zero.toNumber(), 0);
  const small = new BigUnsignedInteger(5, 8);
  const out = new ByteArrayBitOutputStream();
  small.writeTo(out);
  assert.equal(new BigUnsignedInteger(8).readFrom(new ByteArrayBitInputStream(out.toBytes())).value(), "5");
  const fromBits = BigUnsignedInteger.fromBits([1, 1], 2);
  assert.equal(fromBits.value(), "3");
  assert.equal(Object.prototype.toString.call(fromBits), "[object Object]");
  assert.throws(() => new BigUnsignedInteger(0, 1.5), InvalidArgumentError);
  assert.throws(() => new BigUnsignedInteger(1, 0), InvalidArgumentError);
  assert.throws(() => new BigUnsignedInteger(9007199254740992, 8), InvalidArgumentError);
  assert.throws(() => new BigUnsignedInteger("-1", 8), InvalidArgumentError);
  assert.throws(() => new BigUnsignedInteger("abc", 8), InvalidArgumentError);
  assert.throws(() => new BigUnsignedInteger("5").toNumber(), InvalidArgumentError);
  assert.equal(new BigUnsignedInteger("1", 8).equals({}), false);
  assert.throws(() => BigUnsignedInteger.fromBits([1, 1], 1), InvalidArgumentError);

  const bzero = new BigInteger(8);
  assert.equal(bzero.value(), "0");
  assert.equal(bzero.isNegativeValue(), false);
  assert.equal(bzero.toNumber(), 0);
  assert.equal(bzero.signum(), 0);
  const b = new BigInteger(BigUnsignedInteger.fromBits([1, 1], 2), 8);
  assert.equal(b.value(), "3");
  assert.equal(b.getSizeInBits(), 8);
  assert.equal(b.abs().value(), "3");
  const negZero = new BigInteger("-0", 8);
  assert.equal(negZero.value(), "0");
  assert.equal(negZero.signum(), 0);
  assert.equal(new BigInteger("0", 8).equals("0"), true);
  assert.throws(() => new BigInteger(1.5, 8), InvalidArgumentError);
  assert.throws(() => new BigInteger("abc", 8), InvalidArgumentError);
  assert.throws(() => new BigInteger("1", 1), InvalidArgumentError);
  assert.throws(() => new BigInteger("1.5", 8), InvalidArgumentError);
  assert.throws(() => new BigInteger(true, 8), InvalidArgumentError);
  const huge = new BigInteger("9223372036854775807", 64);
  assert.throws(() => huge.toNumber(), InvalidArgumentError);
});

test("BigDecimal and Decimal extra branches", () => {
  assert.equal(new BigDecimal("+12.50", 16, 8).toString(), "12.50");
  assert.equal(new BigDecimal(".5", 16, 8).toString(), "0.5");
  assert.equal(new BigDecimal("0.0", 16, 8).toString(), "0.0");
  assert.equal(new BigDecimal("1e2", 16, 8).toString(), "100");
  assert.equal(new BigDecimal("1E-2", 16, 8).toString(), "0.01");
  assert.throws(() => new BigDecimal("16", 4, 8), InvalidArgumentError);
  assert.throws(() => new BigDecimal("0.1", 8, 1), InvalidArgumentError);
  const copy = new BigDecimal(new BigDecimal("1.25", 16, 8));
  assert.equal(copy.toString(), "1.25");
  assert.equal(copy.getValueBits(), 16);
  assert.equal(copy.getScaleBits(), 8);
  assert.equal(copy.unscaledValue(), "125");
  assert.equal(copy.scale(), 2);

  const raw = DecimalIntegral.fromRawLong(0x3ff8000000000000, DecimalFormat.IEEE_754_DOUBLE_64);
  assert.equal(raw.isNegative, false);
  assert.equal(raw.exponentValue, 1023);
  assert.equal(IntegralDecimal.getDoubleValue(raw), 1.5);
  const floatRaw = DecimalIntegral.fromRawLong(0x3fc00000, DecimalFormat.IEEE_754_FLOAT_32);
  assert.equal(IntegralDecimal.getFloatValue(floatRaw), 1.5);
  const half = new DecimalIntegral(true, 31, 0, DecimalFormat.IEEE_754_HALF_16);
  assert.equal(new IntegralDecimal(half).value(), -Infinity);
  const half2 = new DecimalIntegral(true, 0, 0, DecimalFormat.IEEE_754_HALF_16);
  assert.equal(new IntegralDecimal(half2).value(), -0);
  const bf = new DecimalIntegral(true, 0, 0, DecimalFormat.BFLOAT_16);
  assert.equal(new IntegralDecimal(bf).value(), -0);
  const bf2 = new DecimalIntegral(false, 255, 0, DecimalFormat.BFLOAT_16);
  assert.equal(new IntegralDecimal(bf2).value(), Infinity);
  assert.equal(new IntegralDecimal().value(), 0);
  assert.equal(new IntegralDecimal().equals(0), true);
  assert.equal(new IntegralDecimal().toString(), "0");
  assert.equal(new DecimalIntegral().format, DecimalFormat.IEEE_754_DOUBLE_64);
  assert.equal(new DecimalIntegral(false, 0, "0", DecimalFormat.IEEE_754_QUADRUPLE_128).equals(new DecimalIntegral(false, 0, "0", DecimalFormat.IEEE_754_QUADRUPLE_128)), true);
  assert.equal(new DecimalIntegral(false, 0, "0", DecimalFormat.IEEE_754_QUADRUPLE_128).equals(1), false);
  const quad = new Decimal(new DecimalIntegral(false, 0, 0, DecimalFormat.IEEE_754_QUADRUPLE_128));
  const qout = new ByteArrayBitOutputStream();
  quad.writeTo(qout);
  const qread = new Decimal(new DecimalIntegral(false, 0, 0, DecimalFormat.IEEE_754_QUADRUPLE_128)).readFrom(new ByteArrayBitInputStream(qout.toBytes()));
  assert.equal(qread.getFormat(), DecimalFormat.IEEE_754_QUADRUPLE_128);
  const fp = new Decimal(DecimalIntegral.fromFloat32(2.5));
  assert.equal(fp.doubleValue(), 2.5);
  assert.equal(new DecimalIntegral(false, 0, 0, DecimalFormat.IEEE_754_OCTUPLE_256).format.mantissaBits, 236);
  assert.equal(new Decimal(DecimalIntegral.fromFloat32(1)).doubleValue(), 1);
  assert.throws(() => new Decimal(new DecimalIntegral(false, 0, 0, DecimalFormat.IEEE_754_OCTUPLE_256)).doubleValue(), InvalidArgumentError);
});
