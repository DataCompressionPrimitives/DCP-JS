// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";

import { Boolean as DcpBoolean } from "../dist/esm/primitives/boolean.js";
import { Integer as DcpInteger } from "../dist/esm/primitives/integer.js";
import { VarUnsignedInteger } from "../dist/esm/primitives/var_unsigned_integer.js";
import { Base128Varint } from "../dist/esm/primitives/base128_varint.js";
import { UnaryInteger } from "../dist/esm/primitives/unary_integer.js";
import { CommaInteger } from "../dist/esm/primitives/comma_integer.js";
import { EliasDeltaInteger } from "../dist/esm/primitives/elias_delta_integer.js";
import { EliasGammaInteger } from "../dist/esm/primitives/elias_gamma_integer.js";
import { EliasOmegaInteger } from "../dist/esm/primitives/elias_omega_integer.js";
import { GolombInteger } from "../dist/esm/primitives/golomb_integer.js";
import { GammaGolombInteger } from "../dist/esm/primitives/gamma_golomb_integer.js";
import { RiceInteger } from "../dist/esm/primitives/rice_integer.js";
import { ExponentialGolombInteger } from "../dist/esm/primitives/exponential_golomb_integer.js";
import { FibonacciInteger } from "../dist/esm/primitives/fibonacci_integer.js";
import { EvenRodehInteger } from "../dist/esm/primitives/even_rodeh_integer.js";
import { LevensteinInteger } from "../dist/esm/primitives/levenstein_integer.js";
import { TabooInteger } from "../dist/esm/primitives/taboo_integer.js";
import { EscapeInteger } from "../dist/esm/primitives/escape_integer.js";
import { StartStopInteger } from "../dist/esm/primitives/start_stop_integer.js";
import { AdaptiveRiceInteger } from "../dist/esm/primitives/adaptive_rice_integer.js";
import {
  GolombUtil,
  MAX_SAFE_INTEGER_VALUE,
  ceilLog2,
  threshold,
  writeTruncatedBinary,
  readTruncatedBinary,
  truncatedBinarySizeInBits,
  writeGammaWithRawRemainder,
  checkedCombine
} from "../dist/esm/primitives/golomb_util.js";
import { UnsignedInteger } from "../dist/esm/primitives/unsigned_integer.js";
import { Bit } from "../dist/esm/bit/bit.js";
import { BitInputStream } from "../dist/esm/io/bit_input_stream.js";
import { MockBitInputStream } from "../dist/esm/io/impl/mock_bit_input_stream.js";
import { MockBitOutputStream } from "../dist/esm/io/impl/mock_bit_output_stream.js";
import { ByteArrayBitInputStream } from "../dist/esm/io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../dist/esm/io/impl/byte_array_bit_output_stream.js";
import { InvalidArgumentError } from "../dist/esm/errors.js";

const MAX = MAX_SAFE_INTEGER_VALUE;

function writeBits(value) {
  const output = new MockBitOutputStream();
  value.writeTo(output);
  return output.toString();
}

function readBits(reader, bitString) {
  return reader.readFrom(new MockBitInputStream(bitString));
}

function zeros(count) {
  return "0".repeat(count);
}

test("PrimitivesCodes: Boolean primitive round trip, equals and errors", () => {
  const defaultBool = new DcpBoolean();
  assert.equal(defaultBool.value(), false);
  assert.equal(new DcpBoolean(false).value(), false);
  assert.equal(new DcpBoolean(true).value(), true);
  assert.equal(new DcpBoolean(Bit.TRUE).value(), true);
  assert.equal(new DcpBoolean(Bit.FALSE).value(), false);
  assert.throws(() => new DcpBoolean(1), InvalidArgumentError);

  assert.equal(readBits(new DcpBoolean(), "0").value(), false);
  assert.equal(readBits(new DcpBoolean(), "1").value(), true);
  assert.equal(writeBits(new DcpBoolean(false)), "0");
  assert.equal(writeBits(new DcpBoolean(true)), "1");

  const trueValue = new DcpBoolean(true);
  assert.equal(trueValue.equals(trueValue), true);
  assert.equal(trueValue.equals(new DcpBoolean(true)), true);
  assert.equal(trueValue.equals(Bit.TRUE), true);
  assert.equal(trueValue.equals(true), true);
  assert.equal(trueValue.equals("1"), true);
  assert.equal(trueValue.equals(1), true);
  assert.equal(trueValue.equals("0"), false);
  assert.equal(trueValue.equals("2"), false);
  assert.equal(trueValue.equals(2), false);
  assert.equal(trueValue.equals({}), false);
  assert.equal(trueValue.equals(null), false);
  assert.equal(new DcpBoolean(false).equals(trueValue), false);
  assert.equal(trueValue.toString(), "true");
  assert.equal(new DcpBoolean(false).toString(), "false");
});

test("PrimitivesCodes: Integer signed sign-magnitude vectors and validation", () => {
  const zero = new DcpInteger(4);
  assert.equal(zero.value(), 0);
  assert.equal(zero.getSizeInBits(), 4);
  assert.throws(() => new DcpInteger(19, 4), InvalidArgumentError);
  assert.throws(() => new DcpInteger(-19, 4), InvalidArgumentError);
  assert.equal(new DcpInteger(Number.MAX_SAFE_INTEGER, 54).value(), Number.MAX_SAFE_INTEGER);
  assert.equal(new DcpInteger(Number.MIN_SAFE_INTEGER, 54).value(), Number.MIN_SAFE_INTEGER);
  assert.throws(() => new DcpInteger(0, 0), InvalidArgumentError);

  assert.equal(readBits(new DcpInteger(5), "01011").value(), 11);
  assert.equal(readBits(new DcpInteger(4), "0011").value(), 3);
  assert.equal(readBits(new DcpInteger(3), "010").value(), 2);
  assert.equal(readBits(new DcpInteger(2), "00").value(), 0);
  assert.equal(readBits(new DcpInteger(17), "01111111111111111").value(), 65535);
  assert.equal(readBits(new DcpInteger(5), "11011").value(), -11);
  assert.equal(readBits(new DcpInteger(4), "1011").value(), -3);
  assert.equal(readBits(new DcpInteger(3), "110").value(), -2);
  assert.equal(readBits(new DcpInteger(2), "10").value(), 0);
  assert.equal(readBits(new DcpInteger(17), "11111111111111111").value(), -65535);

  const first = new MockBitOutputStream();
  new DcpInteger(-13, 5).writeTo(first);
  assert.equal(first.toString(), "11101");
  new DcpInteger(11, 5).writeTo(first);
  assert.equal(first.toString(), "1110101011");
  const second = new MockBitOutputStream();
  new DcpInteger(0, 5).writeTo(second);
  assert.equal(second.toString(), "00000");
  new DcpInteger(-4, 4).writeTo(second);
  assert.equal(second.toString(), "000001100");
  new DcpInteger(-4, 5).writeTo(second);
  assert.equal(second.toString(), "00000110010100");
  new DcpInteger(1, 5).writeTo(second);
  assert.equal(second.toString(), "0000011001010000001");

  const value = new DcpInteger(17, 8);
  assert.equal(value.getSizeInBits(), 8);
  assert.equal(value.equals(value), true);
  assert.equal(value.equals(new DcpInteger(17, 8)), true);
  assert.equal(value.equals(17), true);
  assert.equal(value.equals(null), false);
  assert.equal(value.equals("17"), false);
  assert.equal(value.toString(), "17");
  assert.equal(value.value(), 17);
});

test("PrimitivesCodes: VarUnsignedInteger vectors, padding and sentinel errors", () => {
  const value12 = new UnsignedInteger(231, 12);
  assert.throws(() => new VarUnsignedInteger(value12, 1), InvalidArgumentError);
  assert.throws(() => new VarUnsignedInteger(value12, 2), InvalidArgumentError);
  assert.throws(() => new VarUnsignedInteger(value12, 7), InvalidArgumentError);
  assert.throws(() => new VarUnsignedInteger(value12, 12), InvalidArgumentError);
  assert.throws(() => new VarUnsignedInteger(value12, 13), InvalidArgumentError);
  assert.equal(new VarUnsignedInteger(value12, 8).value(), 231);

  const first = new VarUnsignedInteger(new UnsignedInteger(0, 12), 8);
  assert.equal(readBits(first, "1000000000000111").value(), 7);
  assert.equal(readBits(first, "00000111").value(), 7);
  assert.equal(readBits(new VarUnsignedInteger(new UnsignedInteger(0, 18), 8), "00000111").value(), 7);
  assert.equal(readBits(new VarUnsignedInteger(new UnsignedInteger(0, 14), 8), "1000000000000111").value(), 7);

  assert.equal(writeBits(new VarUnsignedInteger(new UnsignedInteger(7, 12), 8)), "1000000000000111");
  assert.equal(writeBits(new VarUnsignedInteger(new UnsignedInteger(91, 13), 8)), "1000000001011011");

  const chunkSizes = [8, 9, 10, 11, 13, 16];
  const bitSizes = [12, 14, 17, 24, 31, 40];
  for (let ci = 0; ci < chunkSizes.length; ci++) {
    for (let bi = 0; bi < bitSizes.length; bi++) {
      const chunkSize = chunkSizes[ci];
      const bits = bitSizes[bi];
      if (chunkSize >= bits) continue;
      const maximum = Math.pow(2, bits) - 1;
      const values = [0, 1, Math.floor(maximum / 3), maximum];
      for (let vi = 0; vi < values.length; vi++) {
        const encoded = new VarUnsignedInteger(new UnsignedInteger(values[vi], bits), chunkSize);
        const out = new MockBitOutputStream();
        encoded.writeTo(out);
        const chunkValueBits = chunkSize - 1;
        const totalChunks = Math.floor(bits / chunkValueBits) + (bits % chunkValueBits === 0 ? 0 : 1);
        assert.equal(out.toString().length, totalChunks * chunkSize);
        const decoded = new VarUnsignedInteger(new UnsignedInteger(0, bits), chunkSize)
          .readFrom(new MockBitInputStream(out.toString()));
        assert.equal(decoded.value(), values[vi]);
      }
    }
  }

  const exact = new VarUnsignedInteger(new UnsignedInteger(91, 14), 8);
  const exactOut = new MockBitOutputStream();
  exact.writeTo(exactOut);
  assert.equal(exactOut.toString().length, 16);
  assert.equal(readBits(new VarUnsignedInteger(new UnsignedInteger(0, 14), 8), exactOut.toString()).value(), 91);
  assert.throws(
    () => readBits(new VarUnsignedInteger(new UnsignedInteger(0, 14), 8), "1000000010000000"),
    InvalidArgumentError
  );
  assert.equal(exact.equals(91), true);
  assert.equal(exact.equals(new VarUnsignedInteger(new UnsignedInteger(91, 14), 8)), true);
  assert.equal(exact.equals(null), false);
  assert.equal(exact.equals("91"), false);
  assert.equal(exact.toString(), "91");
});

test("PrimitivesCodes: Base128Varint unsigned/signed vectors and malformed input", () => {
  const unsignedValues = [0, 1, 127, 128, 300, 16384, 0xffffffff, Number.MAX_SAFE_INTEGER];
  for (const value of unsignedValues) {
    const output = new ByteArrayBitOutputStream();
    Base128Varint.writeUnsigned(output, value);
    output.flushBits();
    const decoded = Base128Varint.readUnsigned(new ByteArrayBitInputStream(output.toByteArray()));
    assert.equal(decoded, value);
  }
  const known = new ByteArrayBitOutputStream();
  Base128Varint.writeUnsigned(known, 300);
  known.flushBits();
  assert.equal(known.toByteArray().length, 2);
  assert.equal(known.toByteArray()[0], 0xac);
  assert.equal(known.toByteArray()[1], 0x02);

  const half = 4503599627370496;
  const signedValues = [0, -1, 1, -2, 2, -1234567, half - 1, -half];
  for (const value of signedValues) {
    const output = new ByteArrayBitOutputStream();
    Base128Varint.writeSigned(output, value);
    output.flushBits();
    const decoded = Base128Varint.readSigned(new ByteArrayBitInputStream(output.toByteArray()));
    assert.equal(decoded, value);
  }
  const object = Base128Varint.ofSigned(-42);
  const objectOutput = new ByteArrayBitOutputStream();
  object.writeTo(objectOutput);
  objectOutput.flushBits();
  const decodedObject = Base128Varint.ofSigned(0).readFrom(new ByteArrayBitInputStream(objectOutput.toByteArray()));
  assert.equal(decodedObject.value(), -42);
  assert.equal(decodedObject.isSigned(), true);
  assert.equal(object.value(), -42);
  const unsignedObject = Base128Varint.ofUnsigned(200);
  assert.equal(unsignedObject.isSigned(), false);
  assert.equal(writeBitsOfBase128(unsignedObject), "c801");

  assert.throws(() => Base128Varint.writeUnsigned(null, 1), InvalidArgumentError);
  assert.throws(() => Base128Varint.readUnsigned(null), InvalidArgumentError);
  assert.throws(() => Base128Varint.writeUnsigned(new ByteArrayBitOutputStream(), -1), InvalidArgumentError);
  assert.throws(() => Base128Varint.writeSigned(new ByteArrayBitOutputStream(), MAX), InvalidArgumentError);
  assert.throws(() => Base128Varint.writeSigned(new ByteArrayBitOutputStream(), -(half + 1)), InvalidArgumentError);
  assert.throws(
    () => Base128Varint.readUnsigned(new ByteArrayBitInputStream(new Uint8Array(10).fill(0x80))),
    InvalidArgumentError
  );
  assert.throws(
    () => Base128Varint.readUnsigned(new ByteArrayBitInputStream(new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x7f]))),
    InvalidArgumentError
  );
});

function writeBitsOfBase128(value) {
  const output = new ByteArrayBitOutputStream();
  value.writeTo(output);
  output.flushBits();
  const bytes = output.toByteArray();
  let hex = "";
  for (let index = 0; index < bytes.length; index++) {
    hex += (bytes[index] < 16 ? "0" : "") + bytes[index].toString(16);
  }
  return hex;
}

test("PrimitivesCodes: UnaryInteger vectors, limits and infinite stream guard", () => {
  assert.throws(() => new UnaryInteger(-1), InvalidArgumentError);
  assert.equal(new UnaryInteger().value(), 0);
  assert.equal(new UnaryInteger(0).value(), 0);
  assert.equal(new UnaryInteger(12345).value(), 12345);
  assert.equal(new UnaryInteger(12345).getSizeInBits(), 12346);
  const maximum = new UnaryInteger(UnaryInteger.MAXIMUM_REASONABLE_VALUE);
  assert.equal(maximum.getSizeInBits(), UnaryInteger.MAXIMUM_REASONABLE_VALUE + 1);
  assert.throws(() => new UnaryInteger(UnaryInteger.MAXIMUM_REASONABLE_VALUE + 1), InvalidArgumentError);

  assert.equal(readBits(new UnaryInteger(), "11110").value(), 4);
  assert.equal(readBits(new UnaryInteger(), "0").value(), 0);
  assert.equal(readBits(new UnaryInteger(), "110").value(), 2);
  assert.equal(writeBits(new UnaryInteger(4)), "11110");
  assert.equal(writeBits(new UnaryInteger(0)), "0");
  assert.equal(writeBits(new UnaryInteger(2)), "110");

  class InfiniteOnes extends BitInputStream {
    readBit() { return Bit.TRUE; }
  }
  assert.throws(() => new UnaryInteger().readFrom(new InfiniteOnes()), InvalidArgumentError);

  const first = new UnaryInteger(4);
  assert.equal(first.equals(new UnaryInteger(4)), true);
  assert.equal(first.equals(4), true);
  assert.equal(first.equals(new UnaryInteger(5)), false);
  assert.equal(first.equals(null), false);
  assert.equal(first.equals("4"), false);
  assert.equal(first.toString(), "4");
});

test("PrimitivesCodes: CommaInteger wire vectors, round trips and validation", () => {
  const commaCases = [
    [0, 2, "11"],
    [1, 2, "0111"],
    [2, 2, "1011"],
    [3, 2, "010011"],
    [4, 2, "010111"],
    [8, 2, "101011"],
    [9, 2, "01000011"],
    [64, 2, "1001000111"],
    [0, 1, "1"],
    [1, 1, "01"],
    [2, 1, "001"],
    [0, 8, "11111111"],
    [1, 8, "0000000111111111"]
  ];
  for (const [value, chunkBits, expected] of commaCases) {
    const encoded = new CommaInteger(value, chunkBits);
    assert.equal(encoded.getSizeInBits(), expected.length);
    assert.equal(writeBits(encoded), expected);
    assert.equal(readBits(new CommaInteger(0, chunkBits), expected).value(), value);
    assert.equal(CommaInteger.sizeInBitsForValue(value, chunkBits), expected.length);
  }
  assert.equal(new CommaInteger().value(), 0);
  assert.equal(new CommaInteger().getChunkSizeInBits(), 2);
  assert.equal(new CommaInteger(5).getChunkSizeInBits(), 2);

  const chunkSizes = [1, 2, 3, 4, 8, 16, 32, 63];
  for (const chunkBits of chunkSizes) {
    for (let value = 0; value <= 80; value++) {
      const out = new MockBitOutputStream();
      const encoded = new CommaInteger(value, chunkBits);
      encoded.writeTo(out);
      assert.equal(out.toString().length, encoded.getSizeInBits());
      assert.equal(readBits(new CommaInteger(0, chunkBits), out.toString()).value(), value);
    }
    for (const value of [255, 256, 4096, 5000]) {
      const out = new MockBitOutputStream();
      new CommaInteger(value, chunkBits).writeTo(out);
      assert.equal(readBits(new CommaInteger(0, chunkBits), out.toString()).value(), value);
    }
  }

  for (const chunkBits of [2, 3, 8, 32, 53, 63]) {
    const out = new MockBitOutputStream();
    const encoded = new CommaInteger(MAX, chunkBits);
    encoded.writeTo(out);
    assert.equal(out.toString().length, encoded.getSizeInBits());
    assert.equal(readBits(new CommaInteger(0, chunkBits), out.toString()).value(), MAX);
  }

  assert.throws(() => new CommaInteger(-1, 2), InvalidArgumentError);
  assert.throws(() => new CommaInteger(0, 0), InvalidArgumentError);
  assert.throws(() => new CommaInteger(0, 64), InvalidArgumentError);
  assert.throws(() => CommaInteger.sizeInBitsForValue(0, 0), InvalidArgumentError);
  const five = new CommaInteger(5, 3);
  assert.equal(five.equals(new CommaInteger(5, 2)), true);
  assert.equal(five.equals(5), true);
  assert.equal(five.equals(null), false);
  assert.equal(five.equals("5"), false);
  assert.equal(five.toString(), "5");
});

test("PrimitivesCodes: Elias Gamma/Delta/Omega vectors, range and MAX_SAFE round trips", () => {
  const gamma = [
    [0, "1"], [1, "010"], [2, "011"], [3, "00100"], [4, "00101"], [5, "00110"],
    [6, "00111"], [7, "0001000"], [8, "0001001"], [15, "000010000"]
  ];
  for (const [value, expected] of gamma) {
    const encoded = new EliasGammaInteger(value);
    assert.equal(encoded.getSizeInBits(), expected.length);
    assert.equal(writeBits(encoded), expected);
    assert.equal(readBits(new EliasGammaInteger(), expected).value(), value);
    assert.equal(EliasGammaInteger.sizeInBitsForValue(value), expected.length);
  }
  const delta = [
    [0, "1"], [1, "0100"], [2, "0101"], [3, "01100"], [4, "01101"], [5, "01110"],
    [6, "01111"], [7, "00100000"], [8, "00100001"]
  ];
  for (const [value, expected] of delta) {
    const encoded = new EliasDeltaInteger(value);
    assert.equal(encoded.getSizeInBits(), expected.length);
    assert.equal(writeBits(encoded), expected);
    assert.equal(readBits(new EliasDeltaInteger(), expected).value(), value);
    assert.equal(EliasDeltaInteger.sizeInBitsForValue(value), expected.length);
  }
  const omega = [
    [0, "0"], [1, "100"], [2, "110"], [3, "101000"], [4, "101010"], [5, "101100"],
    [6, "101110"], [7, "1110000"], [8, "1110010"]
  ];
  for (const [value, expected] of omega) {
    const encoded = new EliasOmegaInteger(value);
    assert.equal(encoded.getSizeInBits(), expected.length);
    assert.equal(writeBits(encoded), expected);
    assert.equal(readBits(new EliasOmegaInteger(), expected).value(), value);
    assert.equal(EliasOmegaInteger.sizeInBitsForValue(value), expected.length);
  }

  for (let value = 0; value <= 600; value++) {
    for (const item of [
      [new EliasGammaInteger(value), new EliasGammaInteger()],
      [new EliasDeltaInteger(value), new EliasDeltaInteger()],
      [new EliasOmegaInteger(value), new EliasOmegaInteger()]
    ]) {
      const out = new MockBitOutputStream();
      item[0].writeTo(out);
      assert.equal(item[0].getSizeInBits(), out.toString().length);
      assert.equal(item[1].readFrom(new MockBitInputStream(out.toString())).value(), value);
    }
  }
  for (const entry of [
    [new EliasGammaInteger(MAX), new EliasGammaInteger()],
    [new EliasDeltaInteger(MAX), new EliasDeltaInteger()],
    [new EliasOmegaInteger(MAX), new EliasOmegaInteger()]
  ]) {
    const out = new MockBitOutputStream();
    entry[0].writeTo(out);
    assert.equal(entry[0].getSizeInBits(), out.toString().length);
    assert.equal(entry[1].readFrom(new MockBitInputStream(out.toString())).value(), MAX);
  }
  assert.throws(() => new EliasGammaInteger(-1), InvalidArgumentError);
  assert.throws(() => new EliasDeltaInteger(-1), InvalidArgumentError);
  assert.throws(() => new EliasOmegaInteger(-1), InvalidArgumentError);

  const gammaValue = new EliasGammaInteger(7);
  assert.equal(gammaValue.equals(new EliasGammaInteger(7)), true);
  assert.equal(gammaValue.equals(7), true);
  assert.equal(gammaValue.equals(null), false);
  assert.equal(gammaValue.toString(), "7");
  const deltaValue = new EliasDeltaInteger(7);
  assert.equal(deltaValue.equals(new EliasDeltaInteger(7)), true);
  assert.equal(deltaValue.equals(7), true);
  assert.equal(deltaValue.equals("7"), false);
  assert.equal(deltaValue.toString(), "7");
  const omegaValue = new EliasOmegaInteger(7);
  assert.equal(omegaValue.equals(new EliasOmegaInteger(7)), true);
  assert.equal(omegaValue.equals(7), true);
  assert.equal(omegaValue.equals("7"), false);
  assert.equal(omegaValue.toString(), "7");
});

test("PrimitivesCodes: Golomb family vectors, equivalences and edge values", () => {
  const golombGolden = [
    [0, 3, "00"], [1, 3, "010"], [2, 3, "011"], [3, 3, "100"], [4, 3, "1010"], [5, 3, "1011"],
    [0, 4, "000"], [1, 4, "001"], [3, 4, "011"], [4, 4, "1000"], [12, 4, "111000"]
  ];
  for (const [value, parameter, expected] of golombGolden) {
    const encoded = new GolombInteger(value, parameter);
    assert.equal(writeBits(encoded), expected);
    assert.equal(encoded.getSizeInBits(), expected.length);
    assert.equal(readBits(new GolombInteger(0, parameter), expected).value(), value);
  }
  const gammaGolden = [
    [0, 3, "10"], [1, 3, "110"], [2, 3, "111"], [3, 3, "0100"], [4, 3, "01010"], [5, 3, "01011"]
  ];
  for (const [value, parameter, expected] of gammaGolden) {
    const encoded = new GammaGolombInteger(value, parameter);
    assert.equal(writeBits(encoded), expected);
    assert.equal(encoded.getSizeInBits(), expected.length);
    assert.equal(readBits(new GammaGolombInteger(0, parameter), expected).value(), value);
  }
  const expGolden = [
    [0, 0, "1"], [1, 0, "010"], [2, 0, "011"],
    [0, 1, "10"], [1, 1, "11"], [2, 1, "0100"], [3, 1, "0101"], [4, 1, "0110"],
    [6, 1, "001000"], [7, 1, "001001"]
  ];
  for (const [value, parameter, expected] of expGolden) {
    const encoded = new ExponentialGolombInteger(value, parameter);
    assert.equal(writeBits(encoded), expected);
    assert.equal(encoded.getSizeInBits(), expected.length);
    assert.equal(readBits(new ExponentialGolombInteger(0, parameter), expected).value(), value);
  }
  const riceGolden = [
    [0, 0, "0"], [1, 0, "10"], [2, 0, "110"],
    [0, 2, "000"], [1, 2, "001"], [2, 2, "010"], [3, 2, "011"],
    [4, 2, "1000"], [5, 2, "1001"], [8, 2, "11000"]
  ];
  for (const [value, parameter, expected] of riceGolden) {
    const encoded = new RiceInteger(value, parameter);
    assert.equal(writeBits(encoded), expected);
    assert.equal(encoded.getSizeInBits(), expected.length);
    assert.equal(readBits(new RiceInteger(0, parameter), expected).value(), value);
  }

  for (let value = 0; value <= 150; value++) {
    for (let parameter = 0; parameter <= 6; parameter++) {
      const power = Math.pow(2, parameter);
      assert.equal(
        writeBits(new GolombInteger(value, power)),
        writeBits(new RiceInteger(value, parameter))
      );
      assert.equal(
        writeBits(new GammaGolombInteger(value, power)),
        writeBits(new ExponentialGolombInteger(value, parameter))
      );
    }
  }
  const golombParams = [1, 2, 3, 4, 5, 7, 8, 13, 32, 100];
  const riceParams = [0, 1, 2, 3, 4, 7, 13];
  for (let value = 0; value <= 150; value++) {
    for (const parameter of golombParams) {
      for (const item of [
        new GolombInteger(value, parameter),
        new GammaGolombInteger(value, parameter)
      ]) {
        const out = new MockBitOutputStream();
        item.writeTo(out);
        assert.equal(item.getSizeInBits(), out.toString().length);
        const decoded = item instanceof GolombInteger
          ? new GolombInteger(0, parameter).readFrom(new MockBitInputStream(out.toString()))
          : new GammaGolombInteger(0, parameter).readFrom(new MockBitInputStream(out.toString()));
        assert.equal(decoded.value(), value);
      }
    }
    for (const parameter of riceParams) {
      for (const item of [
        new RiceInteger(value, parameter),
        new ExponentialGolombInteger(value, parameter)
      ]) {
        const out = new MockBitOutputStream();
        item.writeTo(out);
        assert.equal(item.getSizeInBits(), out.toString().length);
        const decoded = item instanceof RiceInteger
          ? new RiceInteger(0, parameter).readFrom(new MockBitInputStream(out.toString()))
          : new ExponentialGolombInteger(0, parameter).readFrom(new MockBitInputStream(out.toString()));
        assert.equal(decoded.value(), value);
      }
    }
  }

  assert.throws(() => new GolombInteger(0, 0), InvalidArgumentError);
  assert.throws(() => new GammaGolombInteger(0, 0), InvalidArgumentError);
  assert.throws(() => new RiceInteger(0, -1), InvalidArgumentError);
  assert.throws(() => new ExponentialGolombInteger(0, -1), InvalidArgumentError);
  assert.throws(() => new RiceInteger(0, 64), InvalidArgumentError);
  assert.throws(() => new ExponentialGolombInteger(0, 64), InvalidArgumentError);
  assert.throws(() => new GolombInteger(-1, 1), InvalidArgumentError);
  assert.throws(() => new GammaGolombInteger(-1, 1), InvalidArgumentError);
  assert.throws(() => new RiceInteger(-1, 1), InvalidArgumentError);
  assert.throws(() => new ExponentialGolombInteger(-1, 1), InvalidArgumentError);

  const golomb = new GolombInteger(5, 3);
  assert.equal(golomb.getParameter(), 3);
  assert.equal(golomb.equals(golomb), true);
  assert.equal(golomb.equals(new GolombInteger(5, 3)), true);
  assert.equal(golomb.equals(5), true);
  assert.equal(golomb.equals(null), false);
  assert.equal(golomb.equals("5"), false);
  assert.equal(golomb.toString(), "5");
  const gammaGolomb = new GammaGolombInteger(5, 3);
  assert.equal(gammaGolomb.getParameter(), 3);
  assert.equal(gammaGolomb.equals(new GammaGolombInteger(5, 3)), true);
  assert.equal(gammaGolomb.equals(5), true);
  assert.equal(gammaGolomb.equals("5"), false);
  assert.equal(gammaGolomb.toString(), "5");
  const rice = new RiceInteger(5, 3);
  assert.equal(rice.getParameter(), 3);
  assert.equal(rice.equals(new RiceInteger(5, 3)), true);
  assert.equal(rice.equals(5), true);
  assert.equal(rice.equals("5"), false);
  assert.equal(rice.toString(), "5");
  const exp = new ExponentialGolombInteger(5, 3);
  assert.equal(exp.getParameter(), 3);
  assert.equal(exp.equals(new ExponentialGolombInteger(5, 3)), true);
  assert.equal(exp.equals(5), true);
  assert.equal(exp.equals("5"), false);
  assert.equal(exp.toString(), "5");
  assert.equal(new GolombInteger(5).getParameter(), 1);
  assert.equal(new GammaGolombInteger(5).getParameter(), 1);
  assert.equal(new RiceInteger(5).getParameter(), 0);
  assert.equal(new ExponentialGolombInteger(5).getParameter(), 0);

  assert.equal(
    readBits(new GolombInteger(0, MAX), writeBits(new GolombInteger(MAX, MAX))).value(), MAX
  );
  assert.equal(
    readBits(new GammaGolombInteger(0, MAX), writeBits(new GammaGolombInteger(MAX, MAX))).value(), MAX
  );
  for (const k of [52, 62, 63]) {
    const riceValue = new RiceInteger(MAX, k);
    const riceOut = new MockBitOutputStream();
    riceValue.writeTo(riceOut);
    assert.equal(riceValue.getSizeInBits(), riceOut.toString().length);
    assert.equal(readBits(new RiceInteger(0, k), riceOut.toString()).value(), MAX);
    const expValue = new ExponentialGolombInteger(MAX, k);
    const expOut = new MockBitOutputStream();
    expValue.writeTo(expOut);
    assert.equal(expValue.getSizeInBits(), expOut.toString().length);
    assert.equal(readBits(new ExponentialGolombInteger(0, k), expOut.toString()).value(), MAX);
  }
  const largeDivisor = Math.pow(2, 52) + 1;
  const largeThreshold = Math.pow(2, 52) - 1;
  for (const value of [0, largeThreshold - 1, largeThreshold, largeDivisor - 1]) {
    const out = new MockBitOutputStream();
    new GolombInteger(value, largeDivisor).writeTo(out);
    assert.equal(readBits(new GolombInteger(0, largeDivisor), out.toString()).value(), value);
  }
  assert.throws(
    () => readBits(new RiceInteger(0, 63), "10" + zeros(63)),
    InvalidArgumentError
  );
  assert.throws(
    () => readBits(new ExponentialGolombInteger(0, 63), "010" + zeros(63)),
    InvalidArgumentError
  );
});

test("PrimitivesCodes: AdaptiveRice vectors, sequence and round trips", () => {
  const values = [0, 1, 2, 7, 8, 0, 0];
  const expectedNextK = [0, 0, 0, 1, 1, 0, 0];
  const expectedCodes = ["1", "010", "011", "0001000", "001010", "10", "1"];
  const output = new MockBitOutputStream();
  let k = 0;
  for (let index = 0; index < values.length; index++) {
    const encoded = new AdaptiveRiceInteger(values[index], k);
    encoded.writeTo(output);
    assert.equal(writeBits(encoded), expectedCodes[index]);
    assert.equal(encoded.getSizeInBits(), expectedCodes[index].length);
    k = encoded.getNextParameter();
    assert.equal(k, expectedNextK[index]);
  }
  assert.equal(output.toString(), expectedCodes.join(""));
  const input = new MockBitInputStream(output.toString());
  let decodeK = 0;
  for (let index = 0; index < values.length; index++) {
    const decoded = new AdaptiveRiceInteger(decodeK).readFrom(input);
    assert.equal(decoded.value(), values[index]);
    assert.equal(decoded.getNextParameter(), expectedNextK[index]);
    decodeK = decoded.getNextParameter();
  }
  assert.equal(new AdaptiveRiceInteger(5).value(), 0);
  assert.equal(new AdaptiveRiceInteger(5).getParameter(), 5);
  assert.equal(new AdaptiveRiceInteger(5).getNextParameter(), 4);
  assert.equal(new AdaptiveRiceInteger(5, 3).value(), 5);
  assert.equal(new AdaptiveRiceInteger(5, 3).getParameter(), 3);
  assert.equal(new AdaptiveRiceInteger(5, 3).getNextParameter(), 2);

  const roundTripValues = [0, 1, 2, 3, 7, 8, 15, 16, 100, 1000, 0, 0, 0, 1, 5, 5000, 7, 7, 7, 0];
  const roundOut = new MockBitOutputStream();
  let encodeK = 3;
  let totalSize = 0;
  for (const value of roundTripValues) {
    const encoded = new AdaptiveRiceInteger(value, encodeK);
    encoded.writeTo(roundOut);
    totalSize += encoded.getSizeInBits();
    encodeK = encoded.getNextParameter();
  }
  assert.equal(roundOut.toString().length, totalSize);
  const roundIn = new MockBitInputStream(roundOut.toString());
  let decodeRoundK = 3;
  for (const value of roundTripValues) {
    const decoded = new AdaptiveRiceInteger(decodeRoundK).readFrom(roundIn);
    assert.equal(decoded.value(), value);
    decodeRoundK = decoded.getNextParameter();
  }
  for (const kValue of [52, 62, 63]) {
    const adaptive = new AdaptiveRiceInteger(MAX, kValue);
    const out = new MockBitOutputStream();
    adaptive.writeTo(out);
    assert.equal(adaptive.getSizeInBits(), out.toString().length);
    assert.equal(readBits(new AdaptiveRiceInteger(kValue), out.toString()).value(), MAX);
  }

  assert.throws(() => new AdaptiveRiceInteger(-1, 3), InvalidArgumentError);
  assert.throws(() => new AdaptiveRiceInteger(3, -1), InvalidArgumentError);
  assert.throws(() => new AdaptiveRiceInteger(3, 64), InvalidArgumentError);
  const adaptive = new AdaptiveRiceInteger(5, 3);
  assert.equal(adaptive.equals(adaptive), true);
  assert.equal(adaptive.equals(new AdaptiveRiceInteger(5, 3)), true);
  assert.equal(adaptive.equals(5), true);
  assert.equal(adaptive.equals(null), false);
  assert.equal(adaptive.equals("5"), false);
  assert.equal(adaptive.toString(), "5");
});

test("PrimitivesCodes: Fibonacci vectors, edge values and MAX_SAFE round trip", () => {
  const golden = [
    [0, "11"], [1, "011"], [2, "0011"], [3, "1011"], [4, "00011"],
    [5, "10011"], [6, "01011"], [7, "000011"], [8, "100011"]
  ];
  for (const [value, expected] of golden) {
    const encoded = new FibonacciInteger(value);
    assert.equal(encoded.getSizeInBits(), expected.length);
    assert.equal(writeBits(encoded), expected);
    assert.equal(readBits(new FibonacciInteger(), expected).value(), value);
    assert.equal(FibonacciInteger.sizeInBitsForValue(value), expected.length);
  }
  for (let value = 0; value <= 2000; value++) {
    const out = new MockBitOutputStream();
    const encoded = new FibonacciInteger(value);
    encoded.writeTo(out);
    assert.equal(encoded.getSizeInBits(), out.toString().length);
    assert.equal(readBits(new FibonacciInteger(), out.toString()).value(), value);
  }
  for (const value of [21, 34, 55, 89, 144, 233, 377, 610, 987, 1597, 2584, 10000, 100000, MAX]) {
    const encoded = new FibonacciInteger(value);
    const out = new MockBitOutputStream();
    encoded.writeTo(out);
    assert.equal(encoded.getSizeInBits(), out.toString().length);
    assert.equal(readBits(new FibonacciInteger(), out.toString()).value(), value);
  }
  assert.throws(() => new FibonacciInteger(-1), InvalidArgumentError);
  const fib = new FibonacciInteger(5);
  assert.equal(fib.equals(new FibonacciInteger(5)), true);
  assert.equal(fib.equals(5), true);
  assert.equal(fib.equals(null), false);
  assert.equal(fib.equals("5"), false);
  assert.equal(fib.toString(), "5");
});

test("PrimitivesCodes: EvenRodeh and Levenstein vectors, round trips and MAX_SAFE", () => {
  const evenGolden = [
    [0, "000"], [1, "001"], [2, "010"], [3, "011"], [4, "1000"], [5, "1010"],
    [6, "1100"], [7, "1110"], [8, "10010000"], [9, "10010010"], [16, "101100000"]
  ];
  for (const [value, expected] of evenGolden) {
    const encoded = new EvenRodehInteger(value);
    assert.equal(encoded.getSizeInBits(), expected.length);
    assert.equal(writeBits(encoded), expected);
    assert.equal(readBits(new EvenRodehInteger(), expected).value(), value);
    assert.equal(EvenRodehInteger.sizeInBitsForValue(value), expected.length);
  }
  const levenGolden = [
    [0, "0"], [1, "10"], [2, "1100"], [3, "1101"], [4, "1110000"],
    [5, "1110001"], [6, "1110010"], [7, "1110011"]
  ];
  for (const [value, expected] of levenGolden) {
    const encoded = new LevensteinInteger(value);
    assert.equal(encoded.getSizeInBits(), expected.length);
    assert.equal(writeBits(encoded), expected);
    assert.equal(readBits(new LevensteinInteger(), expected).value(), value);
    assert.equal(LevensteinInteger.sizeInBitsForValue(value), String(expected).length);
  }
  for (let value = 0; value <= 2000; value++) {
    for (const item of [
      [new EvenRodehInteger(value), new EvenRodehInteger()],
      [new LevensteinInteger(value), new LevensteinInteger()]
    ]) {
      const out = new MockBitOutputStream();
      item[0].writeTo(out);
      assert.equal(item[0].getSizeInBits(), out.toString().length);
      assert.equal(item[1].readFrom(new MockBitInputStream(out.toString())).value(), value);
    }
  }
  for (const item of [
    [new EvenRodehInteger(MAX), new EvenRodehInteger()],
    [new LevensteinInteger(MAX), new LevensteinInteger()]
  ]) {
    const out = new MockBitOutputStream();
    item[0].writeTo(out);
    assert.equal(item[0].getSizeInBits(), out.toString().length);
    assert.equal(item[1].readFrom(new MockBitInputStream(out.toString())).value(), MAX);
  }
  assert.throws(() => new EvenRodehInteger(-1), InvalidArgumentError);
  assert.throws(() => new LevensteinInteger(-1), InvalidArgumentError);
  const even = new EvenRodehInteger(8);
  assert.equal(even.equals(new EvenRodehInteger(8)), true);
  assert.equal(even.equals(8), true);
  assert.equal(even.equals(null), false);
  assert.equal(even.toString(), "8");
  const leven = new LevensteinInteger(8);
  assert.equal(leven.equals(new LevensteinInteger(8)), true);
  assert.equal(leven.equals(8), true);
  assert.equal(leven.equals("8"), false);
  assert.equal(leven.toString(), "8");
});

test("PrimitivesCodes: TabooInteger patterns, vectors and round trips", () => {
  const tInt = new TabooInteger(5);
  assert.equal(tInt.value(), 5);
  assert.equal(tInt.getTabooPattern().value(), 2);
  const tIntBase = new TabooInteger(7, 10);
  assert.equal(tIntBase.value(), 7);
  assert.equal(tIntBase.getTabooPattern().value(), 10);
  const pattern = new UnsignedInteger(15, 4);
  const tIntPattern = new TabooInteger(8, pattern);
  assert.equal(tIntPattern.value(), 8);
  assert.equal(tIntPattern.getTabooPattern().equals(pattern), true);
  assert.throws(() => new TabooInteger(-1, 10), InvalidArgumentError);
  assert.throws(() => new TabooInteger(1, null), InvalidArgumentError);
  assert.throws(() => new TabooInteger(1, new UnsignedInteger(0, 0)), InvalidArgumentError);

  assert.equal(new TabooInteger(0).getSizeInBits(), 2);
  assert.equal(new TabooInteger(1).getSizeInBits(), 4);
  assert.equal(new TabooInteger(3).getSizeInBits(), 4);
  assert.equal(new TabooInteger(4).getSizeInBits(), 6);
  const t12 = new TabooInteger(12, 5);
  assert.equal(t12.getSizeInBits(), 9);

  const defaultReader = new TabooInteger(0);
  assert.equal(readBits(defaultReader, "10").value(), 0);
  assert.equal(readBits(defaultReader, "0010").value(), 1);
  assert.equal(readBits(defaultReader, "0110").value(), 2);
  assert.equal(readBits(defaultReader, "1110").value(), 3);
  assert.equal(readBits(defaultReader, "000010").value(), 4);
  const base3Reader = new TabooInteger(0, 3);
  assert.equal(readBits(base3Reader, "11").value(), 0);
  assert.equal(readBits(base3Reader, "0011").value(), 1);
  assert.equal(readBits(base3Reader, "0111").value(), 2);
  assert.equal(readBits(base3Reader, "1011").value(), 3);
  assert.equal(readBits(base3Reader, "000011").value(), 4);
  const base0Reader = new TabooInteger(0, new UnsignedInteger(0, 2));
  assert.equal(readBits(base0Reader, "00").value(), 0);
  assert.equal(readBits(base0Reader, "0100").value(), 1);
  assert.equal(readBits(base0Reader, "1000").value(), 2);
  assert.equal(readBits(base0Reader, "1100").value(), 3);

  const out = new MockBitOutputStream();
  new TabooInteger(0).writeTo(out);
  assert.equal(out.toString(), "10");
  new TabooInteger(1).writeTo(out);
  assert.equal(out.toString(), "100010");
  new TabooInteger(2).writeTo(out);
  assert.equal(out.toString(), "1000100110");
  new TabooInteger(3).writeTo(out);
  assert.equal(out.toString(), "10001001101110");
  new TabooInteger(4).writeTo(out);
  assert.equal(out.toString(), "10001001101110000010");

  const out3 = new MockBitOutputStream();
  new TabooInteger(0, 3).writeTo(out3);
  assert.equal(out3.toString(), "11");
  new TabooInteger(1, 3).writeTo(out3);
  assert.equal(out3.toString(), "110011");
  new TabooInteger(2, 3).writeTo(out3);
  assert.equal(out3.toString(), "1100110111");

  const out0 = new MockBitOutputStream();
  new TabooInteger(0, new UnsignedInteger(0, 2)).writeTo(out0);
  assert.equal(out0.toString(), "00");
  new TabooInteger(1, new UnsignedInteger(0, 2)).writeTo(out0);
  assert.equal(out0.toString(), "000100");

  const unary1 = new MockBitOutputStream();
  new TabooInteger(3, new UnsignedInteger(1, 1)).writeTo(unary1);
  assert.equal(unary1.toString(), "0001");
  const unary0 = new MockBitOutputStream();
  new TabooInteger(3, new UnsignedInteger(0, 1)).writeTo(unary0);
  assert.equal(unary0.toString(), "1110");

  for (let value = 0; value <= 120; value++) {
    for (const patternValue of [2, 3, 4, 5, 10]) {
      const original = new TabooInteger(value, patternValue);
      const encodedOut = new MockBitOutputStream();
      original.writeTo(encodedOut);
      assert.equal(original.getSizeInBits(), encodedOut.toString().length);
      const decoded = new TabooInteger(0, patternValue)
        .readFrom(new MockBitInputStream(encodedOut.toString()));
      assert.equal(decoded.value(), value);
    }
  }
  for (let value = 0; value <= 20; value++) {
    const unary = new TabooInteger(value, new UnsignedInteger(1, 1));
    const encodedOut = new MockBitOutputStream();
    unary.writeTo(encodedOut);
    assert.equal(unary.getSizeInBits(), encodedOut.toString().length);
    assert.equal(
      readBits(new TabooInteger(0, new UnsignedInteger(1, 1)), encodedOut.toString()).value(),
      value
    );
  }
  const taboo = new TabooInteger(5, 10);
  assert.equal(taboo.equals(new TabooInteger(5, 10)), true);
  assert.equal(taboo.equals(5), true);
  assert.equal(taboo.equals((5)), true);
  assert.equal(taboo.equals("5"), false);
  assert.equal(taboo.toString(), "5");
});

test("PrimitivesCodes: EscapeInteger vectors, configured blocks and limits", () => {
  assert.equal(writeBits(new EscapeInteger(0, 3, 7)), "000");
  assert.equal(writeBits(new EscapeInteger(6, 3, 7)), "110");
  assert.equal(writeBits(new EscapeInteger(7, 3, 7)), "1110000000");
  assert.equal(writeBits(new EscapeInteger(8, 3, 7)), "1110000001");
  assert.equal(writeBits(new EscapeInteger(134, 3, 7)), "1111111111");
  assert.equal(writeBits(new EscapeInteger(0, 1)), "0");
  assert.equal(writeBits(new EscapeInteger(1, 1, 1, 1)), "10");
  assert.equal(writeBits(new EscapeInteger(3, 1, 1, 1)), "111");

  const reader = new EscapeInteger(0, 3, 7);
  assert.equal(readBits(reader, "000").value(), 0);
  assert.equal(readBits(reader, "110").value(), 6);
  assert.equal(readBits(reader, "1110000000").value(), 7);
  assert.equal(readBits(reader, "1111111111").value(), 134);

  for (let value = 0; value <= 134; value++) {
    const encoded = new EscapeInteger(value, 3, 7);
    const out = new MockBitOutputStream();
    encoded.writeTo(out);
    assert.equal(encoded.getSizeInBits(), out.toString().length);
    assert.equal(readBits(new EscapeInteger(0, 3, 7), out.toString()).value(), value);
  }
  for (let value = 0; value <= 600; value++) {
    const encoded = new EscapeInteger(value, [8, 8, 32]);
    const out = new MockBitOutputStream();
    encoded.writeTo(out);
    assert.equal(encoded.getSizeInBits(), out.toString().length);
    assert.equal(readBits(new EscapeInteger(0, 8, 8, 32), out.toString()).value(), value);
  }
  assert.equal(EscapeInteger.sizeInBitsForValue(134, 3, 7), 10);
  assert.equal(EscapeInteger.sizeInBitsForValue(134, [3, 7]), 10);
  assert.deepEqual(new EscapeInteger(1, 3, 7).getBlockBits(), [3, 7]);
  const copy = new EscapeInteger(1, 3, 7).getBlockBits();
  copy.push(9);
  assert.deepEqual(new EscapeInteger(1, 3, 7).getBlockBits(), [3, 7]);

  assert.throws(() => new EscapeInteger(135, 3, 7).getSizeInBits(), InvalidArgumentError);
  assert.throws(() => new EscapeInteger(135, 3, 7).writeTo(new MockBitOutputStream()), InvalidArgumentError);
  assert.throws(() => EscapeInteger.sizeInBitsForValue(135, 3, 7), InvalidArgumentError);
  assert.throws(() => new EscapeInteger(0, 0), InvalidArgumentError);
  assert.throws(() => new EscapeInteger(0), InvalidArgumentError);
  assert.throws(() => new EscapeInteger(0, []), InvalidArgumentError);
  assert.throws(() => new EscapeInteger(-1, 3, 7), InvalidArgumentError);
  const escape = new EscapeInteger(6, 3, 7);
  assert.equal(escape.equals(new EscapeInteger(6, 8)), true);
  assert.equal(escape.equals(6), true);
  assert.equal(escape.equals(null), false);
  assert.equal(escape.toString(), "6");
});

test("PrimitivesCodes: StartStopInteger vectors, stages and large widths", () => {
  assert.equal(writeBits(new StartStopInteger(0, 2, 3)), "100");
  assert.equal(writeBits(new StartStopInteger(3, 2, 3)), "111");
  assert.equal(writeBits(new StartStopInteger(4, 2, 3)), "000000");
  assert.equal(writeBits(new StartStopInteger(35, 2, 3)), "011111");
  assert.equal(writeBits(new StartStopInteger(5, 2, 2, 2)), "010001");
  assert.equal(writeBits(new StartStopInteger(20, 2, 2, 2)), "00000000");
  assert.equal(writeBits(new StartStopInteger(2, 2)), "10");

  assert.equal(readBits(new StartStopInteger([2, 3]), "100").value(), 0);
  assert.equal(readBits(new StartStopInteger([2, 3]), "000000").value(), 4);
  assert.equal(readBits(new StartStopInteger(0, [2, 3]), "011111").value(), 35);
  assert.equal(readBits(new StartStopInteger([2, 2, 2]), "010001").value(), 5);
  assert.equal(readBits(new StartStopInteger([2, 2, 2]), "00000000").value(), 20);
  assert.equal(readBits(new StartStopInteger([2]), "10").value(), 2);
  assert.equal(new StartStopInteger([2, 3]).value(), 0);

  for (let value = 0; value <= 83; value++) {
    const encoded = new StartStopInteger(value, 2, 2, 2);
    const out = new MockBitOutputStream();
    encoded.writeTo(out);
    assert.equal(encoded.getSizeInBits(), out.toString().length);
    assert.equal(readBits(new StartStopInteger([2, 2, 2]), out.toString()).value(), value);
  }
  for (let value = 0; value <= 1031; value++) {
    const encoded = new StartStopInteger(value, 3, 7);
    const out = new MockBitOutputStream();
    encoded.writeTo(out);
    assert.equal(encoded.getSizeInBits(), out.toString().length);
    assert.equal(readBits(new StartStopInteger([3, 7]), out.toString()).value(), value);
  }
  assert.equal(readBits(new StartStopInteger([3]), writeBits(new StartStopInteger(7, 3))).value(), 7);
  assert.equal(
    readBits(new StartStopInteger([63]), writeBits(new StartStopInteger(MAX, 63))).value(), MAX
  );
  assert.equal(StartStopInteger.sizeInBitsForValue(5, 2, 2, 2), 6);
  assert.equal(StartStopInteger.sizeInBitsForValue(5, [2, 2, 2]), 6);

  const zeroWidth = new StartStopInteger(0, 0);
  assert.equal(zeroWidth.getSizeInBits(), 0);
  assert.equal(writeBits(zeroWidth), "");
  assert.equal(readBits(new StartStopInteger([0]), "").value(), 0);

  assert.throws(() => new StartStopInteger(36, 2, 3), InvalidArgumentError);
  assert.throws(() => new StartStopInteger(-1, 2, 3), InvalidArgumentError);
  assert.throws(() => new StartStopInteger(0), InvalidArgumentError);
  assert.throws(() => new StartStopInteger(0, []), InvalidArgumentError);
  assert.throws(() => new StartStopInteger(0, -1, 2), InvalidArgumentError);
  assert.throws(() => new StartStopInteger(0, 40, 24), InvalidArgumentError);
  assert.throws(() => new StartStopInteger(0, 63, 1), InvalidArgumentError);
  assert.throws(() => new StartStopInteger(0, 1.5), InvalidArgumentError);
  assert.throws(() => StartStopInteger.sizeInBitsForValue(-1, 2, 3), InvalidArgumentError);
  assert.throws(() => StartStopInteger.sizeInBitsForValue(0, []), InvalidArgumentError);

  const startStop = new StartStopInteger(35, 2, 3);
  assert.equal(startStop.equals(new StartStopInteger(35, 2, 3)), true);
  assert.equal(startStop.equals(35), true);
  assert.equal(startStop.equals(null), false);
  assert.equal(startStop.equals("35"), false);
  assert.equal(startStop.toString(), "35");
});

test("PrimitivesCodes: GolombUtil helpers and truncated binary coverage", () => {
  assert.equal(ceilLog2(1), 0);
  assert.equal(ceilLog2(2), 1);
  assert.equal(ceilLog2(3), 2);
  assert.equal(ceilLog2(4), 2);
  assert.equal(ceilLog2(5), 3);
  assert.equal(ceilLog2(8), 3);
  assert.equal(ceilLog2(MAX - 1), 53);
  assert.equal(GolombUtil.ceilLog2(13), ceilLog2(13));
  assert.throws(() => ceilLog2(0), InvalidArgumentError);
  assert.throws(() => ceilLog2(-1), InvalidArgumentError);

  assert.equal(threshold(0, 5), 0);
  assert.equal(threshold(-1, 5), 0);
  assert.equal(threshold(2, 3), 1);
  assert.equal(threshold(3, 5), 3);
  assert.equal(threshold(3, 4), 4);
  assert.equal(GolombUtil.threshold(2, 3), 1);

  assert.equal(truncatedBinarySizeInBits(0, 3), 1);
  assert.equal(truncatedBinarySizeInBits(1, 3), 2);
  assert.equal(truncatedBinarySizeInBits(2, 3), 2);
  assert.equal(truncatedBinarySizeInBits(0, 4), 2);
  assert.equal(truncatedBinarySizeInBits(3, 4), 2);
  assert.equal(truncatedBinarySizeInBits(0, 1), 0);
  assert.equal(GolombUtil.truncatedBinarySizeInBits(1, 3), 2);

  for (const divisor of [1, 2, 3, 4, 5, 7, 8, 13, 32, 100]) {
    const limit = Math.min(divisor, 40);
    for (let remainder = 0; remainder < limit; remainder++) {
      const output = new MockBitOutputStream();
      writeTruncatedBinary(output, remainder, divisor);
      assert.equal(output.toString().length, truncatedBinarySizeInBits(remainder, divisor));
      assert.equal(readTruncatedBinary(new MockBitInputStream(output.toString()), divisor), remainder);
    }
  }
  const largeDivisor = Math.pow(2, 52) + 1;
  const largeThreshold = Math.pow(2, 52) - 1;
  for (const remainder of [0, largeThreshold - 1, largeThreshold, largeDivisor - 1]) {
    const output = new MockBitOutputStream();
    writeTruncatedBinary(output, remainder, largeDivisor);
    assert.equal(
      readTruncatedBinary(new MockBitInputStream(output.toString()), largeDivisor),
      remainder
    );
  }

  for (const parameter of [0, 1, 2, 3, 5, 52, 62]) {
    for (const value of [0, 1, 2, 7, 8, 31, 1000, MAX]) {
      const output = new MockBitOutputStream();
      writeGammaWithRawRemainder(output, value, parameter);
      assert.equal(writeBits(new ExponentialGolombInteger(value, parameter)), output.toString());
    }
  }
  assert.throws(() => writeGammaWithRawRemainder(new MockBitOutputStream(), 1, -1), InvalidArgumentError);
  assert.throws(() => writeGammaWithRawRemainder(new MockBitOutputStream(), 1, 64), InvalidArgumentError);

  assert.equal(checkedCombine(1, 3, 2), 5);
  assert.equal(checkedCombine(0, 1, MAX), MAX);
  assert.equal(GolombUtil.checkedCombine(2, 4, 1), 9);
  assert.throws(() => checkedCombine(MAX, 2, 0), InvalidArgumentError);
  assert.throws(() => checkedCombine(1, MAX, 1), InvalidArgumentError);
  assert.throws(() => checkedCombine(1, 0, 0), InvalidArgumentError);
  assert.equal(GolombUtil.writeTruncatedBinary instanceof Function, true);
});
