// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";
import {
  Bit,
  BitBuffer,
  BitStreamMetrics,
  BitInputStream,
  BitOutputStream,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  MockBitInputStream,
  MockBitOutputStream,
  ProgressiveHint,
  UnsignedInteger,
  PrefixCodecSupport,
  PrefixNode,
  DCPBoolean,
  Integer,
  VarUnsignedInteger,
  Base128Varint,
  UnaryInteger,
  CommaInteger,
  EliasDeltaInteger,
  EliasGammaInteger,
  EliasOmegaInteger,
  GolombInteger,
  GammaGolombInteger,
  RiceInteger,
  ExponentialGolombInteger,
  FibonacciInteger,
  EvenRodehInteger,
  LevensteinInteger,
  TabooInteger,
  EscapeInteger,
  StartStopInteger,
  AdaptiveRiceInteger,
  GolombUtil,
  BigUnsignedInteger,
  BigInteger,
  BigDecimal,
  Decimal,
  DecimalFormat,
  DecimalIntegral,
  IntegralDecimal,
  EntropyUtil,
  javaRound,
  truncDiv,
  truncMod,
  InvalidArgumentError,
  InvalidStateError,
  IndexOutOfBoundsError,
  readUnsignedLong,
  writeUnsignedLong,
  writeUnsigned,
  readUnsigned,
  writeLittleEndian,
  readLittleEndian,
  writeSigned,
  readSigned,
  writeInt,
  readDoubles,
  writeFixedWidth,
  readFixedWidth
} from "../dist/esm/index.js";
import {
  MAX_SAFE_INTEGER_VALUE,
  MAX_SAFE_PLUS_ONE,
  isSafeIntegerValue,
  requireNonNegativeSafeInteger,
  divModSafe,
  checkedAddSafe,
  readUnsignedBits,
  writeUnsignedBits
} from "../dist/esm/primitives/golomb_util.js";

const MAX = MAX_SAFE_INTEGER_VALUE;

function writeBits(value) {
  const out = new MockBitOutputStream();
  value.writeTo(out);
  return out.toString();
}

function readFromBits(reader, bitString) {
  return reader.readFrom(new MockBitInputStream(bitString));
}

function gammaCode(value) {
  const shifted = value + 1;
  const binary = shifted.toString(2);
  return "0".repeat(binary.length - 1) + binary;
}

class CollectOutput extends BitOutputStream {
  writeBit(_bit) {}
  flushBits() {}
}

class ZeroInput extends BitInputStream {
  readBit() { return Bit.FALSE; }
}

test("Phase1Extra: ProgressiveHint remainingBits and equals branches", () => {
  const hint = new ProgressiveHint(4, 10, 2);
  assert.throws(() => hint.remainingBits(-1), InvalidArgumentError);
  assert.equal(hint.remainingBits(3), 7);
  assert.equal(new ProgressiveHint(4).remainingBits(3), -1);
  assert.equal(hint.equals(hint), true);
  assert.equal(hint.equals(new ProgressiveHint(4, 10, 2)), true);
  assert.equal(hint.equals({}), false);
  assert.equal(hint.equals(new ProgressiveHint(4, 10, 1)), false);
});

test("Phase1Extra: BitBuffer fromBits and bit stream support validation", () => {
  const fromBits = BitBuffer.fromBits([Bit.TRUE, Bit.FALSE], 2);
  assert.equal(fromBits.toString(), "10");
  assert.equal(fromBits.getSizeInBits(), 2);

  assert.throws(() => readUnsignedLong(null, 8), InvalidArgumentError);
  assert.throws(() => writeUnsignedLong(null, 1, 8), InvalidArgumentError);
  assert.throws(() => writeUnsigned(new MockBitOutputStream(), 1, 64), InvalidArgumentError);
  assert.equal(readUnsigned(new MockBitInputStream("0001"), 4), 1);
  assert.throws(() => readUnsigned(new MockBitInputStream("0001"), 64), InvalidArgumentError);
  assert.throws(() => readLittleEndian(null, 1), InvalidArgumentError);
  assert.throws(() => writeLittleEndian(null, 1, 1), InvalidArgumentError);

  const signedOut = new MockBitOutputStream();
  writeSigned(signedOut, 1, 55);
  assert.equal(readSigned(new MockBitInputStream(signedOut.toString()), 55), 1);

  const bigBits = new MockBitOutputStream();
  writeSigned(bigBits, -1, 55);
  assert.equal(readSigned(new MockBitInputStream(bigBits.toString()), 55), -1);

  const negCount = new ByteArrayBitOutputStream();
  writeInt(negCount, -1);
  negCount.flushBits();
  assert.throws(() => readDoubles(new ByteArrayBitInputStream(negCount.toByteArray())), InvalidArgumentError);

  const wideOut = new MockBitOutputStream();
  writeFixedWidth(wideOut, 1, 60);
  assert.equal(readFixedWidth(new MockBitInputStream(wideOut.toString()), 60), 1);
});

test("Phase1Extra: stream defaults and byte-array growth", () => {
  const zeroIn = new ZeroInput();
  const dst = new Uint8Array(2);
  zeroIn.readBytes(dst);
  assert.deepEqual(Array.from(dst), [0, 0]);
  const collect = new CollectOutput();
  assert.equal(collect.metrics(), BitStreamMetrics.EMPTY);

  const metrics = new BitStreamMetrics();
  metrics.recordByteRead();
  metrics.recordBytesRead(2);
  assert.equal(metrics.getBytesRead(), 3);

  const input = new ByteArrayBitInputStream(new Uint8Array([1]));
  assert.throws(() => input.readBytes(new Uint8Array(2)), InvalidStateError);

  const growing = new ByteArrayBitOutputStream(1);
  growing.writeByte(0x11);
  growing.writeByte(0x22);
  assert.deepEqual(Array.from(growing.toBytes()), [0x11, 0x22]);
});

test("Phase1Extra: prefix codec compare equality branch", () => {
  assert.equal(PrefixCodecSupport.compare(PrefixNode.leaf(1, 2), PrefixNode.leaf(1, 2)), 0);
  assert.equal(PrefixCodecSupport.compare(PrefixNode.leaf(1, 2), PrefixNode.leaf(0, 2)), 1);
});

test("Phase1Extra: EntropyUtil constructor and numeric edge branches", () => {
  const util = new EntropyUtil();
  assert.ok(util instanceof EntropyUtil);
  assert.equal(EntropyUtil.findSizeOfDigitsToHold(0, 2), 1);
  assert.equal(javaRound(4503599627370496), 4503599627370496);
  assert.equal(javaRound(-4503599627370496), -4503599627370496);
  assert.equal(javaRound(NaN), 0);
  assert.equal(truncDiv(-7, 2), -3);
  assert.equal(truncDiv(7, -2), -3);
  assert.equal(truncDiv(7, 2), 3);
  assert.equal(truncMod(-7, 2), -1);
});

test("Phase1Extra: Golomb utilities validation and wrappers", () => {
  const util = new GolombUtil();
  assert.ok(util instanceof GolombUtil);

  assert.equal(isSafeIntegerValue(5), true);
  assert.equal(isSafeIntegerValue(-MAX), true);
  assert.equal(isSafeIntegerValue("5"), false);
  assert.equal(isSafeIntegerValue(NaN), false);
  assert.equal(isSafeIntegerValue(Infinity), false);
  assert.equal(isSafeIntegerValue(-Infinity), false);
  assert.equal(isSafeIntegerValue(1.5), false);
  assert.equal(isSafeIntegerValue(MAX_SAFE_PLUS_ONE), false);
  assert.equal(isSafeIntegerValue(-MAX_SAFE_PLUS_ONE), false);

  assert.throws(() => requireNonNegativeSafeInteger(1.5), InvalidArgumentError);
  assert.throws(() => requireNonNegativeSafeInteger(NaN), InvalidArgumentError);
  assert.throws(() => requireNonNegativeSafeInteger(MAX_SAFE_PLUS_ONE), InvalidArgumentError);
  assert.throws(() => divModSafe(5, 0), InvalidArgumentError);
  assert.throws(() => checkedAddSafe(MAX, 1), InvalidArgumentError);
  assert.equal(
    (() => {
      try {
        checkedAddSafe(MAX, 1, "custom overflow");
        return "";
      } catch (error) {
        return error.message;
      }
    })(),
    "custom overflow"
  );

  assert.throws(() => readUnsignedBits(null, 8), InvalidArgumentError);
  assert.throws(() => readUnsignedBits(new MockBitInputStream("0"), -1), InvalidArgumentError);
  assert.throws(() => readUnsignedBits(new MockBitInputStream("0"), 1.5), InvalidArgumentError);
  assert.throws(() => readUnsignedBits(new MockBitInputStream("1".repeat(54)), 54), InvalidArgumentError);
  assert.throws(
    () => readUnsignedBits(new MockBitInputStream("1" + "0".repeat(52) + "1"), 54),
    InvalidArgumentError
  );
  assert.equal(
    readUnsignedBits(new MockBitInputStream("1" + "0".repeat(53)), 54, true),
    MAX_SAFE_PLUS_ONE
  );
  assert.throws(
    () => readUnsignedBits(new MockBitInputStream("1" + "0".repeat(53)), 54),
    InvalidArgumentError
  );

  assert.throws(() => writeUnsignedBits(null, 1, 8), InvalidArgumentError);
  assert.throws(() => writeUnsignedBits(new MockBitOutputStream(), 1, -1), InvalidArgumentError);
  assert.throws(() => writeUnsignedBits(new MockBitOutputStream(), 1.5, 8), InvalidArgumentError);
  assert.throws(() => writeUnsignedBits(new MockBitOutputStream(), -1, 8), InvalidArgumentError);
  assert.throws(() => writeUnsignedBits(new MockBitOutputStream(), MAX_SAFE_PLUS_ONE + 2, 54), InvalidArgumentError);
  const wideOut = new MockBitOutputStream();
  writeUnsignedBits(wideOut, MAX_SAFE_PLUS_ONE, 54);
  writeUnsignedBits(wideOut, 0, 1025);
  assert.ok(wideOut.length() >= 1025);

  const out = new MockBitOutputStream();
  GolombUtil.writeTruncatedBinary(out, 1, 3);
  assert.equal(out.toString().length, GolombUtil.truncatedBinarySizeInBits(1, 3));
  assert.equal(GolombUtil.readTruncatedBinary(new MockBitInputStream(out.toString()), 3), 1);
  const gammaOut = new MockBitOutputStream();
  GolombUtil.writeGammaWithRawRemainder(gammaOut, 5, 3);
  assert.ok(gammaOut.toString().length > 0);
});

test("Phase1Extra: adaptive rice read validation branches", () => {
  const zeroParam = readFromBits(new AdaptiveRiceInteger(0), "1");
  assert.equal(zeroParam.value(), 0);
  const highParam = readFromBits(new AdaptiveRiceInteger(0, 53), "1" + "0".repeat(52) + "1");
  assert.equal(highParam.value(), 1);
  assert.throws(
    () => readFromBits(new AdaptiveRiceInteger(0, 53), "010" + "0".repeat(53)),
    InvalidArgumentError
  );
  const quotient = 4503599627370496;
  assert.throws(
    () => readFromBits(new AdaptiveRiceInteger(0, 52), gammaCode(quotient) + "0".repeat(52)),
    InvalidArgumentError
  );
});

test("Phase1Extra: base128 varint read and signed validation branches", () => {
  const overflow = new ByteArrayBitInputStream(new Uint8Array([...Array(9).fill(0x80), 0x02]));
  assert.throws(() => Base128Varint.readUnsigned(overflow), InvalidArgumentError);
  const unsafe = new ByteArrayBitInputStream(new Uint8Array([...Array(9).fill(0x80), 0x01]));
  assert.throws(() => Base128Varint.readUnsigned(unsafe), InvalidArgumentError);

  assert.throws(() => Base128Varint.writeSigned(new MockBitOutputStream(), NaN), InvalidArgumentError);
  assert.throws(() => Base128Varint.writeSigned(new MockBitOutputStream(), 1.5), InvalidArgumentError);
  assert.throws(() => Base128Varint.ofSigned(NaN), InvalidArgumentError);

  const unsignedOut = new MockBitOutputStream();
  Base128Varint.writeUnsigned(unsignedOut, 300);
  const unsignedDecoded = Base128Varint.ofUnsigned(0).readFrom(new MockBitInputStream(unsignedOut.toString()));
  assert.equal(unsignedDecoded.value(), 300);
  assert.equal(unsignedDecoded.isSigned(), false);

  const signedOut = new MockBitOutputStream();
  Base128Varint.writeSigned(signedOut, -5);
  const signedDecoded = Base128Varint.ofSigned(0).readFrom(new MockBitInputStream(signedOut.toString()));
  assert.equal(signedDecoded.value(), -5);
  assert.equal(signedDecoded.isSigned(), true);
});

test("Phase1Extra: comma integer validation and large chunk reads", () => {
  assert.throws(() => CommaInteger.sizeInBitsForValue(MAX, 1), InvalidArgumentError);
  assert.equal(readFromBits(new CommaInteger(0, 1), "0001").value(), 3);

  const throwsHighChunk = "1".repeat(53) + "0";
  assert.throws(() => readFromBits(new CommaInteger(0, 54), throwsHighChunk), InvalidArgumentError);

  const halfZeroChunk = "1" + "0".repeat(53);
  assert.throws(() => readFromBits(new CommaInteger(0, 54), halfZeroChunk), InvalidArgumentError);

  const halfOneChunk = "1" + "0".repeat(52) + "1";
  assert.throws(() => readFromBits(new CommaInteger(0, 54), halfOneChunk), InvalidArgumentError);

  const maxChunk = "0" + "1".repeat(53);
  assert.throws(
    () => readFromBits(new CommaInteger(0, 54), maxChunk + "0".repeat(54)),
    InvalidArgumentError
  );

  const comma = new CommaInteger(10, 4);
  assert.equal(comma.equals(comma), true);
});

test("Phase1Extra: elias primitives validation and equality branches", () => {
  assert.throws(() => readFromBits(new EliasDeltaInteger(), gammaCode(54)), InvalidArgumentError);
  assert.throws(
    () => readFromBits(new EliasDeltaInteger(), gammaCode(53) + "1" + "0".repeat(52)),
    InvalidArgumentError
  );
  assert.equal(
    readFromBits(new EliasDeltaInteger(), gammaCode(53) + "0".repeat(53)).value(),
    MAX
  );

  assert.throws(() => readFromBits(new EliasGammaInteger(), "0".repeat(54)), InvalidArgumentError);
  assert.throws(
    () => readFromBits(new EliasGammaInteger(), "0".repeat(53) + "1" + "0".repeat(52) + "1"),
    InvalidArgumentError
  );
  assert.equal(
    readFromBits(new EliasGammaInteger(), "0".repeat(53) + "1" + "0".repeat(53)).value(),
    MAX
  );

  const delta = new EliasDeltaInteger(5);
  assert.equal(delta.equals(delta), true);
  assert.equal(delta.equals(new EliasDeltaInteger(5)), true);
  assert.equal(delta.equals(5), true);
  assert.equal(delta.equals("5"), false);
  assert.equal(delta.equals(null), false);
  const gamma = new EliasGammaInteger(5);
  assert.equal(gamma.equals(gamma), true);
  assert.equal(gamma.equals(new EliasGammaInteger(5)), true);
  assert.equal(gamma.equals(5), true);
  assert.equal(gamma.equals("5"), false);
  assert.equal(gamma.equals(null), false);
});

test("Phase1Extra: elias omega range and validation branches", () => {
  const tooLargeState = "10" + "101" + "110101" + "11111111" + "1";
  assert.throws(() => readFromBits(new EliasOmegaInteger(), tooLargeState), InvalidArgumentError);

  const bits = "10" + "101" + "110101" + "1" + "1" + "0".repeat(52);
  assert.throws(() => readFromBits(new EliasOmegaInteger(), bits), InvalidArgumentError);

  const omega = new EliasOmegaInteger(7);
  assert.equal(omega.equals(omega), true);
  assert.equal(omega.equals(new EliasOmegaInteger(7)), true);
  assert.equal(omega.equals(7), true);
  assert.equal(omega.equals("7"), false);
  assert.equal(omega.equals(null), false);
});

test("Phase1Extra: escape integer range error branches and equality", () => {
  const escape = new EscapeInteger(0, 53, 53);
  assert.throws(() => readFromBits(escape, "1".repeat(53) + "1".repeat(53)), InvalidArgumentError);

  const escape2 = new EscapeInteger(0, 53, 2);
  assert.throws(
    () => readFromBits(escape2, "1".repeat(53) + "01"),
    InvalidArgumentError
  );

  assert.equal(escape.equals(escape), true);
  assert.equal(escape.equals({}), false);
  assert.equal(escape.equals(0), true);
});

test("Phase1Extra: even rodeh range and equality branches", () => {
  const tooLarge = "111" + "1" + "111111" + "1";
  assert.throws(() => readFromBits(new EvenRodehInteger(), tooLarge), InvalidArgumentError);

  const tooWide = "110" + "1" + "10110" + "1";
  assert.throws(() => readFromBits(new EvenRodehInteger(), tooWide), InvalidArgumentError);

  const even = new EvenRodehInteger(8);
  assert.equal(even.equals(even), true);
  assert.equal(even.equals({}), false);
  assert.equal(even.equals(8), true);
});

test("Phase1Extra: exponential golomb range and equality branches", () => {
  const quotient = 4503599627370496;
  assert.throws(
    () => readFromBits(new ExponentialGolombInteger(0, 1), gammaCode(quotient) + "0"),
    InvalidArgumentError
  );
  assert.equal(readFromBits(new ExponentialGolombInteger(0, 1), gammaCode(3) + "1").value(), 7);

  const exponential = new ExponentialGolombInteger(5, 2);
  assert.equal(exponential.equals(exponential), true);
  assert.equal(exponential.equals(new ExponentialGolombInteger(5, 2)), true);
  assert.equal(exponential.equals(5), true);
  assert.equal(exponential.equals("5"), false);
  assert.equal(exponential.equals(null), false);
});

test("Phase1Extra: fibonacci read range branches and equality", () => {
  const fibs = [1, 2];
  while (true) {
    const last = fibs[fibs.length - 1];
    const prev = fibs[fibs.length - 2];
    if (last > MAX - prev) break;
    fibs.push(last + prev);
  }
  const n = fibs.length;

  assert.throws(
    () => readFromBits(new FibonacciInteger(), "0".repeat(n + 3)),
    InvalidArgumentError
  );

  assert.throws(
    () => readFromBits(new FibonacciInteger(), "0".repeat(n) + "1"),
    InvalidArgumentError
  );

  const bits = new Array(n).fill("0");
  bits[n - 1] = "1";
  bits[n - 3] = "1";
  assert.throws(
    () => readFromBits(new FibonacciInteger(), bits.join("")),
    InvalidArgumentError
  );

  const fib = new FibonacciInteger(5);
  assert.equal(fib.equals(fib), true);
  assert.equal(fib.equals({}), false);
  assert.equal(fib.equals(5), true);
});

test("Phase1Extra: golomb and gamma golomb parameter limits and equality", () => {
  assert.throws(() => new GolombInteger(0, MAX_SAFE_PLUS_ONE), InvalidArgumentError);
  assert.throws(() => new GammaGolombInteger(0, MAX_SAFE_PLUS_ONE), InvalidArgumentError);
  const golomb = new GolombInteger(5, 3);
  assert.equal(golomb.equals(golomb), true);
  assert.equal(golomb.equals({}), false);
  const gammaGolomb = new GammaGolombInteger(5, 3);
  assert.equal(gammaGolomb.equals(gammaGolomb), true);
  assert.equal(gammaGolomb.equals(5), true);
  assert.equal(gammaGolomb.equals("5"), false);
  assert.equal(gammaGolomb.equals(null), false);
});

test("Phase1Extra: rice range and equality branches", () => {
  const bits = "110" + "0".repeat(52);
  assert.throws(() => readFromBits(new RiceInteger(0, 52), bits), InvalidArgumentError);
  const rice = new RiceInteger(5, 2);
  assert.equal(rice.equals(rice), true);
  assert.equal(rice.equals(new RiceInteger(5, 2)), true);
  assert.equal(rice.equals(5), true);
  assert.equal(rice.equals("5"), false);
  assert.equal(rice.equals(null), false);
});

test("Phase1Extra: levenstein range and equality branches", () => {
  assert.throws(
    () => readFromBits(new LevensteinInteger(), "1".repeat(65)),
    InvalidArgumentError
  );

  const bits = "111110" + "1" + "111" + "0".repeat(15);
  assert.throws(() => readFromBits(new LevensteinInteger(), bits), InvalidArgumentError);

  const leven = new LevensteinInteger(3);
  assert.equal(leven.equals(leven), true);
  assert.equal(leven.equals({}), false);
  assert.equal(leven.equals(3), true);
});

test("Phase1Extra: start stop overflow stages and validation branches", () => {
  assert.throws(() => new StartStopInteger([2], 3), InvalidArgumentError);
  const wide = new StartStopInteger(0, 1, 52, 10);
  assert.equal(wide.value(), 0);

  const reader = new StartStopInteger([1, 52, 10]);
  assert.throws(
    () => reader.readFrom(new MockBitInputStream("00" + "0".repeat(63))),
    InvalidArgumentError
  );

  const startStop = new StartStopInteger(1, 2, 3);
  assert.equal(startStop.equals(startStop), true);
  assert.equal(startStop.equals({}), false);
  assert.equal(startStop.equals(1), true);
});

test("Phase1Extra: taboo validation and read range branches", () => {
  assert.throws(() => new TabooInteger(0, {}), InvalidArgumentError);
  assert.throws(() => new TabooInteger(MAX, 1).getSizeInBits(), InvalidArgumentError);
  assert.ok(new TabooInteger(MAX, 3).getSizeInBits() > 0);

  const base3 = "10".repeat(40);
  assert.throws(() => readFromBits(new TabooInteger(0, 3), base3), InvalidArgumentError);

  const zeros = "00".repeat(40);
  assert.throws(() => readFromBits(new TabooInteger(0, 3), zeros), InvalidArgumentError);

  const base = MAX;
  const bits =
    "0".repeat(50) + "10" +
    "0".repeat(51) + "1" +
    "1".repeat(52);
  assert.throws(() => readFromBits(new TabooInteger(0, base), bits), InvalidArgumentError);

  const taboo = new TabooInteger(5, 10);
  assert.equal(taboo.equals(taboo), true);
  assert.equal(taboo.equals({}), false);
});

test("Phase1Extra: unary and unsigned integer equality branches", () => {
  const unary = new UnaryInteger(3);
  assert.equal(unary.equals(unary), true);
  assert.equal(unary.equals(3), true);
  assert.equal(unary.equals("3"), false);
  const unsigned = new UnsignedInteger(5, 8);
  assert.equal(unsigned.equals(unsigned), true);
  assert.equal(unsigned.equals({}), false);
  assert.equal(unsigned.equals(5), true);
  const fromBits = new UnsignedInteger([Bit.TRUE, Bit.FALSE]);
  assert.equal(fromBits.value(), 2);
  assert.equal(fromBits.getSizeInBits(), 2);
});

test("Phase1Extra: var unsigned validation and equality branches", () => {
  assert.throws(() => new VarUnsignedInteger(null, 8), InvalidArgumentError);
  assert.throws(() => new VarUnsignedInteger({}, 8), InvalidArgumentError);
  assert.throws(
    () => new VarUnsignedInteger(new UnsignedInteger(1, 8), 8.5),
    InvalidArgumentError
  );
  assert.throws(
    () => new VarUnsignedInteger(new UnsignedInteger(1, 8), NaN),
    InvalidArgumentError
  );

  const value = new VarUnsignedInteger(new UnsignedInteger(3, 12), 8);
  assert.equal(value.equals(value), true);
  assert.equal(value.equals(new VarUnsignedInteger(new UnsignedInteger(3, 12), 8)), true);
  assert.equal(value.equals({}), false);
});

test("Phase1Extra: big integer and big unsigned extra branches", () => {
  assert.throws(() => new BigInteger(0), InvalidArgumentError);
  assert.throws(() => new BigInteger("5"), InvalidArgumentError);
  assert.throws(() => new BigInteger("5", 0), InvalidArgumentError);
  assert.throws(() => new BigInteger(9007199254740992, 64), InvalidArgumentError);
  const negative = new BigInteger(-5, 8);
  assert.equal(negative.signum(), -1);
  assert.equal(negative.isNegativeValue(), true);
  assert.equal(negative.toString(), "-5");
  assert.equal(negative.equals("-5"), true);
  assert.equal(negative.equals({}), false);
  assert.equal(new BigInteger(0, 8).equals(0), true);

  const bigUnsigned = new BigUnsignedInteger(5, 8);
  assert.equal(new BigUnsignedInteger(bigUnsigned, 8).value(), "5");
  assert.equal(bigUnsigned.toBits().length, 3);
  assert.equal(bigUnsigned.toString(), "5");
  assert.equal(bigUnsigned.equals({}), false);
  assert.equal(bigUnsigned.equals("5"), true);
  assert.throws(() => new BigUnsignedInteger(1.5, 8), InvalidArgumentError);
  assert.throws(() => new BigUnsignedInteger(Infinity, 8), InvalidArgumentError);
  assert.throws(() => new BigUnsignedInteger({}, 8), InvalidArgumentError);
  assert.throws(() => new BigUnsignedInteger("9007199254740992", 64).toNumber(), InvalidArgumentError);
});

test("Phase1Extra: big decimal and decimal extra branches", () => {
  assert.throws(
    () => new BigDecimal({ unscaledValue: "1", scale: 1.5 }, 16, 8),
    InvalidArgumentError
  );
  assert.throws(() => new BigDecimal(5, 8, 8), InvalidArgumentError);
  assert.throws(() => new BigDecimal("1"), InvalidArgumentError);
  assert.throws(() => new BigDecimal("1", 16), InvalidArgumentError);
  assert.equal(BigDecimal.fromParts("-0", 0, 16, 8).unscaledValue(), "0");

  const scaleOut = new ByteArrayBitOutputStream();
  new BigInteger(0, 8).writeTo(scaleOut);
  new BigInteger(2147483648, 40).writeTo(scaleOut);
  scaleOut.flushBits();
  assert.throws(
    () => new BigDecimal(8, 40).readFrom(new ByteArrayBitInputStream(scaleOut.toByteArray())),
    InvalidArgumentError
  );

  const raw = new DecimalIntegral(true, 1, 2, DecimalFormat.IEEE_754_FLOAT_32);
  assert.equal(raw.toString(), "Sign: - Exponent: 1 Mantissa: 2 Format: IEEE_754_FLOAT_32 SignBits: 1 ExponentBits: 8, MantissaBits: 23");

  const defaults = new DecimalIntegral(true);
  assert.equal(defaults.isNegative, true);
  assert.equal(defaults.exponentValue, 0);
  assert.equal(defaults.mantissaValue, 0);
  assert.equal(defaults.format, DecimalFormat.IEEE_754_DOUBLE_64);
  const partial = new DecimalIntegral(true, 2);
  assert.equal(partial.mantissaValue, 0);

  const halfZero = new IntegralDecimal(new DecimalIntegral(false, 0, 0, DecimalFormat.IEEE_754_HALF_16));
  assert.equal(halfZero.value(), 0);
  const halfSubnormal = new IntegralDecimal(new DecimalIntegral(false, 0, 1, DecimalFormat.IEEE_754_HALF_16));
  assert.equal(halfSubnormal.value(), Math.pow(2, -24));
  const halfNaN = new IntegralDecimal(new DecimalIntegral(false, 31, 1, DecimalFormat.IEEE_754_HALF_16));
  assert.equal(Number.isNaN(halfNaN.value()), true);

  const bfZero = new IntegralDecimal(new DecimalIntegral(false, 0, 0, DecimalFormat.BFLOAT_16));
  assert.equal(bfZero.value(), 0);
  const bfSubnormal = new IntegralDecimal(new DecimalIntegral(false, 0, 1, DecimalFormat.BFLOAT_16));
  assert.equal(bfSubnormal.value(), Math.pow(2, -133));
  const bfNaN = new IntegralDecimal(new DecimalIntegral(false, 255, 1, DecimalFormat.BFLOAT_16));
  assert.equal(Number.isNaN(bfNaN.value()), true);

  const quadIntegral = new Decimal(new DecimalIntegral(false, 0, 0, DecimalFormat.IEEE_754_QUADRUPLE_128));
  const quadDecimal = quadIntegral.getDecimalIntegral();
  assert.equal(quadDecimal.format, DecimalFormat.IEEE_754_QUADRUPLE_128);
  const quadRaw = new IntegralDecimal(new DecimalIntegral(false, 0, 0, DecimalFormat.IEEE_754_QUADRUPLE_128));
  assert.equal(quadRaw.equals(new DecimalIntegral(false, 0, 0, DecimalFormat.IEEE_754_QUADRUPLE_128)), true);
  assert.equal(quadRaw.equals(1), false);
  assert.equal(quadRaw.toString(), raw.toString().slice(0, 0) + "Sign: + Exponent: 0 Mantissa: 0 Format: IEEE_754_QUADRUPLE_128 SignBits: 1 ExponentBits: 15, MantissaBits: 112");
  assert.equal(quadIntegral.toString(), "Sign: + Exponent: 0 Mantissa: 0 Format: IEEE_754_QUADRUPLE_128 SignBits: 1 ExponentBits: 15, MantissaBits: 112");

  assert.equal(new Decimal(1.5).toString(), "1.5");
});
