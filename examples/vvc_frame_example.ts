/**
 * Copyright 2019-Present DataCompressionPrimitives.
 *
 * Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file
 * except in compliance with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 */
import { logLine, psnr, sampleGrayscale } from "./video_support.js";
import { VvcFrameCodec } from "./vvc_frame_codec.js";

export interface VvcFrameSummary {
  width: number;
  height: number;
  encodedBytes: number;
  rawBytes: number;
  psnr: number;
}

/** Runs the simplified VVC-style intra frame codec. */
export class VvcFrameExample {
  public static readonly WIDTH = 64;
  public static readonly HEIGHT = 48;
  public static readonly QUANTIZATION_STEP = 6.0;

  private constructor() {}

  public static psnr(
    original: ArrayLike<number> | null | undefined,
    reconstructed: ArrayLike<number> | null | undefined
  ): number {
    return psnr(original, reconstructed);
  }

  public static run(): VvcFrameSummary {
    const width = VvcFrameExample.WIDTH;
    const height = VvcFrameExample.HEIGHT;
    const pixels = sampleGrayscale(width, height);
    const encoded = VvcFrameCodec.encode(
      width,
      height,
      pixels,
      VvcFrameExample.QUANTIZATION_STEP
    );
    const decoded = VvcFrameCodec.decode(encoded);
    return {
      width: width,
      height: height,
      encodedBytes: encoded.length,
      rawBytes: pixels.length,
      psnr: VvcFrameExample.psnr(pixels, decoded)
    };
  }

  public static formatSummary(summary: VvcFrameSummary): string {
    return "VVC-style intra frame " + summary.width + "x" + summary.height +
      " -> " + summary.encodedBytes + " bytes (raw " + summary.rawBytes +
      " bytes), PSNR=" + summary.psnr.toFixed(2) + " dB";
  }

  public static main(): string {
    const summary = VvcFrameExample.run();
    const line = VvcFrameExample.formatSummary(summary);
    logLine(line);
    return line;
  }
}

export function runVvcFrame(): VvcFrameSummary {
  return VvcFrameExample.run();
}

export default VvcFrameExample;
