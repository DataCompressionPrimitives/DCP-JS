import { IndexOutOfBoundsError, InvalidArgumentError } from "../errors.js";
import { copyFloatArray, isIntegerNumber, toFloat32 } from "./graphics_support.js";

/** Immutable fixed-capacity meshlet page with high-water-mark local vertex indices. */
export class MeshletClusterPage {
  private static readonly POSITION_COMPONENTS = 3;
  private static readonly MINIMUM_PREDICTOR_VERTICES = 3;

  private readonly id: number;
  private readonly localIndexValues: number[];
  private readonly positionValues: number[];
  private readonly predictorValues: number[];

  private constructor(
    pageId: number,
    localIndices: number[],
    positions: number[],
    predictors: number[]
  ) {
    this.id = pageId;
    this.localIndexValues = localIndices.slice();
    this.positionValues = positions.slice();
    this.predictorValues = predictors.slice();
  }

  /** Builds a meshlet page by localizing global vertex indices and positions. */
  public static build(
    pageId: number,
    maxVertices: number,
    globalIndices: ArrayLike<number> | null | undefined,
    globalPositions: ArrayLike<number> | null | undefined
  ): MeshletClusterPage {
    if (!isIntegerNumber(pageId) || pageId < 0) {
      throw new InvalidArgumentError("Page id must be non-negative.");
    }
    if (!isIntegerNumber(maxVertices) || maxVertices <= 0) {
      throw new InvalidArgumentError("Max vertices must be positive.");
    }
    if (globalIndices === null || globalIndices === undefined || globalPositions === null || globalPositions === undefined) {
      throw new InvalidArgumentError("Indices and positions must not be null.");
    }
    if ((globalPositions.length % MeshletClusterPage.POSITION_COMPONENTS) !== 0) {
      throw new InvalidArgumentError("Global positions must contain xyz triples.");
    }
    const globalVertexCount = globalPositions.length / MeshletClusterPage.POSITION_COMPONENTS;
    const positions = copyFloatArray(globalPositions);
    const localByGlobal: { [key: string]: number } = Object.create(null);
    const localIndices: number[] = [];
    const localPositions: number[] = [];
    const capacityLength = maxVertices * MeshletClusterPage.POSITION_COMPONENTS;
    for (let index = 0; index < capacityLength; index++) localPositions.push(0.0);
    const predictors: number[] = [];
    let localCount = 0;
    for (let index = 0; index < globalIndices.length; index++) {
      const globalIndex = globalIndices[index];
      if (
        !isIntegerNumber(globalIndex) ||
        globalIndex < 0 ||
        globalIndex >= globalVertexCount
      ) {
        throw new InvalidArgumentError("Meshlet global vertex index out of range.");
      }
      const key = String(globalIndex);
      let local = localByGlobal[key];
      if (local === undefined) {
        if (localCount >= maxVertices) {
          throw new InvalidArgumentError("Meshlet page capacity exceeded.");
        }
        local = localCount++;
        localByGlobal[key] = local;
        for (let axis = 0; axis < MeshletClusterPage.POSITION_COMPONENTS; axis++) {
          let predicted = 0.0;
          let predictorIndex = -1;
          if (localCount >= MeshletClusterPage.MINIMUM_PREDICTOR_VERTICES) {
            predictorIndex = local - 1;
            const first = Math.max(0, local - 2) * MeshletClusterPage.POSITION_COMPONENTS;
            const second = Math.max(0, local - 1) * MeshletClusterPage.POSITION_COMPONENTS;
            if (globalVertexCount > 0) {
              predicted = toFloat32(positions[first + axis] + positions[second + axis]);
              const third =
                Math.max(0, local - MeshletClusterPage.MINIMUM_PREDICTOR_VERTICES) *
                  MeshletClusterPage.POSITION_COMPONENTS +
                axis;
              predicted = toFloat32(predicted - positions[third]);
            }
          }
          const target = globalIndex * MeshletClusterPage.POSITION_COMPONENTS + axis;
          const difference = toFloat32(positions[target] - predicted);
          localPositions[local * MeshletClusterPage.POSITION_COMPONENTS + axis] = toFloat32(
            predicted + difference
          );
          predictors[index] = predictorIndex;
        }
      }
      localIndices.push(local);
      predictors[index] = local;
    }
    const usedPositions = localPositions.slice(
      0,
      localCount * MeshletClusterPage.POSITION_COMPONENTS
    );
    return new MeshletClusterPage(pageId, localIndices, usedPositions, predictors);
  }

  /** Returns the page identifier. */
  public pageId(): number {
    return this.id;
  }

  /** Returns the number of unique vertices in the page. */
  public vertexCount(): number {
    return this.positionValues.length / MeshletClusterPage.POSITION_COMPONENTS;
  }

  /** Returns a copy of the localized index sequence. */
  public localIndices(): number[] {
    return this.localIndexValues.slice();
  }

  /** Returns a copy of all local vertex positions. */
  public localPositions(): number[] {
    return this.positionValues.slice();
  }

  /** Returns a copy of the per-index predictor values. */
  public predictors(): number[] {
    return this.predictorValues.slice();
  }

  /** Returns the x, y, z position of one local vertex. */
  public position(localIndex: number): number[] {
    if (
      !isIntegerNumber(localIndex) ||
      localIndex < 0 ||
      localIndex >= this.vertexCount()
    ) {
      throw new IndexOutOfBoundsError("Local vertex index out of range: " + localIndex);
    }
    const base = localIndex * MeshletClusterPage.POSITION_COMPONENTS;
    return [this.positionValues[base], this.positionValues[base + 1], this.positionValues[base + 2]];
  }
}

export default MeshletClusterPage;
