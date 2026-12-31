import {
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  DiscreteCosineTransform,
  InvalidArgumentError,
  InvalidStateError,
  RangeCodec,
  ScalarQuantizer,
  UnsignedInteger,
  WaveGenerator,
  javaRound,
  truncDiv
} from "dcp-js";
import { ExampleMetrics } from "./example_metrics.js";
import { ExampleStreams } from "./example_streams.js";
import { ByteData, bytesEqual, clampInt16, toBytes } from "./support.js";

const MP3_FRAME_SIZE = 576;
const MP3_MAGIC = new Uint8Array([0x44, 0x43, 0x50, 0x4d, 0x50, 0x33, 0x01]);
const MP3_INT32_MAX = 2147483647;

const floatBuffer = new ArrayBuffer(8);
const floatView = new DataView(floatBuffer);

function floatToBits(value: number): number {
  floatView.setFloat32(0, value);
  return floatView.getUint32(0) >>> 0;
}

function bitsToFloat(bits: number): number {
  floatView.setUint32(0, bits >>> 0);
  return floatView.getFloat32(0);
}

export interface MP3AudioSummary {
  samples: number;
  encodedBytes: number;
  rawPcmBytes: number;
  snr: number;
}

/**
 * Simplified MP3-style audio encoder: 576-sample granules, orthonormal DCT analysis, adaptive
 * scalar quantization and range coding of spectral coefficients.
 */
export class Mp3AudioExample {
  public static readonly FRAME_SIZE = MP3_FRAME_SIZE;
  public static readonly MAGIC = MP3_MAGIC;
  public static readonly MP3Magic = MP3_MAGIC;

  private constructor() {}

  private static writeUnsigned32(output: ByteArrayBitOutputStream, value: number): void {
    new UnsignedInteger(value, 32).writeTo(output);
  }

  private static readUnsigned32(input: ByteArrayBitInputStream): number {
    return new UnsignedInteger(32).readFrom(input).value();
  }

  /** Synthesizes a short harmonic test signal with an exponential envelope. */
  public static sampleAudio(sampleRate: number, sampleCount: number): number[] {
    const fundamental = WaveGenerator.generateSine(sampleCount, 220.0, sampleRate, 0.55);
    const secondHarmonic = WaveGenerator.generateSine(sampleCount, 440.0, sampleRate, 0.25);
    const thirdHarmonic = WaveGenerator.generateSine(sampleCount, 880.0, sampleRate, 0.12);
    const samples: number[] = [];
    for (let index = 0; index < sampleCount; index++) {
      const envelope = 0.25 + 0.75 * Math.exp(-3.0 * index / sampleRate);
      const value = envelope * (fundamental[index] + secondHarmonic[index] + thirdHarmonic[index]);
      samples.push(clampInt16(javaRound(value * 22000.0)));
    }
    return samples;
  }

  /** Encodes 16-bit samples as DCT granules with adaptive scalar and range coding. */
  public static encode(samples: ArrayLike<number> | null | undefined): Uint8Array {
    if (samples === null || samples === undefined) {
      throw new InvalidArgumentError("Samples must not be null.");
    }
    if (samples.length > MP3_INT32_MAX) {
      throw new InvalidArgumentError("MP3 sample count is out of range.");
    }
    const frameCount = Math.floor((samples.length + MP3_FRAME_SIZE - 1) / MP3_FRAME_SIZE);
    const output = new ByteArrayBitOutputStream();
    output.writeBytes(MP3_MAGIC);
    Mp3AudioExample.writeUnsigned32(output, samples.length);
    const rangeCodec = new RangeCodec();
    for (let frame = 0; frame < frameCount; frame++) {
      const samplesInFrame: number[] = [];
      for (let offset = 0; offset < MP3_FRAME_SIZE; offset++) {
        const sampleIndex = frame * MP3_FRAME_SIZE + offset;
        samplesInFrame.push(sampleIndex < samples.length ? samples[sampleIndex] : 0.0);
      }
      const normalized = DiscreteCosineTransform.forward(samplesInFrame);
      let peak = 0.0;
      for (let index = 0; index < normalized.length; index++) {
        const magnitude = Math.abs(normalized[index]);
        if (magnitude > peak) {
          peak = magnitude;
        }
      }
      const step = peak > 0.0 ? peak / 127.0 : 1.0;
      const quantizedValues = ScalarQuantizer.quantize(normalized, step);
      const quantized = new Uint8Array(MP3_FRAME_SIZE);
      for (let index = 0; index < MP3_FRAME_SIZE; index++) {
        const value = quantizedValues[index];
        if (value < -128 || value > 127) {
          throw new InvalidStateError("Adaptive MP3 example quantization overflow.");
        }
        quantized[index] = value & 0xff;
      }
      const compressed = ExampleStreams.encode(rangeCodec, quantized);
      Mp3AudioExample.writeUnsigned32(output, floatToBits(step));
      Mp3AudioExample.writeUnsigned32(output, compressed.length);
      output.writeBytes(compressed);
    }
    return output.toByteArray();
  }

  /** Decodes an MP3-style frame stream back to 16-bit samples. */
  public static decode(encoded: ByteData | null | undefined): number[] {
    if (encoded === null || encoded === undefined) {
      throw new InvalidArgumentError("Encoded data must not be null.");
    }
    const bytes = toBytes(encoded, "Encoded data");
    if (bytes.length < MP3_MAGIC.length + 4) {
      throw new InvalidArgumentError("Invalid MP3 example frame stream.");
    }
    const input = new ByteArrayBitInputStream(bytes);
    const magic = new Uint8Array(MP3_MAGIC.length);
    input.readBytes(magic, 0, magic.length);
    if (!bytesEqual(magic, MP3_MAGIC)) {
      throw new InvalidArgumentError("Invalid MP3 example frame stream.");
    }
    const sampleCount = Mp3AudioExample.readUnsigned32(input);
    if (sampleCount < 0 || sampleCount > MP3_INT32_MAX) {
      throw new InvalidArgumentError("MP3 sample count is out of range.");
    }
    const output: number[] = [];
    for (let index = 0; index < sampleCount; index++) {
      output.push(0);
    }
    let outputPosition = 0;
    const rangeCodec = new RangeCodec();
    while (outputPosition < sampleCount) {
      const step = bitsToFloat(Mp3AudioExample.readUnsigned32(input));
      const payloadLength = Mp3AudioExample.readUnsigned32(input);
      if (payloadLength < 0 || payloadLength > MP3_INT32_MAX) {
        throw new InvalidArgumentError("MP3 payload length is out of range.");
      }
      const compressed = new Uint8Array(payloadLength);
      input.readBytes(compressed, 0, payloadLength);
      const quantized = ExampleStreams.decode(rangeCodec, compressed, MP3_FRAME_SIZE);
      const signedQuantized: number[] = [];
      for (let index = 0; index < quantized.length; index++) {
        const value = quantized[index];
        signedQuantized.push(value >= 128 ? value - 256 : value);
      }
      const spectrum = ScalarQuantizer.dequantize(signedQuantized, step);
      const samples = DiscreteCosineTransform.inverse(spectrum);
      for (let index = 0; index < MP3_FRAME_SIZE && outputPosition < sampleCount; index++) {
        output[outputPosition] = clampInt16(javaRound(samples[index]));
        outputPosition++;
      }
    }
    return output;
  }

  /** Returns the signal-to-noise ratio of an audio reconstruction in decibels. */
  public static snr(
    original: ArrayLike<number> | null | undefined,
    reconstructed: ArrayLike<number> | null | undefined
  ): number {
    return ExampleMetrics.snr(original, reconstructed);
  }

  private static readUint16LE(bytes: Uint8Array, offset: number): number {
    return (bytes[offset] & 0xff) | ((bytes[offset + 1] & 0xff) << 8);
  }

  private static readUint32LE(bytes: Uint8Array, offset: number): number {
    return ((bytes[offset] & 0xff) |
      ((bytes[offset + 1] & 0xff) << 8) |
      ((bytes[offset + 2] & 0xff) << 16) |
      ((bytes[offset + 3] & 0xff) << 24)) >>> 0;
  }

  private static asciiChunk(bytes: Uint8Array, offset: number): string {
    return String.fromCharCode(
      bytes[offset] & 0xff,
      bytes[offset + 1] & 0xff,
      bytes[offset + 2] & 0xff,
      bytes[offset + 3] & 0xff
    );
  }

  /** Reads an 8-bit or 16-bit PCM WAV file and mixes it down to mono samples. */
  public static readMonoWav(wav: ByteData | null | undefined): number[] {
    if (wav === null || wav === undefined) {
      throw new InvalidArgumentError("Invalid WAV header.");
    }
    const bytes = toBytes(wav, "WAV data");
    if (bytes.length < 12 || Mp3AudioExample.asciiChunk(bytes, 0) !== "RIFF") {
      throw new InvalidArgumentError("Invalid WAV header.");
    }
    let position = 12;
    let channels = 1;
    let bitsPerSample = 16;
    let dataStart = -1;
    let dataLength = 0;
    while (position + 8 <= bytes.length) {
      const chunkID = Mp3AudioExample.asciiChunk(bytes, position);
      const size = Mp3AudioExample.readUint32LE(bytes, position + 4);
      const body = position + 8;
      if (chunkID === "fmt ") {
        if (body + 16 > bytes.length) {
          throw new InvalidArgumentError("Unsupported WAV format.");
        }
        channels = Mp3AudioExample.readUint16LE(bytes, body + 2);
        bitsPerSample = Mp3AudioExample.readUint16LE(bytes, body + 14);
      } else if (chunkID === "data") {
        dataStart = body;
        const remaining = bytes.length - body;
        dataLength = size;
        if (dataLength > remaining) {
          dataLength = remaining;
        }
        break;
      }
      position = body + size + (size & 1);
    }
    if (dataStart < 0 || (bitsPerSample !== 8 && bitsPerSample !== 16) || channels <= 0) {
      throw new InvalidArgumentError("Unsupported WAV format.");
    }
    const bytesPerSample = bitsPerSample / 8;
    const frameBytes = bytesPerSample * channels;
    if (frameBytes <= 0) {
      throw new InvalidArgumentError("Unsupported WAV format.");
    }
    const sampleCount = Math.floor(dataLength / frameBytes);
    const result: number[] = [];
    for (let index = 0; index < sampleCount; index++) {
      let mixed = 0;
      for (let channel = 0; channel < channels; channel++) {
        const offset = dataStart + index * frameBytes + channel * bytesPerSample;
        if (bitsPerSample === 16) {
          const raw = Mp3AudioExample.readUint16LE(bytes, offset);
          mixed += raw >= 32768 ? raw - 65536 : raw;
        } else {
          mixed += (bytes[offset] & 0xff) - 128;
        }
      }
      result.push(clampInt16(truncDiv(mixed, channels)));
    }
    return result;
  }

  /** Reads an 8-bit or 16-bit PCM WAV file and mixes it down to mono samples. */
  public static readMonoWAV(wav: ByteData | null | undefined): number[] {
    return Mp3AudioExample.readMonoWav(wav);
  }

  /** Runs the synthetic MP3-style audio demo and returns its summary. */
  public static run(): MP3AudioSummary {
    const original = Mp3AudioExample.sampleAudio(8000, MP3_FRAME_SIZE * 4);
    const encoded = Mp3AudioExample.encode(original);
    const decoded = Mp3AudioExample.decode(encoded);
    const snr = Mp3AudioExample.snr(original, decoded);
    return {
      samples: original.length,
      encodedBytes: encoded.length,
      rawPcmBytes: original.length * 2,
      snr: snr
    };
  }

  public static main(_args?: string[]): void {
    const original = Mp3AudioExample.sampleAudio(8000, MP3_FRAME_SIZE * 4);
    const encoded = Mp3AudioExample.encode(original);
    const decoded = Mp3AudioExample.decode(encoded);
    console.log(
      "MP3-style audio: " + original.length + " samples -> " + encoded.length +
        " bytes (raw PCM " + (original.length * 2) + " bytes), SNR=" +
        Mp3AudioExample.snr(original, decoded).toFixed(2) + " dB"
    );
  }
}

export const MP3FrameSize = MP3_FRAME_SIZE;
export const MP3Magic = MP3_MAGIC;

export function mp3SampleAudio(sampleRate: number, sampleCount: number): number[] {
  return Mp3AudioExample.sampleAudio(sampleRate, sampleCount);
}

export function mp3Encode(samples: ArrayLike<number> | null | undefined): Uint8Array {
  return Mp3AudioExample.encode(samples);
}

export function mp3Decode(encoded: ByteData | null | undefined): number[] {
  return Mp3AudioExample.decode(encoded);
}

export function mp3Snr(
  original: ArrayLike<number> | null | undefined,
  reconstructed: ArrayLike<number> | null | undefined
): number {
  return Mp3AudioExample.snr(original, reconstructed);
}

export function mp3ReadMonoWav(wav: ByteData | null | undefined): number[] {
  return Mp3AudioExample.readMonoWav(wav);
}

export function runMP3Audio(): MP3AudioSummary {
  return Mp3AudioExample.run();
}

export default Mp3AudioExample;
