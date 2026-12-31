import {
  GaussianSplatLod,
  InvalidArgumentError,
  SplatAttributeAtlas
} from "dcp-js";
import { TeapotObj } from "./teapot_obj.js";
import type { TeapotMesh } from "./teapot_obj.js";

/** Summary of teapot splat LOD clustering and wavelet attribute atlas round-trip. */
export interface TeapotSplatLodResult {
  splatCount: number;
  clusterCount: number;
  atlasWidth: number;
  atlasHeight: number;
  residualsExact: boolean;
  waveletError: number;
}

function toVertices(data: string | ArrayLike<number> | TeapotMesh | number[][]): number[][] {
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

/** Real-world 3D Gaussian-splat LOD showcase built from the Utah teapot vertices. */
export class TeapotSplatLodExample {
  private constructor() {}

  /** Creates one synthetic splat per teapot vertex. */
  public static loadSplats(vertices: number[][]): GaussianSplatLod.Splat[] {
    const splats: GaussianSplatLod.Splat[] = [];
    const scale = [0.05, 0.05, 0.05];
    for (let index = 0; index < vertices.length; index++) {
      const vertex = vertices[index];
      const position = [vertex[0], vertex[1], vertex[2]];
      splats.push(
        new GaussianSplatLod.Splat(position, scale, 0, 0.8, position)
      );
    }
    return splats;
  }

  /** Runs teapot splat clustering and wavelet attribute atlas round-trip. */
  public static run(
    data: string | ArrayLike<number> | TeapotMesh | number[][]
  ): TeapotSplatLodResult {
    const vertices = toVertices(data);
    const splats = TeapotSplatLodExample.loadSplats(vertices);
    const clusters = GaussianSplatLod.buildClusters(splats, 32);
    let exact = true;
    for (let clusterIndex = 0; clusterIndex < clusters.length && exact; clusterIndex++) {
      const cluster = clusters[clusterIndex];
      const reconstructed = cluster.reconstructChildPositions();
      const children = cluster.children();
      for (let index = 0; index < children.length && exact; index++) {
        const expected = children[index].position();
        for (let axis = 0; axis < 3; axis++) {
          if (Math.abs(expected[axis] - reconstructed[index][axis]) > 1.0e-5) {
            exact = false;
            break;
          }
        }
      }
    }
    const atlas = SplatAttributeAtlas.fromSplats(splats);
    const inverse = atlas.waveletForward().waveletInverse();
    let maxError = 0.0;
    for (let channel = 0; channel < atlas.channels(); channel++) {
      const original = atlas.plane(channel);
      const restored = inverse.plane(channel);
      for (let index = 0; index < original.length; index++) {
        const difference = Math.abs(original[index] - restored[index]);
        if (difference > maxError) maxError = difference;
      }
    }
    return {
      splatCount: splats.length,
      clusterCount: clusters.length,
      atlasWidth: atlas.width(),
      atlasHeight: atlas.height(),
      residualsExact: exact,
      waveletError: maxError
    };
  }
}

/** Convenience helper mirroring TeapotSplatLodExample.loadSplats. */
export function loadTeapotSplats(vertices: number[][]): GaussianSplatLod.Splat[] {
  return TeapotSplatLodExample.loadSplats(vertices);
}

/** Convenience wrapper mirroring TeapotSplatLodExample.run. */
export function runTeapotSplatLod(
  data: string | ArrayLike<number> | TeapotMesh | number[][]
): TeapotSplatLodResult {
  return TeapotSplatLodExample.run(data);
}

export default TeapotSplatLodExample;
