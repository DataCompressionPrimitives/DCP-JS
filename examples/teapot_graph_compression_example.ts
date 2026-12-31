import {
  Base128Varint,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  InvalidArgumentError,
  Morton3D,
  RangeCodec,
  UnsignedInteger,
  javaRound
} from "dcp-js";
import { TeapotObj } from "./teapot_obj.js";
import type { TeapotMesh } from "./teapot_obj.js";

/** Magic header of the compressed teapot graph stream. */
export const TEAPOT_GRAPH_MAGIC = "DCPGRAPH";
/** Version of the compressed teapot graph stream. */
export const TEAPOT_GRAPH_VERSION = 1;
const MORTON_BITS = 10;
const MORTON_MAXIMUM = (1 << MORTON_BITS) - 1;
const MAGIC_BYTES = [68, 67, 80, 71, 82, 65, 80, 72];
const HEADER_BYTES = MAGIC_BYTES.length + 1 + 4 * 4;
const MAXIMUM_INT32 = 2147483647;

/** Summary of Morton-ordered CSR graph compression on the teapot mesh. */
export interface TeapotGraphCompressionResult {
  vertexCount: number;
  triangleCount: number;
  undirectedEdgeCount: number;
  directedAdjacencyCount: number;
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

function toBytes(data: ArrayLike<number>): Uint8Array {
  if (data instanceof Uint8Array) return data;
  const bytes = new Uint8Array(data.length);
  for (let index = 0; index < data.length; index++) {
    bytes[index] = data[index] & 0xff;
  }
  return bytes;
}

function readUnsignedVarint(input: ByteArrayBitInputStream): number {
  try {
    return Base128Varint.readUnsigned(input);
  } catch (error) {
    throw new InvalidArgumentError("Truncated graph varint stream.");
  }
}

function arraysEqual(first: number[], second: number[]): boolean {
  if (first.length !== second.length) return false;
  for (let index = 0; index < first.length; index++) {
    if (first[index] !== second[index]) return false;
  }
  return true;
}

function mortonOrder(vertices: number[][]): number[] {
  const minimum = [Infinity, Infinity, Infinity];
  const maximum = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < vertices.length; index++) {
    const vertex = vertices[index];
    for (let axis = 0; axis < 3; axis++) {
      minimum[axis] = Math.min(minimum[axis], vertex[axis]);
      maximum[axis] = Math.max(maximum[axis], vertex[axis]);
    }
  }
  const x: number[] = [];
  const y: number[] = [];
  const z: number[] = [];
  for (let index = 0; index < vertices.length; index++) {
    const vertex = vertices[index];
    x.push(quantize(vertex[0], minimum[0], maximum[0]));
    y.push(quantize(vertex[1], minimum[1], maximum[1]));
    z.push(quantize(vertex[2], minimum[2], maximum[2]));
  }
  return Morton3D.sortOrder(x, y, z);
}

function quantize(value: number, minimum: number, maximum: number): number {
  if (maximum <= minimum) return 0;
  return javaRound(((value - minimum) / (maximum - minimum)) * MORTON_MAXIMUM);
}

/** Composable graph compression showcase on the Utah teapot mesh. */
export class TeapotGraphCompressionExample {
  private constructor() {}

  /** Encodes sorted CSR adjacency rows as a compressed DCP graph stream. */
  public static encode(
    adjacency: number[][] | null | undefined,
    directedCount: number
  ): Uint8Array {
    if (adjacency === null || adjacency === undefined) {
      throw new InvalidArgumentError("Adjacency must not be null.");
    }
    for (let index = 0; index < adjacency.length; index++) {
      if (adjacency[index] === null || adjacency[index] === undefined) {
        throw new InvalidArgumentError("Adjacency row must not be null.");
      }
    }
    const varints = new ByteArrayBitOutputStream();
    for (let rowIndex = 0; rowIndex < adjacency.length; rowIndex++) {
      Base128Varint.writeUnsigned(varints, adjacency[rowIndex].length);
    }
    for (let rowIndex = 0; rowIndex < adjacency.length; rowIndex++) {
      const row = adjacency[rowIndex];
      let previous = -1;
      for (let index = 0; index < row.length; index++) {
        const neighbor = row[index];
        if (neighbor <= previous || neighbor >= adjacency.length) {
          throw new InvalidArgumentError("Adjacency rows must be sorted and in range.");
        }
        Base128Varint.writeUnsigned(varints, neighbor - previous);
        previous = neighbor;
      }
    }
    const varintData = varints.toByteArray();
    const compressed = new RangeCodec().encode(varintData);
    const output = new ByteArrayBitOutputStream();
    output.writeBytes(toBytes(MAGIC_BYTES), 0, MAGIC_BYTES.length);
    new UnsignedInteger(TEAPOT_GRAPH_VERSION, 8).writeTo(output);
    new UnsignedInteger(adjacency.length, 32).writeTo(output);
    new UnsignedInteger(directedCount, 32).writeTo(output);
    new UnsignedInteger(varintData.length, 32).writeTo(output);
    new UnsignedInteger(compressed.length, 32).writeTo(output);
    output.writeBytes(compressed, 0, compressed.length);
    return output.toByteArray();
  }

  /** Decodes a compressed DCP graph stream back into sorted adjacency rows. */
  public static decode(encoded: ArrayLike<number> | null | undefined): number[][] {
    if (encoded === null || encoded === undefined) {
      throw new InvalidArgumentError("Encoded graph must not be null.");
    }
    const bytes = toBytes(encoded);
    if (bytes.length < HEADER_BYTES) {
      throw new InvalidArgumentError("Truncated graph stream header.");
    }
    const input = new ByteArrayBitInputStream(bytes);
    const magic = new Uint8Array(MAGIC_BYTES.length);
    input.readBytes(magic, 0, magic.length);
    for (let index = 0; index < MAGIC_BYTES.length; index++) {
      if (magic[index] !== MAGIC_BYTES[index]) {
        throw new InvalidArgumentError("Invalid graph stream magic.");
      }
    }
    const version = new UnsignedInteger(8).readFrom(input).value();
    if (version !== TEAPOT_GRAPH_VERSION) {
      throw new InvalidArgumentError(
        "Unsupported graph stream version: " + version
      );
    }
    const vertexCount = TeapotGraphCompressionExample.readHeaderInt(input);
    const directedCount = TeapotGraphCompressionExample.readHeaderInt(input);
    const varintLength = TeapotGraphCompressionExample.readHeaderInt(input);
    const compressedLength = TeapotGraphCompressionExample.readHeaderInt(input);
    if (compressedLength > bytes.length - HEADER_BYTES) {
      throw new InvalidArgumentError("Truncated graph stream.");
    }
    const compressed = new Uint8Array(compressedLength);
    input.readBytes(compressed, 0, compressedLength);
    let varintData: Uint8Array;
    try {
      varintData = new RangeCodec().decode(compressed, varintLength);
    } catch (error) {
      throw new InvalidArgumentError("Invalid graph stream payload.");
    }
    const varintInput = new ByteArrayBitInputStream(varintData);
    const degrees: number[] = [];
    let total = 0;
    for (let vertex = 0; vertex < vertexCount; vertex++) {
      const degree = readUnsignedVarint(varintInput);
      if (
        degree < 0 ||
        degree > vertexCount ||
        total + degree > directedCount
      ) {
        throw new InvalidArgumentError("Invalid graph degree.");
      }
      degrees.push(degree);
      total += degree;
    }
    if (total !== directedCount) {
      throw new InvalidArgumentError(
        "Graph degree sum does not match edge count."
      );
    }
    const adjacency: number[][] = [];
    for (let vertex = 0; vertex < vertexCount; vertex++) {
      const row: number[] = [];
      let previous = -1;
      for (let index = 0; index < degrees[vertex]; index++) {
        const delta = readUnsignedVarint(varintInput);
        if (delta < 1 || delta > vertexCount || previous + delta >= vertexCount) {
          throw new InvalidArgumentError("Invalid graph adjacency delta.");
        }
        previous += delta;
        row.push(previous);
      }
      adjacency.push(row);
    }
    return adjacency;
  }

  private static readHeaderInt(input: ByteArrayBitInputStream): number {
    const value = new UnsignedInteger(32).readFrom(input).value();
    if (value > MAXIMUM_INT32) {
      throw new InvalidArgumentError("Invalid graph stream header.");
    }
    return value;
  }

  /** Runs the Morton-ordered CSR teapot graph compression demo. */
  public static run(
    data: string | ArrayLike<number> | TeapotMesh
  ): TeapotGraphCompressionResult {
    const mesh = toMesh(data);
    const vertices = mesh.vertices;
    const vertexCount = vertices.length;
    const unordered: number[][] = [];
    for (let vertex = 0; vertex < vertexCount; vertex++) unordered.push([]);
    for (let faceIndex = 0; faceIndex < mesh.faces.length; faceIndex++) {
      const face = mesh.faces[faceIndex];
      for (let edge = 0; edge < 3; edge++) {
        const first = face[edge];
        const second = face[(edge + 1) % 3];
        if (first === second) continue;
        if (unordered[first].indexOf(second) < 0) unordered[first].push(second);
        if (unordered[second].indexOf(first) < 0) unordered[second].push(first);
      }
    }
    const order = mortonOrder(vertices);
    const newIndex: number[] = [];
    for (let index = 0; index < vertexCount; index++) newIndex.push(0);
    for (let index = 0; index < vertexCount; index++) {
      newIndex[order[index]] = index;
    }
    const adjacency: number[][] = [];
    let directedCount = 0;
    for (let index = 0; index < vertexCount; index++) {
      const source = unordered[order[index]];
      const remapped: number[] = [];
      for (let neighborIndex = 0; neighborIndex < source.length; neighborIndex++) {
        remapped.push(newIndex[source[neighborIndex]]);
      }
      remapped.sort(function (first: number, second: number): number {
        return first - second;
      });
      adjacency.push(remapped);
      directedCount += remapped.length;
    }
    const encoded = TeapotGraphCompressionExample.encode(adjacency, directedCount);
    const decoded = TeapotGraphCompressionExample.decode(encoded);
    let roundTrip = decoded.length === adjacency.length;
    for (let index = 0; roundTrip && index < adjacency.length; index++) {
      roundTrip = arraysEqual(adjacency[index], decoded[index]);
    }
    const rawBytes = vertexCount * 4 + directedCount * 4;
    return {
      vertexCount: vertexCount,
      triangleCount: mesh.faces.length,
      undirectedEdgeCount: directedCount / 2,
      directedAdjacencyCount: directedCount,
      rawBytes: rawBytes,
      compressedBytes: encoded.length,
      roundTrip: roundTrip
    };
  }
}

/** Convenience wrapper mirroring TeapotGraphCompressionExample.encode. */
export function encodeTeapotGraph(
  adjacency: number[][] | null | undefined,
  directedCount: number
): Uint8Array {
  return TeapotGraphCompressionExample.encode(adjacency, directedCount);
}

/** Convenience wrapper mirroring TeapotGraphCompressionExample.decode. */
export function decodeTeapotGraph(
  encoded: ArrayLike<number> | null | undefined
): number[][] {
  return TeapotGraphCompressionExample.decode(encoded);
}

/** Convenience wrapper mirroring TeapotGraphCompressionExample.run. */
export function runTeapotGraphCompression(
  data: string | ArrayLike<number> | TeapotMesh
): TeapotGraphCompressionResult {
  return TeapotGraphCompressionExample.run(data);
}

export default TeapotGraphCompressionExample;
