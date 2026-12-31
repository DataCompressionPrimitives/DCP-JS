import {
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  FrameOfReference,
  InvalidArgumentError,
  Morton3D,
  javaRound
} from "dcp-js";
import { TeapotObj } from "./teapot_obj.js";
import type { TeapotMesh } from "./teapot_obj.js";

/** Fixed-point scale used for quantized teapot vertices. */
export const TEAPOT_MESH_SCALE = 1000000.0;

/** Summary of Morton-sorted frame-of-reference vertex coding. */
export interface TeapotMeshCompressionStatistics {
  vertexCount: number;
  faceCount: number;
  rawBytes: number;
  compressedBytes: number;
  roundTrip: boolean;
}

function toMesh(data: string | ArrayLike<number> | TeapotMesh): TeapotMesh {
  if (data === null || data === undefined) {
    throw new InvalidArgumentError("Teapot data must not be null.");
  }
  if (typeof data === "string" || data instanceof Uint8Array || Array.isArray(data)) {
    return TeapotObj.parse(data as string | ArrayLike<number>);
  }
  return data as TeapotMesh;
}

function quantize(value: number, minimum: number, maximum: number): number {
  const span = maximum - minimum;
  if (span === 0.0) return 0;
  const maximumCoordinate = (1 << Morton3D.BITS_PER_COORDINATE) - 1;
  const rounded = Math.max(
    0,
    Math.min(
      maximumCoordinate,
      javaRound(((value - minimum) / span) * maximumCoordinate)
    )
  );
  return rounded;
}

function arraysEqual(first: number[], second: number[]): boolean {
  if (first.length !== second.length) return false;
  for (let index = 0; index < first.length; index++) {
    if (first[index] !== second[index]) return false;
  }
  return true;
}

/** Real-world Utah teapot OBJ compression showcase. */
export class TeapotMeshCompressionExample {
  private constructor() {}

  /** Compresses Morton-ordered quantized teapot vertex columns with FOR. */
  public static run(
    data: string | ArrayLike<number> | TeapotMesh
  ): TeapotMeshCompressionStatistics {
    const mesh = toMesh(data);
    const vertices = mesh.vertices;
    const count = vertices.length;
    const minimum = [Infinity, Infinity, Infinity];
    const maximum = [-Infinity, -Infinity, -Infinity];
    for (let index = 0; index < count; index++) {
      const vertex = vertices[index];
      for (let axis = 0; axis < 3; axis++) {
        minimum[axis] = Math.min(minimum[axis], vertex[axis]);
        maximum[axis] = Math.max(maximum[axis], vertex[axis]);
      }
    }
    const mx: number[] = [];
    const my: number[] = [];
    const mz: number[] = [];
    for (let index = 0; index < count; index++) {
      const vertex = vertices[index];
      mx.push(quantize(vertex[0], minimum[0], maximum[0]));
      my.push(quantize(vertex[1], minimum[1], maximum[1]));
      mz.push(quantize(vertex[2], minimum[2], maximum[2]));
    }
    const order = Morton3D.sortOrder(mx, my, mz);
    const xs: number[] = [];
    const ys: number[] = [];
    const zs: number[] = [];
    for (let index = 0; index < count; index++) {
      const vertex = vertices[order[index]];
      xs.push(javaRound(vertex[0] * TEAPOT_MESH_SCALE) | 0);
      ys.push(javaRound(vertex[1] * TEAPOT_MESH_SCALE) | 0);
      zs.push(javaRound(vertex[2] * TEAPOT_MESH_SCALE) | 0);
    }
    const output = new ByteArrayBitOutputStream();
    FrameOfReference.writeInts(output, xs, 256);
    FrameOfReference.writeInts(output, ys, 256);
    FrameOfReference.writeInts(output, zs, 256);
    const encoded = output.toByteArray();
    const input = new ByteArrayBitInputStream(encoded);
    const restoredX = FrameOfReference.readInts(input);
    const restoredY = FrameOfReference.readInts(input);
    const restoredZ = FrameOfReference.readInts(input);
    const roundTrip =
      arraysEqual(xs, restoredX) &&
      arraysEqual(ys, restoredY) &&
      arraysEqual(zs, restoredZ);
    const rawBytes = count * 3 * 4;
    return {
      vertexCount: count,
      faceCount: mesh.faceCount,
      rawBytes: rawBytes,
      compressedBytes: encoded.length,
      roundTrip: roundTrip
    };
  }
}

/** Convenience wrapper mirroring TeapotMeshCompressionExample.run. */
export function runTeapotMeshCompression(
  data: string | ArrayLike<number> | TeapotMesh
): TeapotMeshCompressionStatistics {
  return TeapotMeshCompressionExample.run(data);
}

export default TeapotMeshCompressionExample;
