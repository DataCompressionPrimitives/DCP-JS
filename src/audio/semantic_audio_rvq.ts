import { BITS_IN_A_BYTE, BITS_IN_A_SHORT } from "../constants.js";
import { InvalidArgumentError } from "../errors.js";
import type { ProgressiveHint } from "../progressive_hint.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { normalizeFloat } from "../codec/int64.js";
import { FactorizedRvq } from "./factorized_rvq.js";

const DIMENSION_BITS = BITS_IN_A_SHORT;
const TOKEN_BITS = BITS_IN_A_SHORT;
const COUNT_BITS = BITS_IN_A_BYTE;
const MAXIMUM_DIMENSION = (1 << DIMENSION_BITS) - 1;
const MAXIMUM_COUNT = (1 << COUNT_BITS) - 1;
/** Token value used to encode a skipped RVQ stage. */
export const SEMANTIC_AUDIO_RVQ_SKIP_TOKEN = MAXIMUM_DIMENSION;
const MAXIMUM_INDEX = SEMANTIC_AUDIO_RVQ_SKIP_TOKEN - 1;

type SemanticCodebook = Array<Array<number> | null | undefined> | null | undefined;
type ScaleCodebooks =
  | Array<Array<Array<Array<number>> | null | undefined> | null | undefined>
  | null
  | undefined;

/** Semantic-first multi-scale RVQ frame. */
export class SemanticAudioRvqFrame {
  private readonly dimensionValue: number;
  private readonly semanticIndexValue: number;
  private readonly scaleIndicesValue: number[][];

  constructor(dimension: number, semanticIndex: number, scaleIndices: number[][] | null | undefined) {
    if (!isValidInteger(dimension) || dimension <= 0 || dimension > MAXIMUM_DIMENSION) {
      throw new InvalidArgumentError(
        "Dimension must be in range 1-" + MAXIMUM_DIMENSION + "."
      );
    }
    if (
      !isValidInteger(semanticIndex) ||
      semanticIndex < 0 ||
      semanticIndex > MAXIMUM_INDEX
    ) {
      throw new InvalidArgumentError("Semantic index is out of range.");
    }
    if (scaleIndices === null || scaleIndices === undefined || scaleIndices.length > MAXIMUM_COUNT) {
      throw new InvalidArgumentError("Scale token list is invalid.");
    }
    const copy: number[][] = [];
    for (let scale = 0; scale < scaleIndices.length; scale++) {
      const scaleList = scaleIndices[scale];
      if (
        scaleList === null ||
        scaleList === undefined ||
        scaleList.length > MAXIMUM_COUNT
      ) {
        throw new InvalidArgumentError("Scale stage token list is invalid.");
      }
      const stageCopy: number[] = [];
      for (let tokenIndex = 0; tokenIndex < scaleList.length; tokenIndex++) {
        const token = scaleList[tokenIndex];
        if (
          token !== FactorizedRvq.SKIP &&
          (!isValidInteger(token) || token < 0 || token > MAXIMUM_INDEX)
        ) {
          throw new InvalidArgumentError("Scale token is out of range.");
        }
        stageCopy.push(token);
      }
      copy.push(stageCopy);
    }
    this.dimensionValue = dimension;
    this.semanticIndexValue = semanticIndex;
    this.scaleIndicesValue = copy;
  }

  /** Returns the frame vector dimension. */
  public dimension(): number {
    return this.dimensionValue;
  }

  /** Returns the coarse semantic codebook token index. */
  public semanticIndex(): number {
    return this.semanticIndexValue;
  }

  /** Returns a deep copy of per-scale stage token indices. */
  public scaleIndices(): number[][] {
    const copy: number[][] = [];
    for (let scale = 0; scale < this.scaleIndicesValue.length; scale++) {
      copy.push(this.scaleIndicesValue[scale].slice(0));
    }
    return copy;
  }
}

function isValidInteger(value: number): boolean {
  return typeof value === "number" && isFinite(value) && Math.floor(value) === value;
}

function asFloat(values: ArrayLike<number>): number[] {
  const result: number[] = [];
  for (let index = 0; index < values.length; index++) {
    result.push(normalizeFloat(values[index]));
  }
  return result;
}

/**
 * Semantic-first multi-scale audio RVQ frame coding.
 *
 * <p>A frame first selects one coarse semantic codebook token. Each subsequent scale refines the
 * remaining residual with a {@link FactorizedRvq} stage group, so prefixes of the scale tokens give
 * coarse-to-fine reconstructions. Frames serialize as a semantic token followed by one token list
 * per scale, with {@link FactorizedRvq.SKIP} stored as {@code 0xFFFF}.
 *
 * <p>Progressive-hint overloads treat quality layer 0 as the semantic token and quality layer
 * {@code k} ({@code 1..scaleCount}) as adding scale {@code k - 1}. The hint quality-layer cutoff is
 * applied to reconstruction, frame writing and prefix frame reading; the hint's logical-unit count
 * and bit limit are validated by {@link ProgressiveHint} but are not interpreted by this frame
 * helper.
 */
export class SemanticAudioRvq {
  private constructor() {}

  /** Quantizes a vector into a semantic token plus per-scale RVQ stage indices. */
  public static quantizeFrame(
    vector: ArrayLike<number> | null | undefined,
    semanticCodebook: SemanticCodebook,
    scaleCodebooks: ScaleCodebooks
  ): SemanticAudioRvqFrame {
    validateVector(vector);
    const values = asFloat(vector as ArrayLike<number>);
    validateSemanticCodebook(values.length, semanticCodebook);
    validateScaleCodebooks(values.length, scaleCodebooks);
    const semantic = semanticCodebook as Array<Array<number>>;
    const scaleBookList = scaleCodebooks as Array<Array<Array<Array<number>>>>;
    const semanticIndex = nearestSemantic(values, semantic);
    const residual = values.slice(0);
    const semanticEntry = semantic[semanticIndex];
    for (let axis = 0; axis < values.length; axis++) {
      residual[axis] = normalizeFloat(
        residual[axis] - normalizeFloat(semanticEntry[axis])
      );
    }
    const scaleIndices: number[][] = [];
    for (let scale = 0; scale < scaleBookList.length; scale++) {
      const result = FactorizedRvq.quantize(residual, scaleBookList[scale]);
      scaleIndices.push(result.indices());
      const reconstruction = result.reconstruction();
      for (let axis = 0; axis < values.length; axis++) {
        residual[axis] = normalizeFloat(
          residual[axis] - normalizeFloat(reconstruction[axis])
        );
      }
    }
    return new SemanticAudioRvqFrame(values.length, semanticIndex, scaleIndices);
  }

  /** Reconstructs the full vector described by a frame and codebooks. */
  public static reconstruct(
    frame: SemanticAudioRvqFrame | null | undefined,
    semanticCodebook: SemanticCodebook,
    scaleCodebooks: ScaleCodebooks,
    hint?: ProgressiveHint | null
  ): number[] {
    if (hint === null) {
      throw new InvalidArgumentError("Progressive hint must not be null.");
    }
    const prefixes =
      hint === undefined
        ? SemanticAudioRvq.progressiveReconstruction(frame, semanticCodebook, scaleCodebooks)
        : SemanticAudioRvq.progressiveReconstruction(
            frame,
            semanticCodebook,
            scaleCodebooks,
            hint
          );
    return prefixes[prefixes.length - 1].slice(0);
  }

  /** Returns coarse-to-fine reconstruction prefixes, one per quality layer. */
  public static progressiveReconstruction(
    frame: SemanticAudioRvqFrame | null | undefined,
    semanticCodebook: SemanticCodebook,
    scaleCodebooks: ScaleCodebooks,
    hint?: ProgressiveHint | null
  ): number[][] {
    if (hint === null) {
      throw new InvalidArgumentError("Progressive hint must not be null.");
    }
    validateFrameAndCodebooks(frame, semanticCodebook, scaleCodebooks);
    const validFrame = frame as SemanticAudioRvqFrame;
    const scaleIndices = validFrame.scaleIndices();
    const limit =
      hint === undefined
        ? scaleIndices.length
        : allowedScaleCount(scaleIndices.length, hint);
    return progressiveReconstructionUpTo(
      validFrame,
      semanticCodebook as Array<Array<number>>,
      scaleCodebooks as Array<Array<Array<Array<number>>>>,
      limit
    );
  }

  /** Writes a frame (or the prefix allowed by a hint) as bits. */
  public static writeFrame(
    output: BitOutputStream | null | undefined,
    frame: SemanticAudioRvqFrame | null | undefined,
    hint?: ProgressiveHint | null
  ): void {
    if (hint === null) {
      throw new InvalidArgumentError("Progressive hint must not be null.");
    }
    if (frame === null || frame === undefined) {
      throw new InvalidArgumentError("Frame must not be null.");
    }
    const scaleLimit =
      hint === undefined
        ? frame.scaleIndices().length
        : allowedScaleCount(frame.scaleIndices().length, hint);
    writeFrameUpTo(output, frame, scaleLimit);
  }

  /** Reads a frame, or a prefix frame for the hint's allowed quality layers. */
  public static readFrame(
    input: BitInputStream | null | undefined,
    hint?: ProgressiveHint | null
  ): SemanticAudioRvqFrame {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    if (hint === null) {
      throw new InvalidArgumentError("Progressive hint must not be null.");
    }
    return readFrameUpTo(input, hint === undefined ? null : hint);
  }
}

function progressiveReconstructionUpTo(
  frame: SemanticAudioRvqFrame,
  semanticCodebook: Array<Array<number>>,
  scaleCodebooks: Array<Array<Array<Array<number>>>>,
  scaleLimit: number
): number[][] {
  const scaleIndices = frame.scaleIndices();
  const prefixes: number[][] = [];
  const semanticEntry = semanticCodebook[frame.semanticIndex()];
  const first: number[] = [];
  for (let axis = 0; axis < semanticEntry.length; axis++) {
    first.push(normalizeFloat(semanticEntry[axis]));
  }
  prefixes.push(first);
  for (let scale = 0; scale < scaleLimit; scale++) {
    const decoded = FactorizedRvq.reconstruct(
      scaleIndices[scale],
      scaleCodebooks[scale]
    );
    const previous = prefixes[scale];
    const cumulative: number[] = [];
    for (let axis = 0; axis < previous.length; axis++) {
      cumulative.push(normalizeFloat(previous[axis] + normalizeFloat(decoded[axis])));
    }
    prefixes.push(cumulative);
  }
  return prefixes;
}

function writeFrameUpTo(
  output: BitOutputStream | null | undefined,
  frame: SemanticAudioRvqFrame,
  scaleLimit: number
): void {
  if (output === null || output === undefined) {
    throw new InvalidArgumentError("Output must not be null.");
  }
  const scaleIndices = frame.scaleIndices();
  new UnsignedInteger(frame.dimension(), DIMENSION_BITS).writeTo(output);
  new UnsignedInteger(frame.semanticIndex(), TOKEN_BITS).writeTo(output);
  new UnsignedInteger(scaleLimit, COUNT_BITS).writeTo(output);
  for (let scale = 0; scale < scaleLimit; scale++) {
    const stageIndices = scaleIndices[scale];
    new UnsignedInteger(stageIndices.length, COUNT_BITS).writeTo(output);
    for (let stage = 0; stage < stageIndices.length; stage++) {
      const token = stageIndices[stage];
      new UnsignedInteger(
        token === FactorizedRvq.SKIP ? SEMANTIC_AUDIO_RVQ_SKIP_TOKEN : token,
        TOKEN_BITS
      ).writeTo(output);
    }
  }
}

function readFrameUpTo(
  input: BitInputStream,
  hint: ProgressiveHint | null
): SemanticAudioRvqFrame {
  const dimension = new UnsignedInteger(DIMENSION_BITS).readFrom(input).value();
  const semanticIndex = new UnsignedInteger(TOKEN_BITS).readFrom(input).value();
  const scaleCount = new UnsignedInteger(COUNT_BITS).readFrom(input).value();
  const scaleLimit =
    hint === null ? scaleCount : allowedScaleCount(scaleCount, hint);
  const scaleIndices: number[][] = [];
  for (let scale = 0; scale < scaleLimit; scale++) {
    const stageCount = new UnsignedInteger(COUNT_BITS).readFrom(input).value();
    const stageIndices: number[] = [];
    for (let stage = 0; stage < stageCount; stage++) {
      const token = new UnsignedInteger(TOKEN_BITS).readFrom(input).value();
      if (token === SEMANTIC_AUDIO_RVQ_SKIP_TOKEN) {
        stageIndices.push(FactorizedRvq.SKIP);
      } else if (token > MAXIMUM_INDEX) {
        throw new InvalidArgumentError("Encoded RVQ token is out of range.");
      } else {
        stageIndices.push(token);
      }
    }
    scaleIndices.push(stageIndices);
  }
  return new SemanticAudioRvqFrame(dimension, semanticIndex, scaleIndices);
}

function allowedScaleCount(scaleCount: number, hint: ProgressiveHint): number {
  let allowed = 0;
  for (let scale = 0; scale < scaleCount; scale++) {
    if (hint.allowsQualityLayer(scale + 1)) {
      allowed++;
    } else {
      break;
    }
  }
  return allowed;
}

function validateFrameAndCodebooks(
  frame: SemanticAudioRvqFrame | null | undefined,
  semanticCodebook: SemanticCodebook,
  scaleCodebooks: ScaleCodebooks
): void {
  if (frame === null || frame === undefined) {
    throw new InvalidArgumentError("Frame must not be null.");
  }
  validateSemanticCodebook(frame.dimension(), semanticCodebook);
  validateScaleCodebooks(frame.dimension(), scaleCodebooks);
  const semantic = semanticCodebook as Array<Array<number>>;
  const scaleBookList = scaleCodebooks as Array<Array<Array<Array<number>>>>;
  const scaleIndices = frame.scaleIndices();
  if (scaleIndices.length > scaleBookList.length) {
    throw new InvalidArgumentError("Frame scale count exceeds available codebooks.");
  }
  if (frame.semanticIndex() >= semantic.length) {
    throw new InvalidArgumentError("Semantic token is outside its codebook.");
  }
  for (let scale = 0; scale < scaleIndices.length; scale++) {
    if (scaleIndices[scale].length !== scaleBookList[scale].length) {
      throw new InvalidArgumentError("Frame scale stage count does not match codebooks.");
    }
  }
}

function nearestSemantic(vector: number[], codebook: Array<Array<number>>): number {
  let best = -1;
  let bestDistance = Number.MAX_VALUE;
  for (let entry = 0; entry < codebook.length; entry++) {
    let distance = 0.0;
    const candidate = codebook[entry];
    for (let axis = 0; axis < vector.length; axis++) {
      const difference = normalizeFloat(vector[axis] - normalizeFloat(candidate[axis]));
      distance += difference * difference;
    }
    if (distance < bestDistance) {
      bestDistance = distance;
      best = entry;
    }
  }
  return best;
}

function validateVector(vector: ArrayLike<number> | null | undefined): void {
  if (vector === null || vector === undefined || vector.length === 0) {
    throw new InvalidArgumentError("Vector must not be null or empty.");
  }
  for (let index = 0; index < vector.length; index++) {
    if (!isFinite(normalizeFloat(vector[index]))) {
      throw new InvalidArgumentError("Vector values must be finite.");
    }
  }
}

function validateSemanticCodebook(dimension: number, semanticCodebook: SemanticCodebook): void {
  if (
    semanticCodebook === null ||
    semanticCodebook === undefined ||
    semanticCodebook.length === 0
  ) {
    throw new InvalidArgumentError("Semantic codebook must not be null or empty.");
  }
  for (let entry = 0; entry < semanticCodebook.length; entry++) {
    validateEntry(dimension, semanticCodebook[entry]);
  }
}

function validateScaleCodebooks(dimension: number, scaleCodebooks: ScaleCodebooks): void {
  if (scaleCodebooks === null || scaleCodebooks === undefined) {
    throw new InvalidArgumentError("Scale codebooks must not be null.");
  }
  for (let scale = 0; scale < scaleCodebooks.length; scale++) {
    const stages = scaleCodebooks[scale];
    if (stages === null || stages === undefined || stages.length === 0) {
      throw new InvalidArgumentError("Scale stage list must not be null or empty.");
    }
    for (let stage = 0; stage < stages.length; stage++) {
      const stageBook = stages[stage];
      if (stageBook === null || stageBook === undefined || stageBook.length === 0) {
        throw new InvalidArgumentError("Scale codebook stage must not be null or empty.");
      }
      for (let entry = 0; entry < stageBook.length; entry++) {
        validateEntry(dimension, stageBook[entry]);
      }
    }
  }
}

function validateEntry(
  dimension: number,
  entry: Array<number> | null | undefined
): void {
  if (entry === null || entry === undefined || entry.length !== dimension) {
    throw new InvalidArgumentError("Codebook entry dimension mismatch.");
  }
  for (let index = 0; index < entry.length; index++) {
    if (!isFinite(normalizeFloat(entry[index]))) {
      throw new InvalidArgumentError("Codebook values must be finite.");
    }
  }
}

export default SemanticAudioRvq;
