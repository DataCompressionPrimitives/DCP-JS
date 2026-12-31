import { InvalidArgumentError } from "../errors.js";
import { normalizeFloat } from "../codec/int64.js";
import {
  copyFloats,
  copyNumbers,
  javaRound
} from "./lossy_support.js";

/** Quantization grid constants for group-wise quantization. */
export type GroupWiseQuantizerFormat = "INT4" | "INT3" | "NF4";

const NF4_LEVELS_RAW: number[] = [
  -1.0,
  -0.6961928009986877,
  -0.5250730514526367,
  -0.39491748809814453,
  -0.28444138169288635,
  -0.18477343022823334,
  -0.09105003625154495,
  0.0,
  0.07958029955625534,
  0.16093020141124725,
  0.24611230194568634,
  0.33791524171829224,
  0.44070982933044434,
  0.5626170039176941,
  0.7229568362236023,
  1.0
];

const NF4_LEVELS: number[] = [];
for (let index = 0; index < NF4_LEVELS_RAW.length; index++) {
  NF4_LEVELS.push(normalizeFloat(NF4_LEVELS_RAW[index]));
}

const FLOAT_MAX_VALUE = 3.4028234663852886e38;

function nearestNF4Index(value: number): number {
  let best = 0;
  let bestDistance = FLOAT_MAX_VALUE;
  for (let index = 0; index < NF4_LEVELS.length; index++) {
    const distance = Math.abs(normalizeFloat(value - NF4_LEVELS[index]));
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  return best;
}

/** Immutable group-wise quantized representation with defensive copies. */
export class GroupWiseQuantized {
  public readonly valueCountValue: number;
  public readonly groupSizeValue: number;
  public readonly formatValue: GroupWiseQuantizerFormat;
  public readonly outlierLimitValue: number;
  public readonly scalesValue: number[];
  public readonly codesValue: number[];
  public readonly outlierCountsValue: number[];
  public readonly outlierIndicesValue: number[];
  public readonly outlierValuesValue: number[];

  /** Creates an immutable quantized group result. */
  constructor(
    valueCount: number,
    groupSize: number,
    format: GroupWiseQuantizerFormat,
    outlierLimit: number,
    scales: ArrayLike<number>,
    codes: ArrayLike<number>,
    outlierCounts: ArrayLike<number>,
    outlierIndices: ArrayLike<number>,
    outlierValues: ArrayLike<number>
  ) {
    this.valueCountValue = valueCount;
    this.groupSizeValue = groupSize;
    this.formatValue = format;
    this.outlierLimitValue = outlierLimit;
    this.scalesValue = copyNumbers(scales);
    this.codesValue = copyNumbers(codes);
    this.outlierCountsValue = copyNumbers(outlierCounts);
    this.outlierIndicesValue = copyNumbers(outlierIndices);
    this.outlierValuesValue = copyNumbers(outlierValues);
  }

  /** Returns the number of quantized values. */
  public valueCount(): number {
    return this.valueCountValue;
  }

  /** Returns the configured group size. */
  public groupSize(): number {
    return this.groupSizeValue;
  }

  /** Returns the quantization format. */
  public format(): GroupWiseQuantizerFormat {
    return this.formatValue;
  }

  /** Returns the configured outlier limit. */
  public outlierLimit(): number {
    return this.outlierLimitValue;
  }

  /** Returns the number of groups. */
  public groupCount(): number {
    return this.scalesValue.length;
  }

  /** Returns a defensive copy of group scales. */
  public scales(): number[] {
    return copyNumbers(this.scalesValue);
  }

  /** Returns a defensive copy of quantization codes. */
  public codes(): number[] {
    return copyNumbers(this.codesValue);
  }

  /** Returns a defensive copy of per-group outlier counts. */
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

export { GroupWiseQuantized as Quantized };

/** Group-wise tensor quantization with int4, int3 and normal-float (NF4) formats plus outliers. */
export class GroupWiseQuantizer {
  /** Named quantization formats mirroring the Java Format enum. */
  public static readonly Format = {
    INT4: "INT4" as GroupWiseQuantizerFormat,
    INT3: "INT3" as GroupWiseQuantizerFormat,
    NF4: "NF4" as GroupWiseQuantizerFormat
  };

  /** Quantized result type alias mirroring the Java nested class. */
  public static readonly Quantized = GroupWiseQuantized;

  private constructor() {}

  private static isValidFormat(format: unknown): format is GroupWiseQuantizerFormat {
    return format === "INT4" || format === "INT3" || format === "NF4";
  }

  /** Quantizes values in fixed-size groups with optional exact outlier escape lanes. */
  public static quantize(
    values: ArrayLike<number> | null | undefined,
    groupSize: number,
    format: GroupWiseQuantizerFormat | null | undefined,
    outlierLimit: number
  ): GroupWiseQuantized {
    if (values === null || values === undefined) {
      throw new InvalidArgumentError("Values must not be null.");
    }
    if (format === null || format === undefined) {
      throw new InvalidArgumentError("Format must not be null.");
    }
    if (!GroupWiseQuantizer.isValidFormat(format)) {
      throw new InvalidArgumentError("Invalid quantization format: " + format);
    }
    if (groupSize <= 0) {
      throw new InvalidArgumentError("Group size must be positive: " + groupSize);
    }
    if (outlierLimit < 0) {
      throw new InvalidArgumentError("Outlier limit must be non-negative: " + outlierLimit);
    }
    const source = copyFloats(values);
    const groupCount = source.length === 0
      ? 0
      : Math.floor((source.length + groupSize - 1) / groupSize);
    const scales: number[] = [];
    for (let group = 0; group < groupCount; group++) scales.push(0.0);
    const codes: number[] = [];
    for (let index = 0; index < source.length; index++) codes.push(0);
    const outlierCounts: number[] = [];
    for (let group = 0; group < groupCount; group++) outlierCounts.push(0);
    const outlierIndices: number[] = [];
    for (let index = 0; index < source.length; index++) outlierIndices.push(0);
    const outlierValues: number[] = [];
    for (let index = 0; index < source.length; index++) outlierValues.push(0.0);
    const maximumQuantized = format === "INT3" ? 3 : 7;
    for (let group = 0; group < groupCount; group++) {
      const start = group * groupSize;
      const end = Math.min(source.length, start + groupSize);
      const length = end - start;
      const isOutlier: boolean[] = [];
      for (let index = 0; index < length; index++) isOutlier.push(false);
      let outlierPosition = 0;
      const selectionLimit = Math.min(outlierLimit, length);
      for (let selected = 0; selected < selectionLimit; selected++) {
        let best = -1;
        let bestAbs = 0.0;
        for (let index = 0; index < length; index++) {
          if (isOutlier[index]) continue;
          const magnitude = Math.abs(source[start + index]);
          if (magnitude > bestAbs) {
            bestAbs = magnitude;
            best = index;
          }
        }
        if (best < 0 || bestAbs === 0.0) break;
        isOutlier[best] = true;
        outlierIndices[start + outlierPosition] = start + best;
        outlierValues[start + outlierPosition] = source[start + best];
        outlierPosition++;
      }
      outlierCounts[group] = outlierPosition;
      let maximum = 0.0;
      for (let index = 0; index < length; index++) {
        if (!isOutlier[index]) {
          maximum = Math.max(maximum, Math.abs(source[start + index]));
        }
      }
      if (format === "NF4") {
        scales[group] = maximum;
        for (let index = 0; index < length; index++) {
          if (isOutlier[index]) continue;
          const normalized = maximum === 0.0
            ? 0.0
            : normalizeFloat(source[start + index] / maximum);
          codes[start + index] = nearestNF4Index(normalized);
        }
      } else {
        const scale = maximum === 0.0 ? 0.0 : normalizeFloat(maximum / maximumQuantized);
        scales[group] = scale;
        for (let index = 0; index < length; index++) {
          if (isOutlier[index]) continue;
          let quantized = 0;
          if (scale !== 0.0) {
            const ratio = normalizeFloat(source[start + index] / scale);
            quantized = Math.max(
              -maximumQuantized,
              Math.min(maximumQuantized, javaRound(ratio))
            );
          }
          codes[start + index] = quantized;
        }
      }
    }
    return new GroupWiseQuantized(
      source.length,
      groupSize,
      format,
      outlierLimit,
      scales,
      codes,
      outlierCounts,
      outlierIndices,
      outlierValues
    );
  }

  /** Dequantizes a group-wise result and restores exact outlier values. */
  public static dequantize(
    quantized: GroupWiseQuantized | null | undefined
  ): number[] {
    if (quantized === null || quantized === undefined) {
      throw new InvalidArgumentError("Quantized values must not be null.");
    }
    const result: number[] = [];
    for (let index = 0; index < quantized.valueCountValue; index++) result.push(0.0);
    const groupCount = quantized.scalesValue.length;
    const groupSize = quantized.groupSizeValue;
    const format = quantized.formatValue;
    const codes = quantized.codesValue;
    const scales = quantized.scalesValue;
    const counts = quantized.outlierCountsValue;
    const indices = quantized.outlierIndicesValue;
    const values = quantized.outlierValuesValue;
    for (let group = 0; group < groupCount; group++) {
      const start = group * groupSize;
      const end = Math.min(quantized.valueCountValue, start + groupSize);
      const scale = scales[group];
      for (let index = start; index < end; index++) {
        if (format === "NF4") {
          result[index] = normalizeFloat(NF4_LEVELS[codes[index] & 0xff] * scale);
        } else {
          result[index] = normalizeFloat(codes[index] * scale);
        }
      }
      for (let entry = 0; entry < counts[group]; entry++) {
        const flat = start + entry;
        result[indices[flat]] = values[flat];
      }
    }
    return result;
  }
}

const FORMAT_VALUES: GroupWiseQuantizerFormat[] = ["INT4", "INT3", "NF4"];
Object.defineProperty(GroupWiseQuantizer.Format, "values", {
  value: function (): GroupWiseQuantizerFormat[] {
    return FORMAT_VALUES.slice();
  },
  enumerable: false,
  writable: false,
  configurable: false
});

/** Named quantization format constants. */
export const Format = GroupWiseQuantizer.Format;

export default GroupWiseQuantizer;
