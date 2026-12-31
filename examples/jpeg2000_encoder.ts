import {
  Base128Varint,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  Decimal,
  DiscreteWaveletTransform,
  InvalidArgumentError,
  RangeCodec,
  ScalarQuantizer,
  UnsignedInteger
} from "dcp-js";
import { roundClampByte } from "./image_support.js";

export const JPEG2000_MAGIC_BYTES = new Uint8Array([0x44, 0x43, 0x50, 0x4a, 0x32, 0x4b, 0x01]);
export const Jpeg2000Magic = "DCPJ2K\u0001";

function isIntegerValue(value: number): boolean {
  return typeof value === "number" && isFinite(value) && Math.floor(value) === value;
}

function pad(size: number, levels: number): number {
  const multiple = 1 << levels;
  return Math.floor((size + multiple - 1) / multiple) * multiple;
}

function forward2D(data: number[], width: number, height: number): void {
  for (let y = 0; y < height; y++) {
    const row: number[] = [];
    for (let x = 0; x < width; x++) {
      row.push(data[y * width + x]);
    }
    const transformed = DiscreteWaveletTransform.lift97Forward(row);
    for (let x = 0; x < width; x++) {
      data[y * width + x] = transformed[x];
    }
  }
  for (let x = 0; x < width; x++) {
    const column: number[] = [];
    for (let y = 0; y < height; y++) {
      column.push(data[y * width + x]);
    }
    const transformed = DiscreteWaveletTransform.lift97Forward(column);
    for (let y = 0; y < height; y++) {
      data[y * width + x] = transformed[y];
    }
  }
}

function inverse2D(data: number[], width: number, height: number): void {
  for (let x = 0; x < width; x++) {
    const column: number[] = [];
    for (let y = 0; y < height; y++) {
      column.push(data[y * width + x]);
    }
    const inverse = DiscreteWaveletTransform.lift97Inverse(column);
    for (let y = 0; y < height; y++) {
      data[y * width + x] = inverse[y];
    }
  }
  for (let y = 0; y < height; y++) {
    const row: number[] = [];
    for (let x = 0; x < width; x++) {
      row.push(data[y * width + x]);
    }
    const inverse = DiscreteWaveletTransform.lift97Inverse(row);
    for (let x = 0; x < width; x++) {
      data[y * width + x] = inverse[x];
    }
  }
}

function forwardLevels(
  data: number[],
  width: number,
  height: number,
  levels: number
): void {
  if (levels === 0) {
    return;
  }
  forward2D(data, width, height);
  const halfWidth = Math.floor(width / 2);
  const halfHeight = Math.floor(height / 2);
  const approximation: number[] = [];
  for (let y = 0; y < halfHeight; y++) {
    for (let x = 0; x < halfWidth; x++) {
      approximation.push(data[y * width + x]);
    }
  }
  forwardLevels(approximation, halfWidth, halfHeight, levels - 1);
  for (let y = 0; y < halfHeight; y++) {
    for (let x = 0; x < halfWidth; x++) {
      data[y * width + x] = approximation[y * halfWidth + x];
    }
  }
}

function inverseLevels(
  data: number[],
  width: number,
  height: number,
  levels: number
): void {
  if (levels === 0) {
    return;
  }
  const halfWidth = Math.floor(width / 2);
  const halfHeight = Math.floor(height / 2);
  const approximation: number[] = [];
  for (let y = 0; y < halfHeight; y++) {
    for (let x = 0; x < halfWidth; x++) {
      approximation.push(data[y * width + x]);
    }
  }
  inverseLevels(approximation, halfWidth, halfHeight, levels - 1);
  for (let y = 0; y < halfHeight; y++) {
    for (let x = 0; x < halfWidth; x++) {
      data[y * width + x] = approximation[y * halfWidth + x];
    }
  }
  inverse2D(data, width, height);
}

function toVarints(values: number[]): Uint8Array {
  const output = new ByteArrayBitOutputStream();
  for (let index = 0; index < values.length; index++) {
    const value = values[index];
    if (!isIntegerValue(value) || value < -2147483648 || value > 2147483647) {
      throw new InvalidArgumentError("Varint value must be an integer: " + value);
    }
    Base128Varint.writeSigned(output, value);
  }
  return output.toBytes();
}

function fromVarints(data: Uint8Array, count: number): number[] {
  if (data === null || data === undefined) {
    throw new InvalidArgumentError("Data must not be null.");
  }
  if (!isIntegerValue(count) || count < 0) {
    throw new InvalidArgumentError("Count must be non-negative.");
  }
  const input = new ByteArrayBitInputStream(data);
  const result: number[] = [];
  for (let index = 0; index < count; index++) {
    const beforeBytes = input.metrics().getBytesRead();
    let decoded: number;
    try {
      decoded = Base128Varint.readSigned(input);
    } catch (_error) {
      throw new InvalidArgumentError("Truncated varint stream.");
    }
    if (input.metrics().getBytesRead() - beforeBytes > 5) {
      throw new InvalidArgumentError("Varint too long.");
    }
    if (decoded < -2147483648 || decoded > 2147483647) {
      throw new InvalidArgumentError("Varint value is out of int range.");
    }
    result.push(decoded);
  }
  return result;
}

function encodeRange(data: Uint8Array): Uint8Array {
  const output = new ByteArrayBitOutputStream();
  const input = new ByteArrayBitInputStream(data);
  new RangeCodec().encodeTo(output, input, data.length);
  return output.toBytes();
}

function decodeRange(encoded: Uint8Array, length: number): Uint8Array {
  const output = new ByteArrayBitOutputStream();
  const input = new ByteArrayBitInputStream(encoded);
  new RangeCodec().decodeFrom(input, output, length);
  return output.toBytes();
}

function readBytesExact(input: ByteArrayBitInputStream, count: number): Uint8Array {
  const result = new Uint8Array(count);
  input.readBytes(result);
  return result;
}

function bytesEqual(first: Uint8Array, second: Uint8Array): boolean {
  if (first.length !== second.length) {
    return false;
  }
  for (let index = 0; index < first.length; index++) {
    if ((first[index] & 0xff) !== (second[index] & 0xff)) {
      return false;
    }
  }
  return true;
}

function readPayloadLength(input: ByteArrayBitInputStream): number {
  const value = new UnsignedInteger(32).readFrom(input).value();
  if (value > 0x7fffffff) {
    throw new InvalidArgumentError("Invalid JPEG 2000 example header.");
  }
  return value;
}

function normalizeEncoded(
  encoded: Uint8Array | ArrayLike<number> | null | undefined
): Uint8Array | null {
  if (encoded === null || encoded === undefined) {
    return null;
  }
  if (encoded instanceof Uint8Array) {
    return encoded;
  }
  const result = new Uint8Array(encoded.length);
  for (let index = 0; index < encoded.length; index++) {
    result[index] = encoded[index] & 0xff;
  }
  return result;
}

export class Jpeg2000Encoder {
  private constructor() {}

  public static encode(
    width: number,
    height: number,
    pixels: ArrayLike<number> | null | undefined,
    levels: number,
    quantizationStep: number
  ): Uint8Array {
    if (
      !isIntegerValue(width) ||
      !isIntegerValue(height) ||
      width <= 0 ||
      height <= 0 ||
      width > 0xffff ||
      height > 0xffff ||
      pixels === null ||
      pixels === undefined ||
      pixels.length !== width * height
    ) {
      throw new InvalidArgumentError("Invalid grayscale image dimensions.");
    }
    if (!isIntegerValue(levels) || levels < 1 || levels > 4) {
      throw new InvalidArgumentError("Wavelet levels must be in range 1-4.");
    }
    if (
      typeof quantizationStep !== "number" ||
      !isFinite(quantizationStep) ||
      quantizationStep <= 0
    ) {
      throw new InvalidArgumentError("Quantization step must be positive and finite.");
    }
    const paddedWidth = pad(width, levels);
    const paddedHeight = pad(height, levels);
    const coefficients: number[] = [];
    for (let y = 0; y < paddedHeight; y++) {
      const sourceY = Math.min(height - 1, y);
      for (let x = 0; x < paddedWidth; x++) {
        const sourceX = Math.min(width - 1, x);
        coefficients.push(pixels[sourceY * width + sourceX] & 0xff);
      }
    }
    forwardLevels(coefficients, paddedWidth, paddedHeight, levels);
    const quantized = ScalarQuantizer.quantize(coefficients, quantizationStep) as number[];
    const varints = toVarints(quantized);
    const compressed = encodeRange(varints);

    const output = new ByteArrayBitOutputStream();
    output.writeBytes(JPEG2000_MAGIC_BYTES);
    new UnsignedInteger(width, 16).writeTo(output);
    new UnsignedInteger(height, 16).writeTo(output);
    new UnsignedInteger(levels, 8).writeTo(output);
    new Decimal(quantizationStep).writeTo(output);
    new UnsignedInteger(varints.length, 32).writeTo(output);
    new UnsignedInteger(compressed.length, 32).writeTo(output);
    output.writeBytes(compressed);
    return output.toBytes();
  }

  public static decode(
    encodedInput: Uint8Array | ArrayLike<number> | null | undefined
  ): number[] {
    const encoded = normalizeEncoded(encodedInput);
    if (encoded === null || encoded.length < JPEG2000_MAGIC_BYTES.length) {
      throw new InvalidArgumentError("Invalid JPEG 2000 example stream.");
    }
    let width = 0;
    let height = 0;
    let levels = 0;
    let step = 0;
    let varintLength = 0;
    let compressedLength = 0;
    let compressed: Uint8Array;
    const input = new ByteArrayBitInputStream(encoded);
    try {
      const magic = readBytesExact(input, JPEG2000_MAGIC_BYTES.length);
      if (!bytesEqual(magic, JPEG2000_MAGIC_BYTES)) {
        throw new InvalidArgumentError("Invalid JPEG 2000 example stream.");
      }
      width = new UnsignedInteger(16).readFrom(input).value();
      height = new UnsignedInteger(16).readFrom(input).value();
      levels = new UnsignedInteger(8).readFrom(input).value();
      step = new Decimal().readFrom(input).doubleValue();
      varintLength = readPayloadLength(input);
      compressedLength = readPayloadLength(input);
      if (
        width < 1 ||
        height < 1 ||
        levels < 1 ||
        levels > 4 ||
        !isFinite(step) ||
        step <= 0
      ) {
        throw new InvalidArgumentError("Invalid JPEG 2000 example header.");
      }
      if (compressedLength > input.available()) {
        throw new InvalidArgumentError("Invalid JPEG 2000 example header.");
      }
      compressed = readBytesExact(input, compressedLength);
    } catch (error) {
      if (error instanceof InvalidArgumentError) {
        throw error;
      }
      throw new InvalidArgumentError("Invalid JPEG 2000 example stream.");
    }
    const paddedWidth = pad(width, levels);
    const paddedHeight = pad(height, levels);
    const coefficientCount = paddedWidth * paddedHeight;
    if (
      varintLength < coefficientCount ||
      varintLength > 5 * coefficientCount
    ) {
      throw new InvalidArgumentError("Invalid JPEG 2000 example header.");
    }
    let varints: Uint8Array;
    try {
      varints = decodeRange(compressed, varintLength);
    } catch (_error) {
      throw new InvalidArgumentError("Invalid JPEG 2000 example stream.");
    }
    const quantized = fromVarints(varints, coefficientCount);
    const coefficients = ScalarQuantizer.dequantize(quantized, step) as number[];
    inverseLevels(coefficients, paddedWidth, paddedHeight, levels);
    const pixels: number[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        pixels.push(roundClampByte(coefficients[y * paddedWidth + x]));
      }
    }
    return pixels;
  }
}

export function encodeJpeg2000(
  width: number,
  height: number,
  pixels: ArrayLike<number> | null | undefined,
  levels: number,
  quantizationStep: number
): Uint8Array {
  return Jpeg2000Encoder.encode(width, height, pixels, levels, quantizationStep);
}

export function decodeJpeg2000(
  encoded: Uint8Array | ArrayLike<number> | null | undefined
): number[] {
  return Jpeg2000Encoder.decode(encoded);
}

export default Jpeg2000Encoder;
