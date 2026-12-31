import {
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  GroupWiseQuantizer,
  TensorTrainPacking,
  TensorTrainPackingCore
} from "dcp-js";

const TENSOR_TRAIN_GRID_SIZE = 16;
const TENSOR_TRAIN_RANK = 3;
const TENSOR_TRAIN_GROUP_SIZE = 16;
const TENSOR_TRAIN_QUERY_X = [0, 3, 8, 12, 15, 5];
const TENSOR_TRAIN_QUERY_Y = [0, 7, 8, 4, 15, 11];

/** Summarizes tensor-train quantization, packing and coordinate queries. */
export class TensorTrainCoordinateResult {
  public readonly gridSize: number;
  public readonly parameterCount: number;
  public readonly packedBytes: number;
  public readonly queryCount: number;
  public readonly maxAbsError: number;
  public readonly coreVersusDenseError: number;
  public readonly packRoundTrip: boolean;

  constructor(
    gridSize: number,
    parameterCount: number,
    packedBytes: number,
    queryCount: number,
    maxAbsError: number,
    coreVersusDenseError: number,
    packRoundTrip: boolean
  ) {
    this.gridSize = gridSize;
    this.parameterCount = parameterCount;
    this.packedBytes = packedBytes;
    this.queryCount = queryCount;
    this.maxAbsError = maxAbsError;
    this.coreVersusDenseError = coreVersusDenseError;
    this.packRoundTrip = packRoundTrip;
  }
}

/**
 * Coordinate function stored as quantized tensor-train cores and evaluated by contraction.
 */
export class TensorTrainCoordinateExample {
  public static readonly GRID_SIZE = TENSOR_TRAIN_GRID_SIZE;
  public static readonly RANK = TENSOR_TRAIN_RANK;
  public static readonly GROUP_SIZE = TENSOR_TRAIN_GROUP_SIZE;
  public static readonly QUERY_X = TENSOR_TRAIN_QUERY_X;
  public static readonly QUERY_Y = TENSOR_TRAIN_QUERY_Y;

  private constructor() {}

  private static coordinate(index: number): number {
    return -1.0 + 2.0 * index / (TENSOR_TRAIN_GRID_SIZE - 1);
  }

  private static coordinateFunction(x: number, y: number): number {
    return 0.5 + 0.75 * x * y +
      0.25 * Math.sin(Math.PI * x) * Math.cos(Math.PI * y);
  }

  private static firstCoreValues(): number[] {
    const values: number[] = [];
    for (let index = 0; index < TENSOR_TRAIN_GRID_SIZE * TENSOR_TRAIN_RANK; index++) {
      values.push(0.0);
    }
    for (let xIndex = 0; xIndex < TENSOR_TRAIN_GRID_SIZE; xIndex++) {
      const x = TensorTrainCoordinateExample.coordinate(xIndex);
      const base = xIndex * TENSOR_TRAIN_RANK;
      values[base] = 0.5;
      values[base + 1] = x;
      values[base + 2] = 0.25 * Math.sin(Math.PI * x);
    }
    return values;
  }

  private static secondCoreValues(): number[] {
    const values: number[] = [];
    for (let index = 0; index < TENSOR_TRAIN_RANK * TENSOR_TRAIN_GRID_SIZE; index++) {
      values.push(0.0);
    }
    for (let yIndex = 0; yIndex < TENSOR_TRAIN_GRID_SIZE; yIndex++) {
      const y = TensorTrainCoordinateExample.coordinate(yIndex);
      values[yIndex] = 1.0;
      values[TENSOR_TRAIN_GRID_SIZE + yIndex] = 0.75 * y;
      values[2 * TENSOR_TRAIN_GRID_SIZE + yIndex] = Math.cos(Math.PI * y);
    }
    return values;
  }

  private static quantizeCore(core: TensorTrainPackingCore): TensorTrainPackingCore {
    const source = core.values();
    const quantized = GroupWiseQuantizer.quantize(
      source,
      TENSOR_TRAIN_GROUP_SIZE,
      GroupWiseQuantizer.Format.INT4,
      0
    );
    const restored = GroupWiseQuantizer.dequantize(quantized);
    return new TensorTrainPackingCore(
      core.leftRank(),
      core.physicalSize(),
      core.rightRank(),
      restored
    );
  }

  private static valuesEqual(first: ArrayLike<number>, second: ArrayLike<number>): boolean {
    if (first.length !== second.length) {
      return false;
    }
    for (let index = 0; index < first.length; index++) {
      if (first[index] !== second[index]) {
        return false;
      }
    }
    return true;
  }

  /** Runs the tensor-train coordinate demo and returns its summary. */
  public static run(): TensorTrainCoordinateResult {
    const first = new TensorTrainPackingCore(
      1,
      TENSOR_TRAIN_GRID_SIZE,
      TENSOR_TRAIN_RANK,
      TensorTrainCoordinateExample.firstCoreValues()
    );
    const second = new TensorTrainPackingCore(
      TENSOR_TRAIN_RANK,
      TENSOR_TRAIN_GRID_SIZE,
      1,
      TensorTrainCoordinateExample.secondCoreValues()
    );
    const quantized = [
      TensorTrainCoordinateExample.quantizeCore(first),
      TensorTrainCoordinateExample.quantizeCore(second)
    ];
    const output = new ByteArrayBitOutputStream();
    TensorTrainPacking.pack(output, quantized);
    const packed = output.toByteArray();
    const unpacked = TensorTrainPacking.unpack(new ByteArrayBitInputStream(packed));
    let packRoundTrip = unpacked.length === quantized.length;
    for (let index = 0; packRoundTrip && index < quantized.length; index++) {
      packRoundTrip = TensorTrainCoordinateExample.valuesEqual(
        quantized[index].values(),
        unpacked[index].values()
      );
    }
    const dense = TensorTrainPacking.contract(unpacked);
    let maxAbsError = 0.0;
    let coreVersusDenseError = 0.0;
    for (let query = 0; query < TENSOR_TRAIN_QUERY_X.length; query++) {
      const xIndex = TENSOR_TRAIN_QUERY_X[query];
      const yIndex = TENSOR_TRAIN_QUERY_Y[query];
      const expected = TensorTrainCoordinateExample.coordinateFunction(
        TensorTrainCoordinateExample.coordinate(xIndex),
        TensorTrainCoordinateExample.coordinate(yIndex)
      );
      const viaCore = TensorTrainPacking.contractAt(unpacked, xIndex, yIndex);
      const viaDense = dense[xIndex * TENSOR_TRAIN_GRID_SIZE + yIndex];
      const absError = Math.abs(expected - viaCore);
      if (absError > maxAbsError) {
        maxAbsError = absError;
      }
      const coreDenseError = Math.abs(viaCore - viaDense);
      if (coreDenseError > coreVersusDenseError) {
        coreVersusDenseError = coreDenseError;
      }
    }
    const parameterCount =
      first.leftRank() * first.physicalSize() * first.rightRank() +
      second.leftRank() * second.physicalSize() * second.rightRank();
    return new TensorTrainCoordinateResult(
      TENSOR_TRAIN_GRID_SIZE,
      parameterCount,
      packed.length,
      TENSOR_TRAIN_QUERY_X.length,
      maxAbsError,
      coreVersusDenseError,
      packRoundTrip
    );
  }

  public static main(_args?: string[]): void {
    const result = TensorTrainCoordinateExample.run();
    console.log(
      "Tensor-train coordinate: grid=" + result.gridSize + "x" + result.gridSize +
        " params=" + result.parameterCount + " packed=" + result.packedBytes +
        " bytes queries=" + result.queryCount + " maxErr=" + result.maxAbsError.toFixed(4) +
        " denseErr=" + result.coreVersusDenseError.toFixed(6) +
        " exactPack=" + result.packRoundTrip
    );
  }
}

export function runTensorTrainCoordinate(): TensorTrainCoordinateResult {
  return TensorTrainCoordinateExample.run();
}

export default TensorTrainCoordinateExample;
