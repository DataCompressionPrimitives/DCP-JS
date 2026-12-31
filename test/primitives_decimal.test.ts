// @ts-nocheck
﻿import test from "node:test";
import assert from "node:assert/strict";
import {
  Decimal,
  DecimalFormat,
  DecimalIntegral,
  IntegralDecimal,
  BigInteger,
  BigUnsignedInteger,
  BigDecimal,
  EntropyUtil,
  BitUtil,
  ZigZagUtil,
  javaRound,
  truncDiv,
  truncMod,
  isInteger,
  isSafeInteger,
  assertSafeInteger,
  toInt32,
  toUint32,
  uint32Hex,
  pow2,
  safeMultiply,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  InvalidArgumentError,
  Bit
} from "../dist/esm/index.js";

test("Decimal double, float and half formats round-trip", () => {
  for (const value of [0, -0, 1.5, -2.5, Math.PI, -123456.789]) {
    const decimal = new Decimal(value);
    assert.equal(decimal.getFormat(), DecimalFormat.IEEE_754_DOUBLE_64);
    const output = new ByteArrayBitOutputStream();
    decimal.writeTo(output);
    const decoded = new Decimal().readFrom(new ByteArrayBitInputStream(output.toBytes()));
    assert.equal(decoded.doubleValue(), decimal.doubleValue());
    assert.equal(decoded.equals(decimal.doubleValue()), true);
  }
  const nan = new Decimal(NaN);
  assert.equal(Number.isNaN(nan.doubleValue()), true);
  const inf = new Decimal(Infinity);
  assert.equal(inf.doubleValue(), Infinity);
  const floatIntegral = DecimalIntegral.fromFloat32(-1.5);
  assert.equal(floatIntegral.format, DecimalFormat.IEEE_754_FLOAT_32);
  const floatDecimal = new Decimal(floatIntegral);
  assert.equal(floatDecimal.doubleValue(), -1.5);
  const output = new ByteArrayBitOutputStream();
  floatDecimal.writeTo(output);
  const read = new Decimal(floatIntegral).readFrom(new ByteArrayBitInputStream(output.toBytes()));
  assert.equal(read.doubleValue(), -1.5);
  const half = new DecimalIntegral(false, 15, 512, DecimalFormat.IEEE_754_HALF_16);
  assert.equal(new IntegralDecimal(half).value(), 1.5);
  const bf = new DecimalIntegral(false, 127, 0, DecimalFormat.BFLOAT_16);
  assert.equal(new IntegralDecimal(bf).value(), 1);
  assert.match(DecimalFormat.IEEE_754_DOUBLE_64.toString(), /SignBits: 1/);
  assert.equal(new DecimalIntegral(false, 0, 0, DecimalFormat.IEEE_754_QUADRUPLE_128).equals(new DecimalIntegral(false, 0, 0, DecimalFormat.IEEE_754_QUADRUPLE_128)), true);
  assert.equal(new DecimalIntegral(false, 0, 0, DecimalFormat.IEEE_754_QUADRUPLE_128).equals(null), false);
  assert.throws(() => new Decimal("bad"), InvalidArgumentError);
  assert.throws(() => new Decimal(new DecimalIntegral(false, 0, 0, DecimalFormat.IEEE_754_QUADRUPLE_128)).doubleValue(), InvalidArgumentError);
});

test("BigUnsignedInteger and BigInteger serialize arbitrary widths", () => {
  const wide = new BigUnsignedInteger("18446744073709551615", 64);
  assert.equal(wide.value(), "18446744073709551615");
  assert.equal(wide.bitLength(), 64);
  assert.equal(wide.testBit(63), true);
  assert.equal(wide.getSizeInBits(), 64);
  const output = new ByteArrayBitOutputStream();
  wide.writeTo(output);
  const read = new BigUnsignedInteger(64).readFrom(new ByteArrayBitInputStream(output.toBytes()));
  assert.equal(read.value(), "18446744073709551615");
  assert.equal(read.equals(wide), true);
  assert.equal(wide.equals("18446744073709551615"), true);
  assert.equal(new BigUnsignedInteger(0, 8).equals(0), true);
  assert.throws(() => new BigUnsignedInteger(-1, 8), InvalidArgumentError);
  assert.throws(() => new BigUnsignedInteger("256", 8), InvalidArgumentError);
  assert.throws(() => new BigUnsignedInteger(1, -1), InvalidArgumentError);

  const signed = new BigInteger("-170141183460469231731687303715884105727", 128);
  assert.equal(signed.value(), "-170141183460469231731687303715884105727");
  assert.equal(signed.signum(), -1);
  assert.equal(signed.isNegativeValue(), true);
  const out2 = new ByteArrayBitOutputStream();
  signed.writeTo(out2);
  const read2 = new BigInteger(128).readFrom(new ByteArrayBitInputStream(out2.toBytes()));
  assert.equal(read2.value(), signed.value());
  const zero = new BigInteger(8);
  assert.equal(zero.value(), "0");
  assert.equal(zero.signum(), 0);
  assert.equal(new BigInteger(-5, 8).toNumber(), -5);
  assert.equal(new BigInteger("-127", 8).signum(), -1);
  assert.throws(() => new BigInteger("-129", 8), InvalidArgumentError);
  assert.throws(() => new BigInteger(0, 0), InvalidArgumentError);
  assert.equal(new BigInteger("5", 8).equals(5), true);
  assert.equal(new BigInteger("5", 8).equals(new BigInteger("5", 8)), true);
  assert.equal(new BigInteger("5", 8).equals(6), false);
  assert.equal(read2.equals("wrong"), false);
});


test("BigDecimal serialization, parsing and validation", () => {
  const decimal = new BigDecimal("123.45", 32, 8);
  assert.equal(decimal.toString(), "123.45");
  assert.equal(decimal.unscaledValue(), "12345");
  assert.equal(decimal.scale(), 2);
  assert.equal(decimal.getSizeInBits(), 40);
  assert.equal(decimal.value().toPlainString(), "123.45");
  assert.equal(decimal.value().toString(), "123.45");
  const output = new ByteArrayBitOutputStream();
  decimal.writeTo(output);
  const read = new BigDecimal(32, 8).readFrom(new ByteArrayBitInputStream(output.toBytes()));
  assert.equal(read.toString(), "123.45");
  assert.equal(read.equals(decimal), true);
  assert.equal(read.equals("123.45"), true);
  assert.equal(new BigDecimal("-0.001", 16, 8).toString(), "-0.001");
  assert.equal(new BigDecimal("1e-3", 16, 8).toString(), "0.001");
  assert.equal(new BigDecimal("1E3", 16, 8).toString(), "1000");
  assert.equal(new BigDecimal("-12.5", 16, 8).toString(), "-12.5");
  assert.equal(new BigDecimal(BigDecimal.fromParts("-125", 1, 16, 8)).toString(), "-12.5");
  assert.equal(new BigDecimal("1.25", 16, 8).value().unscaledValue(), "125");
  assert.equal(new BigDecimal("1.25", 16, 8).value().scale(), 2);
  assert.equal(new BigDecimal("1.25", 16, 8) instanceof BigDecimal, true);
  assert.equal(decimal.equals(null), false);
  assert.throws(() => new BigDecimal(0, 8), InvalidArgumentError);
  assert.throws(() => new BigDecimal("1", 0, 8), InvalidArgumentError);
  assert.throws(() => new BigDecimal("1", 8, 0), InvalidArgumentError);
  assert.throws(() => new BigDecimal("1.25", 2, 8), InvalidArgumentError);
  assert.throws(() => new BigDecimal("123.45", 16, 1), InvalidArgumentError);
  assert.throws(() => new BigDecimal("bad", 16, 8), InvalidArgumentError);
  assert.throws(() => new BigDecimal(null, 16, 8), InvalidArgumentError);
});

test("EntropyUtil, BitUtil, ZigZagUtil and numeric helpers", () => {
  assert.equal(EntropyUtil.findSizeOfDigitsToHold(0, 2), 1);
  assert.equal(EntropyUtil.findSizeOfDigitsToHold(255, 16), 2);
  assert.equal(EntropyUtil.findSizeOfBitsToHold(0), 0);
  assert.equal(EntropyUtil.findSizeOfBitsToHold(255), 8);
  assert.equal(EntropyUtil.findSizeOfBitsToHold(-128), 9);
  assert.equal(EntropyUtil.findSizeOfBitsToHoldWithComplement(5), 3);
  assert.equal(EntropyUtil.findMaximumValueRepresentible(8), 255);
  assert.equal(EntropyUtil.findMaximumValueRepresentibleBig(0), "0");
  assert.equal(EntropyUtil.findMaximumValueRepresentibleBig(8), "255");
  assert.throws(() => EntropyUtil.findSizeOfDigitsToHold(5, 1), InvalidArgumentError);
  assert.throws(() => EntropyUtil.findMaximumValueRepresentible(-1), InvalidArgumentError);
  assert.throws(() => EntropyUtil.findMaximumValueRepresentible(54), InvalidArgumentError);
  assert.throws(() => EntropyUtil.findMaximumValueRepresentibleBig(-1), InvalidArgumentError);

  const out = new ByteArrayBitOutputStream();
  BitUtil.writeBit(out, Bit.TRUE);
  BitUtil.writeUnsignedLong(out, 5, 3);
  const input = new ByteArrayBitInputStream(out.toBytes());
  assert.equal(BitUtil.readBit(input), Bit.TRUE);
  assert.equal(BitUtil.readUnsignedLong(input, 3), 5);
  BitUtil.validateWidth(4);
  assert.throws(() => BitUtil.validateWidth(-1), InvalidArgumentError);

  assert.equal(ZigZagUtil.zigzagEncode32(0), 0);
  assert.equal(ZigZagUtil.zigzagEncode32(-1), 1);
  assert.equal(ZigZagUtil.zigzagDecode32(1), -1);
  assert.equal(ZigZagUtil.zigzagEncode(3), 6);
  assert.equal(ZigZagUtil.zigzagEncode(-3), 5);
  assert.equal(ZigZagUtil.zigzagDecode(5), -3);
  assert.equal(ZigZagUtil.zigzagDecode(6), 3);
  assert.deepEqual(ZigZagUtil.zigzagOrder(2), [0, 1, 2, 3]);
  assert.deepEqual(ZigZagUtil.zigzagOrder(3).length, 9);
  assert.throws(() => ZigZagUtil.zigzagOrder(0), InvalidArgumentError);

  assert.equal(javaRound(1.5), 2);
  assert.equal(javaRound(-1.5), -1);
  assert.equal(javaRound(NaN), 0);
  assert.equal(truncDiv(-7, 2), -3);
  assert.equal(truncDiv(7, -2), -3);
  assert.equal(truncMod(-7, 2), -1);
  assert.throws(() => truncDiv(1, 0), InvalidArgumentError);
  assert.equal(isInteger(2), true);
  assert.equal(isInteger(2.5), false);
  assert.equal(isSafeInteger(9007199254740991), true);
  assert.equal(isSafeInteger(9007199254740992), false);
  assert.equal(assertSafeInteger(4, "x"), 4);
  assert.throws(() => assertSafeInteger(4.5, "x"), InvalidArgumentError);
  assert.equal(toInt32(4294967295), -1);
  assert.equal(toUint32(-1), 4294967295);
  assert.equal(uint32Hex(255), "000000ff");
  assert.equal(pow2(8), 256);
  assert.equal(safeMultiply(3, 4), 12);
  assert.throws(() => safeMultiply(9007199254740991, 2), InvalidArgumentError);
});
