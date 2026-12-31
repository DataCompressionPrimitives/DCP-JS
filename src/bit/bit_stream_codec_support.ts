import { BITS_IN_A_BYTE, BITS_IN_A_LONG, INTEGER_MAX_VALUE } from "../constants.js";
import { IndexOutOfBoundsError, InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { SAFE_INTEGER_BITS, UnsignedInteger } from "../primitives/unsigned_integer.js";
import { Integer } from "../primitives/integer.js";
import { BigUnsignedInteger } from "../primitives/big_unsigned_integer.js";
import { BigInteger } from "../primitives/big_integer.js";
import { Decimal } from "../primitives/decimal.js";

/** Read an unsigned fixed-width bit pattern into a JavaScript number (up to 53 bits). */
export function readUnsignedLong(bitInputStream: BitInputStream, sizeInBits: number): number {
  if (bitInputStream === null || bitInputStream === undefined) {
    throw new InvalidArgumentError("BitInputStream is null.");
  }
  if (sizeInBits < 0) {
    throw new InvalidArgumentError("Size cannot be negative. Size: " + sizeInBits);
  }
  if (sizeInBits > SAFE_INTEGER_BITS) {
    throw new InvalidArgumentError("Size exceeds safe integer width. Size: " + sizeInBits);
  }
  let value = 0;
  for (let bitIter = 0; bitIter < sizeInBits; bitIter++) {
    value = value * 2 + bitInputStream.readBit().intValue();
  }
  return value;
}

/** Write an unsigned fixed-width bit pattern from a JavaScript number (up to 53 bits). */
export function writeUnsignedLong(bitOutputStream: BitOutputStream, value: number, sizeInBits: number): void {
  if (bitOutputStream === null || bitOutputStream === undefined) {
    throw new InvalidArgumentError("BitOutputStream is null.");
  }
  if (sizeInBits < 0) {
    throw new InvalidArgumentError("Size cannot be negative. Size: " + sizeInBits);
  }
  if (sizeInBits > SAFE_INTEGER_BITS) {
    throw new InvalidArgumentError("Size exceeds safe integer width. Size: " + sizeInBits);
  }
  if (value < 0 || Math.floor(value) !== value) {
    throw new InvalidArgumentError("Value must be a non-negative integer. Value: " + value);
  }
  if (sizeInBits < SAFE_INTEGER_BITS && value >= Math.pow(2, sizeInBits)) {
    throw new InvalidArgumentError("Value exceeds width. Value: " + value + " Width: " + sizeInBits);
  }
  for (let bitIter = sizeInBits - 1; bitIter >= 0; bitIter--) {
    const bitValue = Math.floor(value / Math.pow(2, bitIter)) % 2;
    bitOutputStream.writeBit(bitValue === 1 ? Bit.TRUE : Bit.FALSE);
  }
}

/** Writes unsigned to the output. */
export function writeUnsigned(bitOutputStream: BitOutputStream, value: number, sizeInBits: number): void {
  if (sizeInBits <= BITS_IN_A_LONG - 1) {
    new UnsignedInteger(value, sizeInBits).writeTo(bitOutputStream);
  } else {
    writeUnsignedLong(bitOutputStream, value, sizeInBits);
  }
}

/** Reads unsigned from the input. */
export function readUnsigned(bitInputStream: BitInputStream, sizeInBits: number): number {
  if (sizeInBits <= BITS_IN_A_LONG - 1) {
    return new UnsignedInteger(sizeInBits).readFrom(bitInputStream).value();
  }
  return readUnsignedLong(bitInputStream, sizeInBits);
}

/** Provides the checkedIntLength operation. */
export function checkedIntLength(hint: number | null | undefined, codecName: string): number {
  if (hint === null || hint === undefined || hint < 0) {
    throw new InvalidArgumentError(codecName + " length hint must be non-negative.");
  }
  if (Math.floor(hint) !== hint) {
    throw new InvalidArgumentError(codecName + " length hint must be an integer.");
  }
  if (hint > INTEGER_MAX_VALUE) {
    throw new InvalidArgumentError(codecName + " length hint exceeds " + INTEGER_MAX_VALUE + ". Value: " + hint);
  }
  return hint;
}

/** Reads bytes from the input. */
export function readBytes(bitInputStream: BitInputStream, count: number): Uint8Array {
  if (count < 0) throw new InvalidArgumentError("Negative byte count: " + count);
  const bytes = new Uint8Array(count);
  bitInputStream.readBytes(bytes, 0, count);
  return bytes;
}

/** Writes bytes to the output. */
export function writeBytes(bitOutputStream: BitOutputStream, bytes: Uint8Array): void {
  bitOutputStream.writeBytes(bytes, 0, bytes.length);
}

/** Writes int to the output. */
export function writeInt(bitOutputStream: BitOutputStream, value: number): void {
  writeUnsignedLong(bitOutputStream, value < 0 ? value + 4294967296 : value, 32);
}

/** Reads int from the input. */
export function readInt(bitInputStream: BitInputStream): number {
  const value = readUnsignedLong(bitInputStream, 32);
  return value >= 2147483648 ? value - 4294967296 : value;
}

/** Reads little endian from the input. */
export function readLittleEndian(bitInputStream: BitInputStream, byteCount: number): number {
  if (bitInputStream === null || bitInputStream === undefined) {
    throw new InvalidArgumentError("BitInputStream must not be null.");
  }
  if (byteCount < 0 || byteCount > BITS_IN_A_LONG / BITS_IN_A_BYTE || byteCount > 6) {
    throw new InvalidArgumentError("Byte count must be in range 0-6. Byte count: " + byteCount);
  }
  let value = 0;
  for (let byteIter = 0; byteIter < byteCount; byteIter++) {
    value += (bitInputStream.readByte() & 0xff) * Math.pow(256, byteIter);
  }
  return value;
}

/** Writes little endian to the output. */
export function writeLittleEndian(bitOutputStream: BitOutputStream, value: number, byteCount: number): void {
  if (bitOutputStream === null || bitOutputStream === undefined) {
    throw new InvalidArgumentError("BitOutputStream must not be null.");
  }
  if (byteCount < 0 || byteCount > BITS_IN_A_LONG / BITS_IN_A_BYTE || byteCount > 6) {
    throw new InvalidArgumentError("Byte count must be in range 0-6. Byte count: " + byteCount);
  }
  let remaining = value;
  for (let byteIter = 0; byteIter < byteCount; byteIter++) {
    bitOutputStream.writeByte(remaining % 256);
    remaining = Math.floor(remaining / 256);
  }
}

/** Validates the arguments and throws a DCP error when invalid. */
export function validateRange(values: ArrayLike<unknown> | null | undefined, offset: number, count: number): void {
  if (values === null || values === undefined) throw new InvalidArgumentError("Values must not be null.");
  if (offset < 0 || count < 0 || offset > values.length - count) {
    throw new InvalidArgumentError("Invalid range. Offset: " + offset + ", count: " + count + ", length: " + values.length);
  }
}

/** Validates the arguments and throws a DCP error when invalid. */
export function validateIndexRange(start: number, length: number, size: number, label: string): void {
  if (start < 0 || length < 0 || start + length > size) {
    throw new IndexOutOfBoundsError("Invalid " + label + " range.");
  }
}


/** Writes a signed integer using sign-magnitude representation. */
export function writeSigned(bitOutputStream: BitOutputStream, value: number, sizeInBits: number): void {
  if (sizeInBits <= SAFE_INTEGER_BITS + 1) {
    new Integer(value, sizeInBits).writeTo(bitOutputStream);
  } else {
    new BigInteger(value, sizeInBits).writeTo(bitOutputStream);
  }
}

/** Reads a signed integer using sign-magnitude representation. */
export function readSigned(bitInputStream: BitInputStream, sizeInBits: number): number {
  if (sizeInBits <= SAFE_INTEGER_BITS + 1) {
    return new Integer(sizeInBits).readFrom(bitInputStream).value();
  }
  return new BigInteger(sizeInBits).readFrom(bitInputStream).toNumber();
}

/** Validates a fixed-width bit count. */
export function validateFixedWidth(width: number): void {
  if (width < 0 || width > BITS_IN_A_LONG || Math.floor(width) !== width) {
    throw new InvalidArgumentError("Fixed width must be in range 0-" + BITS_IN_A_LONG + ". Width: " + width);
  }
}

/** Writes one value in a fixed-width unsigned field (0-64 bits). */
export function writeFixedWidth(bitOutputStream: BitOutputStream, value: number, width: number): void {
  validateFixedWidth(width);
  if (width <= SAFE_INTEGER_BITS) {
    writeUnsignedLong(bitOutputStream, value, width);
  } else {
    new BigUnsignedInteger(value, width).writeTo(bitOutputStream);
  }
}

/** Reads one value from a fixed-width unsigned field (0-64 bits). */
export function readFixedWidth(bitInputStream: BitInputStream, width: number): number {
  validateFixedWidth(width);
  if (width <= SAFE_INTEGER_BITS) {
    return readUnsignedLong(bitInputStream, width);
  }
  return new BigUnsignedInteger(width).readFrom(bitInputStream).toNumber();
}

/** Writes an array of fixed-width unsigned values. */
export function writeFixedWidthValues(bitOutputStream: BitOutputStream, values: ArrayLike<number>, offset: number, count: number, width: number): void {
  validateFixedWidth(width);
  validateRange(values, offset, count);
  for (let index = 0; index < count; index++) {
    writeFixedWidth(bitOutputStream, values[offset + index], width);
  }
}

/** Reads an array of fixed-width unsigned values. */
export function readFixedWidthValues(bitInputStream: BitInputStream, count: number, width: number): number[] {
  if (count < 0) throw new InvalidArgumentError("Negative value count: " + count);
  validateFixedWidth(width);
  const values: number[] = [];
  for (let index = 0; index < count; index++) {
    values.push(readFixedWidth(bitInputStream, width));
  }
  return values;
}

/** Writes a double using the DCP Decimal primitive. */
export function writeDouble(bitOutputStream: BitOutputStream, value: number): void {
  new Decimal(value).writeTo(bitOutputStream);
}

/** Reads a double using the DCP Decimal primitive. */
export function readDouble(bitInputStream: BitInputStream): number {
  return new Decimal().readFrom(bitInputStream).doubleValue();
}

/** Writes a framed array of doubles (32-bit count prefix). */
export function writeDoubles(bitOutputStream: BitOutputStream, values: ArrayLike<number> | null | undefined): void {
  if (values === null || values === undefined) throw new InvalidArgumentError("Values must not be null.");
  writeInt(bitOutputStream, values.length);
  for (let index = 0; index < values.length; index++) {
    writeDouble(bitOutputStream, values[index]);
  }
}

/** Reads a framed array of doubles (32-bit count prefix). */
export function readDoubles(bitInputStream: BitInputStream): number[] {
  const count = readInt(bitInputStream);
  if (count < 0) throw new InvalidArgumentError("Negative value count: " + count);
  const values: number[] = [];
  for (let index = 0; index < count; index++) {
    values.push(readDouble(bitInputStream));
  }
  return values;
}

export { BITS_IN_A_BYTE };
