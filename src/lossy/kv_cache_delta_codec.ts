import { InvalidArgumentError } from "../errors.js";
import { normalizeFloat } from "../codec/int64.js";
import {
  copyFloats,
  copyNumbers,
  javaRound
} from "./lossy_support.js";

const MAXIMUM_QUANTIZED = 7;

/** Immutable cache configuration. */
export class KvCacheDeltaHint {
  private readonly channelsValue: number;
  private readonly outlierLimitValue: number;

  /** Creates a KV-cache delta hint after validating channel and outlier limits. */
  constructor(channels: number, outlierLimit: number) {
    if (channels <= 0) {
      throw new InvalidArgumentError("Channels must be positive: " + channels);
    }
    if (outlierLimit < 0) {
      throw new InvalidArgumentError(
        "Outlier limit must be non-negative: " + outlierLimit
      );
    }
    this.channelsValue = channels;
    this.outlierLimitValue = outlierLimit;
  }

  /** Returns the channel count. */
  public channels(): number {
    return this.channelsValue;
  }

  /** Returns the per-position outlier limit. */
  public outlierLimit(): number {
    return this.outlierLimitValue;
  }
}

export { KvCacheDeltaHint as Hint };

/** Immutable delta-coded cache result. */
export class KvCacheDeltaResult {
  private readonly sequenceLengthValue: number;
  private readonly channelsValue: number;
  private readonly outlierLimitValue: number;
  private readonly channelScalesValue: number[];
  private readonly codesValue: number[];
  private readonly outlierCountsValue: number[];
  private readonly outlierIndicesValue: number[];
  private readonly outlierValuesValue: number[];

  /** Creates an immutable KV-cache delta result. */
  constructor(
    sequenceLength: number,
    channels: number,
    outlierLimit: number,
    channelScales: ArrayLike<number>,
    codes: ArrayLike<number>,
    outlierCounts: ArrayLike<number>,
    outlierIndices: ArrayLike<number>,
    outlierValues: ArrayLike<number>
  ) {
    this.sequenceLengthValue = sequenceLength;
    this.channelsValue = channels;
    this.outlierLimitValue = outlierLimit;
    this.channelScalesValue = copyNumbers(channelScales);
    this.codesValue = copyNumbers(codes);
    this.outlierCountsValue = copyNumbers(outlierCounts);
    this.outlierIndicesValue = copyNumbers(outlierIndices);
    this.outlierValuesValue = copyNumbers(outlierValues);
  }

  /** Returns the sequence length. */
  public sequenceLength(): number {
    return this.sequenceLengthValue;
  }

  /** Returns the channel count. */
  public channels(): number {
    return this.channelsValue;
  }

  /** Returns the outlier limit. */
  public outlierLimit(): number {
    return this.outlierLimitValue;
  }

  /** Returns a defensive copy of per-channel scales. */
  public channelScales(): number[] {
    return copyNumbers(this.channelScalesValue);
  }

  /** Returns a defensive copy of quantized delta codes. */
  public codes(): number[] {
    return copyNumbers(this.codesValue);
  }

  /** Returns a defensive copy of per-position outlier counts. */
  public outlierCounts(): number[] {
    return copyNumbers(this.outlierCountsValue);
  }

  /** Returns a defensive copy of outlier flat indices. */
  public outlierIndices(): number[] {
    return copyNumbers(this.outlierIndicesValue);
  }

  /** Returns a defensive copy of exact outlier values. */
  public outlierValues(): number[] {
    return copyNumbers(this.outlierValuesValue);
  }
}

export { KvCacheDeltaResult as Result };

/** Sequence-axis KV-cache delta coding with per-channel int4 quantization and outlier escapes. */
export class KvCacheDeltaCodec {
  /** Hint type alias mirroring the Java nested class. */
  public static readonly Hint = KvCacheDeltaHint;

  /** Result type alias mirroring the Java nested class. */
  public static readonly Result = KvCacheDeltaResult;

  private constructor() {}

  /** Encodes a flattened sequence of token channels into deltas, codes and outlier lanes. */
  public static encode(
    values: ArrayLike<number> | null | undefined,
    hint: KvCacheDeltaHint | null | undefined
  ): KvCacheDeltaResult {
    if (values === null || values === undefined) {
      throw new InvalidArgumentError("Values must not be null.");
    }
    if (hint === null || hint === undefined) {
      throw new InvalidArgumentError("Hint must not be null.");
    }
    const channels = hint.channels();
    if (values.length % channels !== 0) {
      throw new InvalidArgumentError("Value count must be a multiple of channels.");
    }
    const sequenceLength = Math.floor(values.length / channels);
    const outlierLimit = hint.outlierLimit();
    const source = copyFloats(values);
    const deltas: number[] = [];
    for (let index = 0; index < source.length; index++) deltas.push(0.0);
    for (let token = 0; token < sequenceLength; token++) {
      for (let channel = 0; channel < channels; channel++) {
        const index = token * channels + channel;
        const previous = token === 0 ? 0.0 : source[index - channels];
        deltas[index] = normalizeFloat(source[index] - previous);
      }
    }
    const outlierCounts: number[] = [];
    for (let token = 0; token < sequenceLength; token++) outlierCounts.push(0);
    const outlierSlots = sequenceLength * outlierLimit;
    const outlierIndices: number[] = [];
    for (let slot = 0; slot < outlierSlots; slot++) outlierIndices.push(0);
    const outlierValues: number[] = [];
    for (let slot = 0; slot < outlierSlots; slot++) outlierValues.push(0.0);
    const isOutlier: boolean[] = [];
    for (let index = 0; index < source.length; index++) isOutlier.push(false);
    for (let token = 0; token < sequenceLength; token++) {
      const base = token * channels;
      let found = 0;
      const selectionLimit = Math.min(outlierLimit, channels);
      for (let selected = 0; selected < selectionLimit; selected++) {
        let best = -1;
        let bestAbs = 0.0;
        for (let channel = 0; channel < channels; channel++) {
          const index = base + channel;
          if (isOutlier[index]) continue;
          const magnitude = Math.abs(deltas[index]);
          if (magnitude > bestAbs) {
            bestAbs = magnitude;
            best = index;
          }
        }
        if (best < 0 || bestAbs === 0.0) break;
        isOutlier[best] = true;
        const slot = token * outlierLimit + found;
        outlierIndices[slot] = best;
        outlierValues[slot] = source[best];
        found++;
      }
      outlierCounts[token] = found;
    }
    const scales: number[] = [];
    for (let channel = 0; channel < channels; channel++) scales.push(0.0);
    for (let channel = 0; channel < channels; channel++) {
      let maximum = 0.0;
      for (let token = 0; token < sequenceLength; token++) {
        const index = token * channels + channel;
        if (!isOutlier[index]) {
          maximum = Math.max(maximum, Math.abs(deltas[index]));
        }
      }
      scales[channel] = normalizeFloat(maximum / MAXIMUM_QUANTIZED);
    }
    const codes: number[] = [];
    for (let index = 0; index < source.length; index++) codes.push(0);
    for (let token = 0; token < sequenceLength; token++) {
      for (let channel = 0; channel < channels; channel++) {
        const index = token * channels + channel;
        if (isOutlier[index]) continue;
        const scale = scales[channel];
        if (scale === 0.0) continue;
        const ratio = normalizeFloat(deltas[index] / scale);
        const quantized = Math.max(
          -MAXIMUM_QUANTIZED,
          Math.min(MAXIMUM_QUANTIZED, javaRound(ratio))
        );
        codes[index] = quantized;
      }
    }
    return new KvCacheDeltaResult(
      sequenceLength,
      channels,
      outlierLimit,
      scales,
      codes,
      outlierCounts,
      outlierIndices,
      outlierValues
    );
  }

  /** Decodes a delta-coded result back into flattened float values. */
  public static decode(
    result: KvCacheDeltaResult | null | undefined
  ): number[] {
    if (result === null || result === undefined) {
      throw new InvalidArgumentError("Result must not be null.");
    }
    const channels = result.channels();
    const sequenceLength = result.sequenceLength();
    const outlierLimit = result.outlierLimit();
    const codes = result.codes();
    const scales = result.channelScales();
    const outlierCounts = result.outlierCounts();
    const outlierIndices = result.outlierIndices();
    const outlierValues = result.outlierValues();
    const restored: number[] = [];
    const total = sequenceLength * channels;
    for (let index = 0; index < total; index++) restored.push(0.0);
    for (let token = 0; token < sequenceLength; token++) {
      for (let channel = 0; channel < channels; channel++) {
        const index = token * channels + channel;
        const delta = normalizeFloat(codes[index] * scales[channel]);
        const previous = token === 0 ? 0.0 : restored[index - channels];
        restored[index] = normalizeFloat(previous + delta);
      }
      for (let entry = 0; entry < outlierCounts[token]; entry++) {
        const slot = token * outlierLimit + entry;
        const index = outlierIndices[slot];
        restored[index] = outlierValues[slot];
      }
    }
    return restored;
  }
}

export default KvCacheDeltaCodec;
