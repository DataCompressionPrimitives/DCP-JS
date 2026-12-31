/**
 * Copyright 2019-Present DataCompressionPrimitives.
 *
 * Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file
 * except in compliance with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 */
import {
  Base128Varint,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  InvalidArgumentError
} from "dcp-js";

export type ExampleByteArray = Uint8Array | number[];

export interface ExampleStreamCodec {
  encode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array;
  decode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array;
}

export const MAXIMUM_INT_VARINT_BYTES = 5;
export const VIDEO_INT_MIN = -2147483648;
export const VIDEO_INT_MAX = 2147483647;

declare const console: { log(message: string): void } | undefined;

export function logLine(line: string): void {
  if (typeof console !== "undefined" && console !== undefined &&
      typeof console.log === "function") {
    console.log(line);
  }
}

export function encodeStream(
  codec: ExampleStreamCodec | null | undefined,
  input: ExampleByteArray | null | undefined
): Uint8Array {
  if (codec === null || codec === undefined) {
    throw new InvalidArgumentError("Codec must not be null.");
  }
  if (input === null || input === undefined) {
    throw new InvalidArgumentError("Input must not be null.");
  }
  return codec.encode(input, input.length);
}

export function decodeStream(
  codec: ExampleStreamCodec | null | undefined,
  encoded: ExampleByteArray | null | undefined,
  length: number
): Uint8Array {
  if (codec === null || codec === undefined) {
    throw new InvalidArgumentError("Codec must not be null.");
  }
  if (encoded === null || encoded === undefined) {
    throw new InvalidArgumentError("Encoded data must not be null.");
  }
  if (typeof length !== "number" || length !== length || !isFinite(length) ||
      Math.floor(length) !== length || length < 0) {
    throw new InvalidArgumentError("Length hint must be non-negative.");
  }
  return codec.decode(encoded, length);
}

export function writeVarint(output: ByteArrayBitOutputStream | null | undefined, value: number): void {
  if (output === null || output === undefined) {
    throw new InvalidArgumentError("Output must not be null.");
  }
  if (typeof value !== "number" || !isFinite(value) || Math.floor(value) !== value ||
      value < VIDEO_INT_MIN || value > VIDEO_INT_MAX) {
    throw new InvalidArgumentError("Varint value is out of int range.");
  }
  Base128Varint.writeSigned(output, value);
}

export function readVarint(
  data: Uint8Array | null | undefined,
  position: number[] | null | undefined
): number {
  if (data === null || data === undefined || position === null || position === undefined ||
      position.length === 0) {
    throw new InvalidArgumentError("Data and position must not be null.");
  }
  const start = position[0];
  if (typeof start !== "number" || !isFinite(start) || Math.floor(start) !== start ||
      start < 0 || start >= data.length) {
    throw new InvalidArgumentError("Truncated varint stream.");
  }
  const input = new ByteArrayBitInputStream(data, start, data.length - start);
  const before = input.metrics().getBytesRead();
  let decoded: number;
  try {
    decoded = Base128Varint.readSigned(input);
  } catch (error) {
    throw new InvalidArgumentError("Truncated varint stream.");
  }
  const consumed = input.metrics().getBytesRead() - before;
  if (consumed > MAXIMUM_INT_VARINT_BYTES) {
    throw new InvalidArgumentError("Varint too long.");
  }
  if (decoded < VIDEO_INT_MIN || decoded > VIDEO_INT_MAX) {
    throw new InvalidArgumentError("Varint value is out of int range.");
  }
  position[0] = start + consumed;
  return decoded;
}

export function psnr(
  original: ArrayLike<number> | null | undefined,
  reconstructed: ArrayLike<number> | null | undefined
): number {
  if (original === null || original === undefined ||
      reconstructed === null || reconstructed === undefined) {
    throw new InvalidArgumentError("Image arrays must not be null.");
  }
  if (original.length !== reconstructed.length) {
    throw new InvalidArgumentError("Image sizes must match.");
  }
  if (original.length === 0) {
    return NaN;
  }
  let error = 0.0;
  for (let index = 0; index < original.length; index++) {
    const difference = original[index] - reconstructed[index];
    error += difference * difference;
  }
  const meanSquaredError = error / original.length;
  if (meanSquaredError === 0.0) {
    return Infinity;
  }
  return 10.0 * Math.log((255.0 * 255.0) / meanSquaredError) / Math.LN10;
}

export function sampleGrayscale(width: number, height: number): number[] {
  if (typeof width !== "number" || typeof height !== "number" ||
      !isFinite(width) || !isFinite(height) ||
      Math.floor(width) !== width || Math.floor(height) !== height ||
      width <= 0 || height <= 0) {
    throw new InvalidArgumentError("Invalid grayscale image dimensions.");
  }
  const pixels: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - Math.floor(width / 2);
      const dy = y - Math.floor(height / 2);
      const circle = dx * dx + dy * dy < 64 ? 80 : 0;
      const value = 60 + Math.floor((x * 160) / width) + Math.floor((y * 60) / height) + circle;
      pixels.push(Math.max(0, Math.min(255, value)));
    }
  }
  return pixels;
}

export function sampleCrop(
  source: ArrayLike<number> | null | undefined,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  offsetX: number,
  offsetY: number
): number[] {
  if (source === null || source === undefined) {
    throw new InvalidArgumentError("Source pixels must not be null.");
  }
  if (typeof sourceWidth !== "number" || typeof sourceHeight !== "number" ||
      !isFinite(sourceWidth) || !isFinite(sourceHeight) ||
      Math.floor(sourceWidth) !== sourceWidth || Math.floor(sourceHeight) !== sourceHeight ||
      sourceWidth <= 0 || sourceHeight <= 0) {
    throw new InvalidArgumentError("Invalid source image dimensions.");
  }
  if (source.length < sourceWidth * sourceHeight) {
    throw new InvalidArgumentError("Source pixels are shorter than source dimensions.");
  }
  if (typeof targetWidth !== "number" || typeof targetHeight !== "number" ||
      !isFinite(targetWidth) || !isFinite(targetHeight) ||
      Math.floor(targetWidth) !== targetWidth || Math.floor(targetHeight) !== targetHeight ||
      targetWidth <= 0 || targetHeight <= 0) {
    throw new InvalidArgumentError("Invalid target image dimensions.");
  }
  const result: number[] = [];
  for (let y = 0; y < targetHeight; y++) {
    let sy = offsetY + y;
    if (sy < 0) {
      sy = 0;
    } else if (sy >= sourceHeight) {
      sy = sourceHeight - 1;
    }
    for (let x = 0; x < targetWidth; x++) {
      let sx = offsetX + x;
      if (sx < 0) {
        sx = 0;
      } else if (sx >= sourceWidth) {
        sx = sourceWidth - 1;
      }
      result.push(source[sy * sourceWidth + sx]);
    }
  }
  return result;
}

export const videoEncodeStream = encodeStream;
export const videoDecodeStream = decodeStream;
export const videoWriteVarint = writeVarint;
export const videoReadVarint = readVarint;
export const videoPsnr = psnr;
export const videoSampleGrayscale = sampleGrayscale;
export const videoSampleCrop = sampleCrop;
