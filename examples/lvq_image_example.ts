import {
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  InvalidArgumentError,
  UnsignedInteger
} from "dcp-js";
import { psnr as computePsnr, roundClampByte } from "./image_support.js";

export interface LvqImageSummary {
  width: number;
  height: number;
  encodedBytes: number;
  rawBytes: number;
  psnr: number;
}

const LEARNING_RATE = 0.15;

function isIntegerValue(value: number): boolean {
  return typeof value === "number" && isFinite(value) && Math.floor(value) === value;
}

function isPositiveInteger(value: number): boolean {
  return isIntegerValue(value) && value > 0;
}

function distance(first: number[], second: number[]): number {
  let sum = 0.0;
  for (let index = 0; index < first.length; index++) {
    const difference = first[index] - second[index];
    sum += difference * difference;
  }
  return Math.sqrt(sum);
}

function nearestCode(block: number[], codebook: number[][]): number {
  let winner = 0;
  let bestDistance = distance(block, codebook[0]);
  for (let code = 1; code < codebook.length; code++) {
    const candidate = distance(block, codebook[code]);
    if (candidate < bestDistance) {
      bestDistance = candidate;
      winner = code;
    }
  }
  return winner;
}

function bitsPerIndex(codeCount: number): number {
  if (codeCount <= 1) {
    return 1;
  }
  let bits = 0;
  let value = codeCount - 1;
  while (value > 0) {
    bits++;
    value = Math.floor(value / 2);
  }
  return bits;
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

export class LvqImageExample {
  public static readonly LEARNING_RATE = LEARNING_RATE;

  private constructor() {}

  public static sampleImage(width: number, height: number): number[] {
    if (!isPositiveInteger(width) || !isPositiveInteger(height)) {
      throw new InvalidArgumentError("Invalid grayscale image dimensions.");
    }
    const pixels: number[] = [];
    const halfWidth = Math.floor(width / 2);
    const halfHeight = Math.floor(height / 2);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = x - halfWidth;
        const dy = y - halfHeight;
        const ring = Math.abs(dx * dx + dy * dy - 100) < 40 ? 90 : 0;
        let value =
          30 +
          Math.floor((x * 120) / width) +
          Math.floor((y * 80) / height) +
          ring;
        if (value < 0) {
          value = 0;
        }
        if (value > 255) {
          value = 255;
        }
        pixels.push(value);
      }
    }
    return pixels;
  }

  public static encode(
    width: number,
    height: number,
    pixels: ArrayLike<number> | null | undefined,
    blockSize: number,
    codeCount: number,
    passes: number
  ): Uint8Array {
    if (
      !isPositiveInteger(width) ||
      !isPositiveInteger(height) ||
      width > 0xffff ||
      height > 0xffff
    ) {
      throw new InvalidArgumentError("Invalid grayscale image dimensions.");
    }
    if (
      !isIntegerValue(blockSize) ||
      blockSize < 1 ||
      blockSize > 255 ||
      width % blockSize !== 0 ||
      height % blockSize !== 0
    ) {
      throw new InvalidArgumentError("Image dimensions must be multiples of block size.");
    }
    if (pixels === null || pixels === undefined || pixels.length !== width * height) {
      throw new InvalidArgumentError("Invalid LVQ image pixels.");
    }
    for (let index = 0; index < pixels.length; index++) {
      if (!isIntegerValue(pixels[index])) {
        throw new InvalidArgumentError("Invalid LVQ image pixels.");
      }
    }
    if (
      !isIntegerValue(codeCount) ||
      codeCount < 1 ||
      codeCount > 256 ||
      !isIntegerValue(passes) ||
      passes < 0
    ) {
      throw new InvalidArgumentError("Invalid LVQ parameters.");
    }
    const blocksW = Math.floor(width / blockSize);
    const blocksH = Math.floor(height / blockSize);
    const blockCount = blocksH * blocksW;
    const dimension = blockSize * blockSize;
    if (blockCount < 1) {
      throw new InvalidArgumentError("Invalid LVQ parameters.");
    }
    let actualCodes = Math.min(codeCount, blockCount);
    if (actualCodes > 255) {
      throw new InvalidArgumentError("Invalid LVQ parameters.");
    }
    if (actualCodes < 1) {
      throw new InvalidArgumentError("Invalid LVQ parameters.");
    }
    const blocks: number[][] = [];
    for (let by = 0; by < blocksH; by++) {
      for (let bx = 0; bx < blocksW; bx++) {
        const block: number[] = [];
        for (let y = 0; y < blockSize; y++) {
          for (let x = 0; x < blockSize; x++) {
            block.push(
              pixels[(by * blockSize + y) * width + bx * blockSize + x] * 1.0
            );
          }
        }
        blocks.push(block);
      }
    }
    const codebook: number[][] = [];
    for (let code = 0; code < actualCodes; code++) {
      const sample = Math.floor((code * blockCount) / actualCodes);
      const vector: number[] = [];
      for (let dim = 0; dim < dimension; dim++) {
        vector.push(blocks[sample][dim]);
      }
      codebook.push(vector);
    }
    for (let pass = 0; pass < passes; pass++) {
      for (let blockIndex = 0; blockIndex < blockCount; blockIndex++) {
        const block = blocks[blockIndex];
        const winner = nearestCode(block, codebook);
        const weights = codebook[winner];
        for (let dim = 0; dim < dimension; dim++) {
          const difference = block[dim] - weights[dim];
          weights[dim] +=
            (LEARNING_RATE * difference) /
            (1.0 + (0.5 * Math.abs(difference)) / 255.0);
        }
      }
    }
    const indexBits = bitsPerIndex(actualCodes);
    const output = new ByteArrayBitOutputStream();
    new UnsignedInteger(width, 16).writeTo(output);
    new UnsignedInteger(height, 16).writeTo(output);
    new UnsignedInteger(blockSize, 8).writeTo(output);
    new UnsignedInteger(actualCodes, 8).writeTo(output);
    for (let code = 0; code < actualCodes; code++) {
      const vector = codebook[code];
      for (let dim = 0; dim < dimension; dim++) {
        new UnsignedInteger(roundClampByte(vector[dim]), 8).writeTo(output);
      }
    }
    for (let blockIndex = 0; blockIndex < blockCount; blockIndex++) {
      const winner = nearestCode(blocks[blockIndex], codebook);
      new UnsignedInteger(winner, indexBits).writeTo(output);
    }
    return output.toBytes();
  }

  public static decode(
    encodedInput: Uint8Array | ArrayLike<number> | null | undefined
  ): number[] {
    const encoded = normalizeEncoded(encodedInput);
    if (encoded === null) {
      throw new InvalidArgumentError("Invalid LVQ header.");
    }
    const input = new ByteArrayBitInputStream(encoded);
    let width = 0;
    let height = 0;
    let blockSize = 0;
    let codeCount = 0;
    try {
      width = new UnsignedInteger(16).readFrom(input).value();
      height = new UnsignedInteger(16).readFrom(input).value();
      blockSize = new UnsignedInteger(8).readFrom(input).value();
      codeCount = new UnsignedInteger(8).readFrom(input).value();
    } catch (_error) {
      throw new InvalidArgumentError("Invalid LVQ header.");
    }
    if (
      codeCount < 1 ||
      blockSize < 1 ||
      width < 1 ||
      height < 1 ||
      width % blockSize !== 0 ||
      height % blockSize !== 0
    ) {
      throw new InvalidArgumentError("Invalid LVQ header.");
    }
    const dimension = blockSize * blockSize;
    if (encoded.length < 6 + codeCount * dimension) {
      throw new InvalidArgumentError("Truncated LVQ stream.");
    }
    const codebook: number[][] = [];
    try {
      for (let code = 0; code < codeCount; code++) {
        const vector: number[] = [];
        for (let dim = 0; dim < dimension; dim++) {
          vector.push(new UnsignedInteger(8).readFrom(input).value() * 1.0);
        }
        codebook.push(vector);
      }
    } catch (_error) {
      throw new InvalidArgumentError("Truncated LVQ stream.");
    }
    const indexBits = bitsPerIndex(codeCount);
    const blocksW = Math.floor(width / blockSize);
    const blocksH = Math.floor(height / blockSize);
    const pixels: number[] = [];
    for (let index = 0; index < width * height; index++) {
      pixels.push(0);
    }
    try {
      for (let by = 0; by < blocksH; by++) {
        for (let bx = 0; bx < blocksW; bx++) {
          const code = new UnsignedInteger(indexBits).readFrom(input).value();
          if (code >= codeCount) {
            throw new InvalidArgumentError("LVQ index out of range.");
          }
          const vector = codebook[code];
          for (let y = 0; y < blockSize; y++) {
            for (let x = 0; x < blockSize; x++) {
              pixels[(by * blockSize + y) * width + bx * blockSize + x] =
                Math.floor(vector[y * blockSize + x] + 0.5);
            }
          }
        }
      }
    } catch (error) {
      if (error instanceof InvalidArgumentError) {
        throw error;
      }
      throw new InvalidArgumentError("Truncated LVQ stream.");
    }
    return pixels;
  }

  public static psnr(original: ArrayLike<number>, reconstructed: ArrayLike<number>): number {
    return computePsnr(original, reconstructed);
  }

  public static run(): LvqImageSummary {
    const width = 64;
    const height = 48;
    const pixels = LvqImageExample.sampleImage(width, height);
    const encoded = LvqImageExample.encode(width, height, pixels, 4, 32, 4);
    const decoded = LvqImageExample.decode(encoded);
    return {
      width: width,
      height: height,
      encodedBytes: encoded.length,
      rawBytes: pixels.length,
      psnr: computePsnr(pixels, decoded)
    };
  }

  public static main(): LvqImageSummary {
    return LvqImageExample.run();
  }
}

export function sampleImage(width: number, height: number): number[] {
  return LvqImageExample.sampleImage(width, height);
}

export function encodeLvqImage(
  width: number,
  height: number,
  pixels: ArrayLike<number> | null | undefined,
  blockSize: number,
  codeCount: number,
  passes: number
): Uint8Array {
  return LvqImageExample.encode(width, height, pixels, blockSize, codeCount, passes);
}

export function decodeLvqImage(
  encoded: Uint8Array | ArrayLike<number> | null | undefined
): number[] {
  return LvqImageExample.decode(encoded);
}

export function psnr(original: ArrayLike<number>, reconstructed: ArrayLike<number>): number {
  return computePsnr(original, reconstructed);
}

export function runLvqImage(): LvqImageSummary {
  return LvqImageExample.run();
}

export default LvqImageExample;
