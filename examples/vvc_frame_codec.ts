/**
 * Copyright 2019-Present DataCompressionPrimitives.
 *
 * Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file
 * except in compliance with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 */
import {
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  Decimal,
  DiscreteCosineTransform,
  IntraPredictor,
  InvalidArgumentError,
  LoopFilter,
  Quadtree,
  RangeCodec,
  ScalarQuantizer,
  UnsignedInteger,
  bytesEqual
} from "dcp-js";
import { decodeStream, encodeStream, writeVarint, readVarint } from "./video_support.js";

export const VVC_MAGIC = new Uint8Array([68, 67, 80, 86, 86, 67, 1]);
export const VVC_MINIMUM_BLOCK = 4;
export const VVC_MAXIMUM_BLOCK = 16;
export const VVC_LOOP_FILTER_THRESHOLD = 8;
export const VVC_SPLIT_VARIANCE = 120.0;
export const VVC_PREDICTION_FALLBACK = 128;

/**
 * Simplified VVC-style intra frame codec using quadtree partitioning, intra prediction, DCT
 * transform, scalar quantization, range coding and a simple deblocking loop filter. This is a
 * DCP-primitives demonstration pipeline, not a standards-compliant H.266/VVC bitstream codec.
 */
export class VvcFrameCodec {
  private constructor() {}

  public static encode(
    width: number,
    height: number,
    pixels: ArrayLike<number> | null | undefined,
    quantizationStep: number
  ): Uint8Array {
    VvcFrameCodec.validate(width, height, pixels);
    if (typeof quantizationStep !== "number" || !(quantizationStep > 0.0) ||
        !isFinite(quantizationStep)) {
      throw new InvalidArgumentError("Quantization step must be positive and finite.");
    }
    const source = pixels as ArrayLike<number>;
    const paddedWidth = VvcFrameCodec.pad(width);
    const paddedHeight = VvcFrameCodec.pad(height);
    const original =
      VvcFrameCodec.padFrame(width, height, source, paddedWidth, paddedHeight);
    const reconstructed: number[] = [];
    for (let index = 0; index < paddedWidth * paddedHeight; index++) {
      reconstructed.push(VVC_PREDICTION_FALLBACK);
    }
    const blocks = Quadtree.partition(
      paddedWidth,
      paddedHeight,
      VVC_MINIMUM_BLOCK,
      VVC_MAXIMUM_BLOCK,
      function (block: Quadtree.Block): boolean {
        return VvcFrameCodec.blockVariance(original, paddedWidth, block) > VVC_SPLIT_VARIANCE;
      }
    );
    const varintOutput = new ByteArrayBitOutputStream();
    writeVarint(varintOutput, blocks.length);
    for (let blockIndex = 0; blockIndex < blocks.length; blockIndex++) {
      const block = blocks[blockIndex];
      let bestMode = IntraPredictor.DC;
      let bestSad = Number.MAX_VALUE;
      for (let mode = 0; mode < IntraPredictor.MODE_COUNT; mode++) {
        const prediction = IntraPredictor.predict(
          reconstructed,
          paddedWidth,
          paddedHeight,
          block.x,
          block.y,
          block.size,
          mode,
          VVC_PREDICTION_FALLBACK
        );
        let sad = 0;
        for (let row = 0; row < block.size; row++) {
          for (let column = 0; column < block.size; column++) {
            const target = original[(block.y + row) * paddedWidth + block.x + column];
            sad += Math.abs(target - prediction[row * block.size + column]);
          }
        }
        if (sad < bestSad) {
          bestSad = sad;
          bestMode = mode;
        }
      }
      const prediction = IntraPredictor.predict(
        reconstructed,
        paddedWidth,
        paddedHeight,
        block.x,
        block.y,
        block.size,
        bestMode,
        VVC_PREDICTION_FALLBACK
      );
      const residual: number[] = [];
      for (let row = 0; row < block.size; row++) {
        for (let column = 0; column < block.size; column++) {
          const target = original[(block.y + row) * paddedWidth + block.x + column];
          const predicted = prediction[row * block.size + column];
          residual.push(target - predicted);
        }
      }
      const transformed = DiscreteCosineTransform.forward2D(residual, block.size);
      const quantized = ScalarQuantizer.quantize(transformed, quantizationStep);
      writeVarint(varintOutput, block.x);
      writeVarint(varintOutput, block.y);
      writeVarint(varintOutput, block.size);
      writeVarint(varintOutput, bestMode);
      for (let coefficient = 0; coefficient < quantized.length; coefficient++) {
        writeVarint(varintOutput, quantized[coefficient]);
      }
      VvcFrameCodec.reconstructBlock(
        reconstructed,
        paddedWidth,
        paddedHeight,
        block,
        bestMode,
        quantized,
        quantizationStep
      );
    }
    const varintData = varintOutput.toBytes();
    const compressed = encodeStream(new RangeCodec(), varintData);
    const output = new ByteArrayBitOutputStream();
    output.writeBytes(VVC_MAGIC);
    new UnsignedInteger(width, 16).writeTo(output);
    new UnsignedInteger(height, 16).writeTo(output);
    new Decimal(quantizationStep).writeTo(output);
    new UnsignedInteger(varintData.length, 32).writeTo(output);
    new UnsignedInteger(compressed.length, 32).writeTo(output);
    output.writeBytes(compressed);
    return output.toBytes();
  }

  public static decode(encoded: Uint8Array | null | undefined): number[] {
    if (encoded === null || encoded === undefined || encoded.length < VVC_MAGIC.length) {
      throw new InvalidArgumentError("Invalid VVC example stream.");
    }
    const input = new ByteArrayBitInputStream(encoded);
    const magic = new Uint8Array(VVC_MAGIC.length);
    input.readBytes(magic, 0, magic.length);
    if (!bytesEqual(VVC_MAGIC, magic)) {
      throw new InvalidArgumentError("Invalid VVC example stream.");
    }
    const width = new UnsignedInteger(16).readFrom(input).value();
    const height = new UnsignedInteger(16).readFrom(input).value();
    const quantizationStep = new Decimal().readFrom(input).doubleValue();
    if (!(quantizationStep > 0.0) || !isFinite(quantizationStep)) {
      throw new InvalidArgumentError("Quantization step must be positive and finite.");
    }
    const varintLength = new UnsignedInteger(32).readFrom(input).value();
    const compressedLength = new UnsignedInteger(32).readFrom(input).value();
    if (width <= 0 || height <= 0) {
      throw new InvalidArgumentError("Invalid VVC example dimensions.");
    }
    if (varintLength > 0x7fffffff || compressedLength > 0x7fffffff ||
        compressedLength > input.available()) {
      throw new InvalidArgumentError("Invalid VVC example stream.");
    }
    const compressed = new Uint8Array(compressedLength);
    input.readBytes(compressed, 0, compressedLength);
    const varintData = decodeStream(new RangeCodec(), compressed, varintLength);
    const paddedWidth = VvcFrameCodec.pad(width);
    const paddedHeight = VvcFrameCodec.pad(height);
    const reconstructed: number[] = [];
    for (let index = 0; index < paddedWidth * paddedHeight; index++) {
      reconstructed.push(VVC_PREDICTION_FALLBACK);
    }
    const position = [0];
    const blockCount = readVarint(varintData, position);
    if (blockCount < 0) {
      throw new InvalidArgumentError("Invalid VVC example block count.");
    }
    for (let blockIndex = 0; blockIndex < blockCount; blockIndex++) {
      const x = readVarint(varintData, position);
      const y = readVarint(varintData, position);
      const size = readVarint(varintData, position);
      const mode = readVarint(varintData, position);
      if (size <= 0 || size > VVC_MAXIMUM_BLOCK || (size & (size - 1)) !== 0) {
        throw new InvalidArgumentError("Invalid VVC example block size.");
      }
      const quantized: number[] = [];
      for (let coefficient = 0; coefficient < size * size; coefficient++) {
        quantized.push(readVarint(varintData, position));
      }
      if (x < 0 || y < 0 || x + size > paddedWidth || y + size > paddedHeight) {
        throw new InvalidArgumentError("Invalid VVC example block bounds.");
      }
      const block = new Quadtree.Block(x, y, size);
      VvcFrameCodec.reconstructBlock(
        reconstructed,
        paddedWidth,
        paddedHeight,
        block,
        mode,
        quantized,
        quantizationStep
      );
    }
    LoopFilter.deblock(
      reconstructed,
      paddedWidth,
      paddedHeight,
      VVC_MINIMUM_BLOCK,
      VVC_LOOP_FILTER_THRESHOLD
    );
    const pixels: number[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        pixels.push(reconstructed[y * paddedWidth + x]);
      }
    }
    return pixels;
  }

  private static reconstructBlock(
    reconstructed: number[],
    width: number,
    height: number,
    block: Quadtree.Block,
    mode: number,
    quantized: ArrayLike<number>,
    quantizationStep: number
  ): void {
    const prediction = IntraPredictor.predict(
      reconstructed,
      width,
      height,
      block.x,
      block.y,
      block.size,
      mode,
      VVC_PREDICTION_FALLBACK
    );
    const coefficients = ScalarQuantizer.dequantize(quantized, quantizationStep);
    const residual = DiscreteCosineTransform.inverse2D(coefficients, block.size);
    for (let row = 0; row < block.size; row++) {
      for (let column = 0; column < block.size; column++) {
        const index = row * block.size + column;
        const value = Math.round(prediction[index] + residual[index]);
        reconstructed[(block.y + row) * width + block.x + column] =
          Math.max(0, Math.min(255, value));
      }
    }
  }

  private static blockVariance(
    frame: ArrayLike<number>,
    width: number,
    block: Quadtree.Block
  ): number {
    let sum = 0.0;
    let sumSquares = 0.0;
    const count = block.size * block.size;
    for (let row = 0; row < block.size; row++) {
      for (let column = 0; column < block.size; column++) {
        const value = frame[(block.y + row) * width + block.x + column];
        sum += value;
        sumSquares += value * value;
      }
    }
    const mean = sum / count;
    return sumSquares / count - mean * mean;
  }

  private static padFrame(
    width: number,
    height: number,
    pixels: ArrayLike<number>,
    paddedWidth: number,
    paddedHeight: number
  ): number[] {
    const result: number[] = [];
    for (let y = 0; y < paddedHeight; y++) {
      for (let x = 0; x < paddedWidth; x++) {
        const sourceY = Math.min(height - 1, y);
        const sourceX = Math.min(width - 1, x);
        result.push(pixels[sourceY * width + sourceX]);
      }
    }
    return result;
  }

  private static pad(size: number): number {
    return Math.floor((size + VVC_MAXIMUM_BLOCK - 1) / VVC_MAXIMUM_BLOCK) * VVC_MAXIMUM_BLOCK;
  }

  private static validate(
    width: number,
    height: number,
    pixels: ArrayLike<number> | null | undefined
  ): void {
    if (typeof width !== "number" || typeof height !== "number" ||
        !isFinite(width) || !isFinite(height) ||
        Math.floor(width) !== width || Math.floor(height) !== height ||
        width <= 0 || height <= 0 || width > 0xffff || height > 0xffff ||
        pixels === null || pixels === undefined || pixels.length !== width * height) {
      throw new InvalidArgumentError("Invalid VVC example image dimensions.");
    }
  }
}

export function vvcEncode(
  width: number,
  height: number,
  pixels: ArrayLike<number> | null | undefined,
  quantizationStep: number
): Uint8Array {
  return VvcFrameCodec.encode(width, height, pixels, quantizationStep);
}

export function vvcDecode(encoded: Uint8Array | null | undefined): number[] {
  return VvcFrameCodec.decode(encoded);
}

export default VvcFrameCodec;
