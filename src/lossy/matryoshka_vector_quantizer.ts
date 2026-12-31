import { InvalidArgumentError } from "../errors.js";
import { normalizeFloat } from "../codec/int64.js";
import { ProgressiveHint } from "../progressive_hint.js";
import { GroupWiseQuantizer } from "./group_wise_quantizer.js";

/** Matryoshka ordered-prefix vector quantization honoring ProgressiveHint quality layers. */
export class MatryoshkaVectorQuantizer {
  private constructor() {}

  /** Quantizes nested vector prefixes in INT4 and returns dequantized allowed layers. */
  public static quantize(
    vector: ArrayLike<number> | null | undefined,
    prefixDimensions: ArrayLike<number> | null | undefined,
    hint: ProgressiveHint | null | undefined
  ): number[][] {
    if (vector === null || vector === undefined) {
      throw new InvalidArgumentError("Vector must not be null.");
    }
    if (
      prefixDimensions === null ||
      prefixDimensions === undefined ||
      prefixDimensions.length === 0
    ) {
      throw new InvalidArgumentError("Prefix dimensions must not be null or empty.");
    }
    if (hint === null || hint === undefined) {
      throw new InvalidArgumentError("Progressive hint must not be null.");
    }
    let previous = 0;
    let allowedLayers = 0;
    for (let layer = 0; layer < prefixDimensions.length; layer++) {
      const dimension = prefixDimensions[layer];
      if (dimension <= previous || dimension > vector.length) {
        throw new InvalidArgumentError(
          "Invalid prefix dimension at layer " + layer + ": " + dimension
        );
      }
      previous = dimension;
      if (hint.allowsQualityLayer(layer)) allowedLayers++;
    }
    const result: number[][] = [];
    for (let layer = 0; layer < allowedLayers; layer++) {
      const dimension = prefixDimensions[layer];
      const prefix: number[] = [];
      for (let index = 0; index < dimension; index++) {
        prefix.push(normalizeFloat(vector[index]));
      }
      const quantized = GroupWiseQuantizer.quantize(
        prefix,
        Math.min(dimension, 64),
        GroupWiseQuantizer.Format.INT4,
        0
      );
      result.push(GroupWiseQuantizer.dequantize(quantized));
    }
    return result;
  }
}

export default MatryoshkaVectorQuantizer;
