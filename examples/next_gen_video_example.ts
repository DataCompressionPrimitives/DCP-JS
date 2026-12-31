/**
 * Copyright 2019-Present DataCompressionPrimitives.
 *
 * Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file
 * except in compliance with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 */
import {
  FilmGrainSideChannel,
  LatentTemporalConditioner,
  bytesEqual
} from "dcp-js";
import { Mp4BpFrameExample } from "./mp4_bp_frame_example.js";
import { VvcFrameCodec } from "./vvc_frame_codec.js";
import { logLine, psnr } from "./video_support.js";

/**
 * Next-generation video example using MP4-style B/P GOPs, VVC-style intra coding, 1/8-rate temporal
 * latent conditioning, blended refresh blocks and film-grain side-channel parameters.
 */
export class NextGenVideoExample {
  public static readonly FRAME_WIDTH = 32;
  public static readonly FRAME_HEIGHT = 32;
  public static readonly FRAME_SIZE = 32 * 32;
  public static readonly REFRESH_BLOCK_SIZE = 4;
  public static readonly GRAIN_INTENSITY = 32;
  public static readonly GRAIN_CORRELATION = 96;
  public static readonly GRAIN_SEED = 0x5eed;
  public static readonly VVC_QUANTIZATION_STEP = 8.0;

  private constructor() {}

  public static run(): NextGenVideoExample.Result {
    const frameSize = NextGenVideoExample.FRAME_SIZE;
    const frames: Uint8Array[] = [];
    for (let frame = 0; frame < 8; frame++) {
      frames.push(Mp4BpFrameExample.sampleFrame(frame));
    }
    const mp4Encoded = Mp4BpFrameExample.encode(frames);
    const mp4Decoded = Mp4BpFrameExample.decode(mp4Encoded);
    let exact = mp4Decoded.length === frames.length;
    for (let index = 0; exact && index < frames.length; index++) {
      exact = bytesEqual(frames[index], mp4Decoded[index]);
    }
    const temporalFrames: number[] = [];
    for (let frame = 0; frame < frames.length; frame++) {
      for (let pixel = 0; pixel < frameSize; pixel++) {
        temporalFrames.push(frames[frame][pixel] & 0xff);
      }
    }
    const latent = LatentTemporalConditioner.downsample8(temporalFrames, frameSize);
    const expanded = LatentTemporalConditioner.upsample8(
      latent,
      frames.length,
      frameSize
    );
    let maxError = 0;
    for (let index = 0; index < temporalFrames.length; index++) {
      const difference = Math.abs(temporalFrames[index] - expanded[index]);
      maxError = Math.max(maxError, difference);
    }
    const inter: number[] = [];
    const intra: number[] = [];
    for (let pixel = 0; pixel < frameSize; pixel++) {
      inter.push(temporalFrames[pixel]);
      intra.push(temporalFrames[frameSize + pixel]);
    }
    const refreshedBlocks: boolean[] = [];
    for (let block = 0; block < frameSize / NextGenVideoExample.REFRESH_BLOCK_SIZE; block++) {
      refreshedBlocks.push(block % 3 === 0);
    }
    LatentTemporalConditioner.blendRefresh(
      inter,
      intra,
      NextGenVideoExample.REFRESH_BLOCK_SIZE,
      refreshedBlocks
    );
    const grain = new FilmGrainSideChannel(
      NextGenVideoExample.GRAIN_INTENSITY,
      NextGenVideoExample.GRAIN_CORRELATION,
      NextGenVideoExample.GRAIN_SEED
    ).generate(frameSize);
    const pixels: number[] = [];
    for (let index = 0; index < frameSize; index++) {
      pixels.push(frames[0][index] & 0xff);
    }
    const vvcEncoded = VvcFrameCodec.encode(
      NextGenVideoExample.FRAME_WIDTH,
      NextGenVideoExample.FRAME_HEIGHT,
      pixels,
      NextGenVideoExample.VVC_QUANTIZATION_STEP
    );
    const vvcDecoded = VvcFrameCodec.decode(vvcEncoded);
    return new NextGenVideoExample.Result(
      frames.length,
      mp4Encoded.length,
      exact,
      latent.length,
      maxError,
      grain.length,
      psnr(pixels, vvcDecoded)
    );
  }

  public static formatSummary(result: NextGenVideoExample.Result): string {
    return "Next-gen video: frames=" + result.frameCount +
      " MP4=" + result.mp4Bytes + " bytes exact=" + String(result.mp4Exact) +
      " latent=" + result.latentValues + " maxErr=" + result.latentMaxError +
      " grain=" + result.grainSamples + " VVC-PSNR=" + result.vvcPsnr.toFixed(2) + " dB";
  }

  public static main(): string {
    const result = NextGenVideoExample.run();
    const line = NextGenVideoExample.formatSummary(result);
    logLine(line);
    return line;
  }
}

export namespace NextGenVideoExample {
  export class Result {
    public readonly frameCount: number;
    public readonly mp4Bytes: number;
    public readonly mp4Exact: boolean;
    public readonly latentValues: number;
    public readonly latentMaxError: number;
    public readonly grainSamples: number;
    public readonly vvcPsnr: number;

    constructor(
      frameCount: number,
      mp4Bytes: number,
      mp4Exact: boolean,
      latentValues: number,
      latentMaxError: number,
      grainSamples: number,
      vvcPsnr: number
    ) {
      this.frameCount = frameCount;
      this.mp4Bytes = mp4Bytes;
      this.mp4Exact = mp4Exact;
      this.latentValues = latentValues;
      this.latentMaxError = latentMaxError;
      this.grainSamples = grainSamples;
      this.vvcPsnr = vvcPsnr;
    }
  }
}

export type NextGenVideoResult = NextGenVideoExample.Result;

export function runNextGenVideo(): NextGenVideoExample.Result {
  return NextGenVideoExample.run();
}

export default NextGenVideoExample;
