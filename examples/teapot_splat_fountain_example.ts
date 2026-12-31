import {
  GaussianSplatLod,
  InvalidArgumentError,
  InvalidStateError,
  XorFountainCodec,
  XorFountainDecoder
} from "dcp-js";
import { TeapotObj } from "./teapot_obj.js";
import type { TeapotMesh } from "./teapot_obj.js";
import { TeapotSplatLodExample } from "./teapot_splat_lod_example.js";

const CLUSTER_SIZE = 512;
const RESIDUAL_HEADER_BYTES = 4;
const SPATIAL_COMPONENTS = 3;
const RESIDUAL_SYMBOL_OVERHEAD = 3;
const SYMBOL_SEED = 0x7e4705beef;

/** Evaluated splat point set at one progressive decoding stage. */
export interface TeapotSplatPointSet {
  pointCount: number;
  refinedClusters: number;
  maxAbsError: number;
}

/** Summary of progressive fountain-coded teapot splat reconstruction. */
export interface TeapotSplatFountainResult {
  splatCount: number;
  clusterCount: number;
  sourceBlockCount: number;
  symbolCount: number;
  blockSizeBytes: number;
  afterParents: TeapotSplatPointSet;
  afterTwoResiduals: TeapotSplatPointSet;
  fullRecovery: TeapotSplatPointSet;
  fullRoundTrip: boolean;
}

function toVertices(
  data: string | ArrayLike<number> | TeapotMesh | number[][]
): number[][] {
  if (data === null || data === undefined) {
    throw new InvalidArgumentError("Teapot data must not be null.");
  }
  if (typeof data === "string" || data instanceof Uint8Array || Array.isArray(data)) {
    if (Array.isArray(data) && data.length > 0 && Array.isArray(data[0])) {
      return data as number[][];
    }
    return TeapotObj.parse(data as string | ArrayLike<number>).vertices;
  }
  return (data as TeapotMesh).vertices;
}

function serializeParent(
  cluster: GaussianSplatLod.Cluster,
  blockSize: number
): Uint8Array {
  const parent = cluster.parent();
  const position = parent.position();
  const scale = parent.scale();
  const harmonics = parent.sphericalHarmonics();
  const buffer = new ArrayBuffer(blockSize);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let offset = 0;
  for (let axis = 0; axis < SPATIAL_COMPONENTS; axis++) {
    view.setFloat32(offset, position[axis], false);
    offset += 4;
  }
  for (let axis = 0; axis < SPATIAL_COMPONENTS; axis++) {
    view.setFloat32(offset, scale[axis], false);
    offset += 4;
  }
  view.setInt32(offset, parent.packedRotation() | 0, false);
  offset += 4;
  view.setFloat32(offset, parent.opacity(), false);
  offset += 4;
  view.setInt32(offset, cluster.childCount(), false);
  offset += 4;
  view.setInt32(offset, harmonics.length, false);
  offset += 4;
  for (let index = 0; index < harmonics.length; index++) {
    view.setFloat32(offset, harmonics[index], false);
    offset += 4;
  }
  return bytes;
}

function serializeResiduals(
  cluster: GaussianSplatLod.Cluster,
  blockSize: number
): Uint8Array {
  const parentPosition = cluster.parent().position();
  const children = cluster.children();
  const buffer = new ArrayBuffer(blockSize);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  view.setInt32(0, children.length, false);
  let offset = 4;
  for (let childIndex = 0; childIndex < children.length; childIndex++) {
    const childPosition = children[childIndex].position();
    for (let axis = 0; axis < SPATIAL_COMPONENTS; axis++) {
      const residual = childPosition[axis] - parentPosition[axis];
      view.setFloat64(offset, residual, false);
      offset += 8;
    }
  }
  return bytes;
}

function evaluate(
  blocks: Array<Uint8Array | null>,
  clusters: GaussianSplatLod.Cluster[],
  clusterCount: number
): TeapotSplatPointSet {
  let points = 0;
  let refined = 0;
  let maxAbsError = 0.0;
  for (let clusterIndex = 0; clusterIndex < clusterCount; clusterIndex++) {
    const parentBlock = blocks[clusterIndex];
    if (parentBlock === null || parentBlock === undefined) continue;
    if (parentBlock.length < 36) {
      throw new InvalidStateError("Truncated parent cluster block.");
    }
    const parentView = new DataView(
      parentBlock.buffer,
      parentBlock.byteOffset,
      parentBlock.byteLength
    );
    const parentPosition = [0.0, 0.0, 0.0];
    for (let axis = 0; axis < SPATIAL_COMPONENTS; axis++) {
      parentPosition[axis] = parentView.getFloat32(axis * 4, false);
    }
    const childCount = parentView.getInt32(2 * SPATIAL_COMPONENTS * 4 + 4 + 4, false);
    const residualBlock = blocks[clusterCount + clusterIndex];
    if (residualBlock === null || residualBlock === undefined) {
      points++;
      continue;
    }
    const residualView = new DataView(
      residualBlock.buffer,
      residualBlock.byteOffset,
      residualBlock.byteLength
    );
    const residualCount = residualView.getInt32(0, false);
    if (
      residualCount !== childCount ||
      residualCount !== clusters[clusterIndex].childCount() ||
      residualCount < 0 ||
      residualBlock.length - 4 < residualCount * SPATIAL_COMPONENTS * 8
    ) {
      throw new InvalidStateError("Residual block does not match parent cluster.");
    }
    const children = clusters[clusterIndex].children();
    let residualOffset = 4;
    for (let child = 0; child < residualCount; child++) {
      const expected = children[child].position();
      for (let axis = 0; axis < SPATIAL_COMPONENTS; axis++) {
        const residual = residualView.getFloat64(residualOffset, false);
        residualOffset += 8;
        const reconstructed = parentPosition[axis] + residual;
        const difference = Math.abs(expected[axis] - reconstructed);
        if (difference > maxAbsError) maxAbsError = difference;
      }
      points++;
    }
    refined++;
  }
  return {
    pointCount: points,
    refinedClusters: refined,
    maxAbsError: maxAbsError
  };
}

function bytesEqual(first: ArrayLike<number>, second: ArrayLike<number>): boolean {
  if (first.length !== second.length) return false;
  for (let index = 0; index < first.length; index++) {
    if (first[index] !== second[index]) return false;
  }
  return true;
}

/** Progressive Gaussian-splat LOD streaming with fountain symbols. */
export class TeapotSplatFountainExample {
  private constructor() {}

  /** Runs the progressive teapot splat fountain streaming demo. */
  public static run(
    data: string | ArrayLike<number> | TeapotMesh | number[][]
  ): TeapotSplatFountainResult {
    const vertices = toVertices(data);
    const splats = TeapotSplatLodExample.loadSplats(vertices);
    const clusters = GaussianSplatLod.buildClusters(splats, CLUSTER_SIZE);
    const clusterCount = clusters.length;
    const sourceBlockCount = clusterCount * 2;
    const blockSize =
      RESIDUAL_HEADER_BYTES + CLUSTER_SIZE * SPATIAL_COMPONENTS * 8;
    const source = new Uint8Array(sourceBlockCount * blockSize);
    for (let clusterIndex = 0; clusterIndex < clusterCount; clusterIndex++) {
      const parent = serializeParent(clusters[clusterIndex], blockSize);
      const residuals = serializeResiduals(clusters[clusterIndex], blockSize);
      source.set(parent, clusterIndex * blockSize);
      source.set(residuals, (clusterCount + clusterIndex) * blockSize);
    }
    const symbolCount = sourceBlockCount * RESIDUAL_SYMBOL_OVERHEAD;
    const symbols = XorFountainCodec.encode(
      source,
      blockSize,
      symbolCount,
      SYMBOL_SEED
    );
    const decoder = new XorFountainDecoder(sourceBlockCount, blockSize);
    for (let index = 0; index < clusterCount; index++) {
      decoder.addSymbol(symbols[index]);
    }
    const parentPoints = evaluate(decoder.decodePartial(), clusters, clusterCount);
    for (let index = clusterCount; index < clusterCount + 2; index++) {
      decoder.addSymbol(symbols[index]);
    }
    const partialPoints = evaluate(decoder.decodePartial(), clusters, clusterCount);
    for (let index = clusterCount + 2; index < sourceBlockCount; index++) {
      decoder.addSymbol(symbols[index]);
    }
    const fullPoints = evaluate(decoder.decodePartial(), clusters, clusterCount);
    for (let index = sourceBlockCount; index < symbols.length; index++) {
      decoder.addSymbol(symbols[index]);
    }
    const finalBlocks = decoder.decodePartial();
    const finalPoints = evaluate(finalBlocks, clusters, clusterCount);
    let exact =
      finalPoints.pointCount === splats.length &&
      finalPoints.maxAbsError === 0.0;
    for (let block = 0; block < sourceBlockCount && exact; block++) {
      const finalBlock = finalBlocks[block];
      if (finalBlock === null || finalBlock === undefined) {
        exact = false;
        break;
      }
      const expected = source.subarray(block * blockSize, (block + 1) * blockSize);
      exact = bytesEqual(expected, finalBlock);
    }
    return {
      splatCount: splats.length,
      clusterCount: clusterCount,
      sourceBlockCount: sourceBlockCount,
      symbolCount: symbolCount,
      blockSizeBytes: blockSize,
      afterParents: parentPoints,
      afterTwoResiduals: partialPoints,
      fullRecovery: fullPoints,
      fullRoundTrip: exact
    };
  }
}

/** Convenience wrapper mirroring TeapotSplatFountainExample.run. */
export function runTeapotSplatFountain(
  data: string | ArrayLike<number> | TeapotMesh | number[][]
): TeapotSplatFountainResult {
  return TeapotSplatFountainExample.run(data);
}

export default TeapotSplatFountainExample;
