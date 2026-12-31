import { InvalidArgumentError } from "dcp-js";

/** Loaded triangle mesh with the original OBJ face-line count. */
export interface TeapotMesh {
  vertices: number[][];
  faces: number[][];
  faceCount: number;
}

/** Shared ASCII/UTF-8 loader for the public Utah teapot OBJ fixture. */
export class TeapotObj {
  private constructor() {}

  /** Decodes UTF-8 bytes into a string without relying on runtime text helpers. */
  private static decodeUtf8(bytes: ArrayLike<number>): string {
    let text = "";
    let index = 0;
    while (index < bytes.length) {
      const first = bytes[index++] & 0xff;
      if (first < 0x80) {
        text += String.fromCharCode(first);
      } else if (first >= 0xc0 && first < 0xe0) {
        if (index >= bytes.length) {
          throw new InvalidArgumentError("Invalid UTF-8 fixture data.");
        }
        const second = bytes[index++] & 0xff;
        text += String.fromCharCode(((first & 0x1f) << 6) | (second & 0x3f));
      } else if (first >= 0xe0 && first < 0xf0) {
        if (index + 1 >= bytes.length) {
          throw new InvalidArgumentError("Invalid UTF-8 fixture data.");
        }
        const second = bytes[index++] & 0xff;
        const third = bytes[index++] & 0xff;
        text += String.fromCharCode(
          ((first & 0x0f) << 12) | ((second & 0x3f) << 6) | (third & 0x3f)
        );
      } else if (first >= 0xf0 && first < 0xf8) {
        if (index + 2 >= bytes.length) {
          throw new InvalidArgumentError("Invalid UTF-8 fixture data.");
        }
        const second = bytes[index++] & 0xff;
        const third = bytes[index++] & 0xff;
        const fourth = bytes[index++] & 0xff;
        let codePoint =
          ((first & 0x07) << 18) |
          ((second & 0x3f) << 12) |
          ((third & 0x3f) << 6) |
          (fourth & 0x3f);
        codePoint -= 0x10000;
        text += String.fromCharCode(0xd800 + (codePoint >> 10));
        text += String.fromCharCode(0xdc00 + (codePoint & 0x3ff));
      } else {
        throw new InvalidArgumentError("Invalid UTF-8 fixture data.");
      }
    }
    return text;
  }

  private static splitWhitespace(line: string): string[] {
    const tokens: string[] = [];
    let index = 0;
    while (index < line.length) {
      while (index < line.length) {
        const character = line.charCodeAt(index);
        if (
          character !== 32 &&
          character !== 9 &&
          character !== 10 &&
          character !== 13 &&
          character !== 12
        ) {
          break;
        }
        index++;
      }
      if (index >= line.length) break;
      const start = index;
      while (index < line.length) {
        const character = line.charCodeAt(index);
        if (
          character === 32 ||
          character === 9 ||
          character === 10 ||
          character === 13 ||
          character === 12
        ) {
          break;
        }
        index++;
      }
      tokens.push(line.substring(start, index));
    }
    return tokens;
  }

  private static parseCoordinate(token: string): number {
    if (
      token.length === 0 ||
      !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(token)
    ) {
      throw new InvalidArgumentError("Invalid teapot coordinate: " + token);
    }
    const value = Number(token);
    if (!isFinite(value)) {
      throw new InvalidArgumentError("Invalid teapot coordinate: " + token);
    }
    return value;
  }

  private static parseFaceVertex(token: string): number {
    if (token.length === 0 || !/^[+-]?\d+$/.test(token)) {
      throw new InvalidArgumentError("Invalid teapot face vertex: " + token);
    }
    return Number(token);
  }

  /** Parses OBJ text or UTF-8 bytes, triangulating polygonal faces. */
  public static parse(data: string | ArrayLike<number>): TeapotMesh {
    if (data === null || data === undefined) {
      throw new InvalidArgumentError("Teapot OBJ data must not be null.");
    }
    const text = typeof data === "string" ? data : TeapotObj.decodeUtf8(data);
    const normalized = text.split("\r\n").join("\n").split("\r").join("\n");
    const lines = normalized.split("\n");
    const vertices: number[][] = [];
    const faces: number[][] = [];
    let faceCount = 0;
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
      const line = lines[lineIndex];
      if (line.substring(0, 2) === "v ") {
        const parts = TeapotObj.splitWhitespace(line);
        if (parts.length < 4) {
          throw new InvalidArgumentError("Invalid teapot vertex line.");
        }
        const x = TeapotObj.parseCoordinate(parts[1]);
        const y = TeapotObj.parseCoordinate(parts[2]);
        const z = TeapotObj.parseCoordinate(parts[3]);
        vertices.push([x, y, z]);
      } else if (line.substring(0, 2) === "f ") {
        faceCount++;
        const tokens = TeapotObj.splitWhitespace(line);
        const polygon: number[] = [];
        for (let tokenIndex = 1; tokenIndex < tokens.length; tokenIndex++) {
          const slash = tokens[tokenIndex].indexOf("/");
          const vertexToken =
            slash < 0 ? tokens[tokenIndex] : tokens[tokenIndex].substring(0, slash);
          const parsed = TeapotObj.parseFaceVertex(vertexToken);
          let vertex = parsed < 0 ? vertices.length + parsed : parsed - 1;
          if (vertex < 0 || vertex >= vertices.length) {
            throw new InvalidArgumentError(
              "Invalid teapot face vertex: " + vertexToken
            );
          }
          polygon.push(vertex);
        }
        for (let index = 1; index + 1 < polygon.length; index++) {
          faces.push([polygon[0], polygon[index], polygon[index + 1]]);
        }
      }
    }
    return { vertices: vertices, faces: faces, faceCount: faceCount };
  }

  /** Alias for parse, accepting the bundled OBJ fixture as text or bytes. */
  public static load(data: string | ArrayLike<number>): TeapotMesh {
    return TeapotObj.parse(data);
  }
}

/** Convenience parser mirroring TeapotObj.parse. */
export function parseTeapotObj(data: string | ArrayLike<number>): TeapotMesh {
  return TeapotObj.parse(data);
}

export default TeapotObj;
