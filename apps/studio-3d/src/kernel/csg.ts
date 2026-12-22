import { cross3, dot3, normalize3, sub3, type TriMesh, type Vec3 } from "./mesh";

const EPSILON = 1e-5;

interface Vertex {
  pos: Vec3;
  normal: Vec3;
}

interface Plane {
  normal: Vec3;
  w: number;
}

interface Polygon {
  vertices: Vertex[];
  plane: Plane;
}

export type BooleanOp = "union" | "subtract" | "intersect";

function planeFromPoints(a: Vec3, b: Vec3, c: Vec3): Plane {
  const normal = normalize3(cross3(sub3(b, a), sub3(c, a)));
  return { normal, w: dot3(normal, a) };
}

function flipPlane(p: Plane): Plane {
  return { normal: [-p.normal[0], -p.normal[1], -p.normal[2]], w: -p.w };
}

function lerpVertex(a: Vertex, b: Vertex, t: number): Vertex {
  return {
    pos: [
      a.pos[0] + (b.pos[0] - a.pos[0]) * t,
      a.pos[1] + (b.pos[1] - a.pos[1]) * t,
      a.pos[2] + (b.pos[2] - a.pos[2]) * t,
    ],
    normal: normalize3([
      a.normal[0] + (b.normal[0] - a.normal[0]) * t,
      a.normal[1] + (b.normal[1] - a.normal[1]) * t,
      a.normal[2] + (b.normal[2] - a.normal[2]) * t,
    ]),
  };
}

function flipPolygon(poly: Polygon): Polygon {
  return {
    vertices: poly.vertices
      .slice()
      .reverse()
      .map((v) => ({ pos: v.pos, normal: [-v.normal[0], -v.normal[1], -v.normal[2]] as Vec3 })),
    plane: flipPlane(poly.plane),
  };
}

const COPLANAR = 0;
const FRONT = 1;
const BACK = 2;
const SPANNING = 3;

function splitPolygon(
  plane: Plane,
  polygon: Polygon,
  coplanarFront: Polygon[],
  coplanarBack: Polygon[],
  front: Polygon[],
  back: Polygon[],
): void {
  let polygonType = 0;
  const types: number[] = [];
  for (const v of polygon.vertices) {
    const t = dot3(plane.normal, v.pos) - plane.w;
    const type = t < -EPSILON ? BACK : t > EPSILON ? FRONT : COPLANAR;
    polygonType |= type;
    types.push(type);
  }
  switch (polygonType) {
    case COPLANAR:
      if (dot3(plane.normal, polygon.plane.normal) > 0) coplanarFront.push(polygon);
      else coplanarBack.push(polygon);
      break;
    case FRONT:
      front.push(polygon);
      break;
    case BACK:
      back.push(polygon);
      break;
    default: {
      const f: Vertex[] = [];
      const b: Vertex[] = [];
      const n = polygon.vertices.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ti = types[i];
        const tj = types[j];
        const vi = polygon.vertices[i];
        const vj = polygon.vertices[j];
        if (ti !== BACK) f.push(vi);
        if (ti !== FRONT) b.push(ti !== BACK ? { pos: vi.pos, normal: vi.normal } : vi);
        if ((ti | tj) === SPANNING) {
          const denom = dot3(plane.normal, sub3(vj.pos, vi.pos));
          const t = denom !== 0 ? (plane.w - dot3(plane.normal, vi.pos)) / denom : 0;
          const v = lerpVertex(vi, vj, t);
          f.push(v);
          b.push({ pos: v.pos, normal: v.normal });
        }
      }
      if (f.length >= 3) front.push({ vertices: f, plane: polygon.plane });
      if (b.length >= 3) back.push({ vertices: b, plane: polygon.plane });
      break;
    }
  }
}

class BspNode {
  plane: Plane | null = null;
  front: BspNode | null = null;
  back: BspNode | null = null;
  polygons: Polygon[] = [];

  constructor(polygons?: Polygon[]) {
    if (polygons && polygons.length) this.build(polygons);
  }

  invert(): void {
    for (const p of this.polygons) {
      const flipped = flipPolygon(p);
      p.vertices = flipped.vertices;
      p.plane = flipped.plane;
    }
    if (this.plane) this.plane = flipPlane(this.plane);
    if (this.front) this.front.invert();
    if (this.back) this.back.invert();
    const tmp = this.front;
    this.front = this.back;
    this.back = tmp;
  }

  clipPolygons(polygons: Polygon[]): Polygon[] {
    if (!this.plane) return polygons.slice();
    let front: Polygon[] = [];
    let back: Polygon[] = [];
    for (const p of polygons) splitPolygon(this.plane, p, front, back, front, back);
    if (this.front) front = this.front.clipPolygons(front);
    if (this.back) back = this.back.clipPolygons(back);
    else back = [];
    return front.concat(back);
  }

  clipTo(other: BspNode): void {
    this.polygons = other.clipPolygons(this.polygons);
    if (this.front) this.front.clipTo(other);
    if (this.back) this.back.clipTo(other);
  }

  allPolygons(): Polygon[] {
    let out = this.polygons.slice();
    if (this.front) out = out.concat(this.front.allPolygons());
    if (this.back) out = out.concat(this.back.allPolygons());
    return out;
  }

  build(polygons: Polygon[]): void {
    if (!polygons.length) return;
    if (!this.plane) this.plane = polygons[0].plane;
    const front: Polygon[] = [];
    const back: Polygon[] = [];
    for (const p of polygons) {
      splitPolygon(this.plane, p, this.polygons, this.polygons, front, back);
    }
    if (front.length) {
      if (!this.front) this.front = new BspNode();
      this.front.build(front);
    }
    if (back.length) {
      if (!this.back) this.back = new BspNode();
      this.back.build(back);
    }
  }
}

function meshToPolygons(mesh: TriMesh): Polygon[] {
  const polys: Polygon[] = [];
  const p = mesh.positions;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const ia = mesh.indices[i] * 3;
    const ib = mesh.indices[i + 1] * 3;
    const ic = mesh.indices[i + 2] * 3;
    const a: Vec3 = [p[ia], p[ia + 1], p[ia + 2]];
    const b: Vec3 = [p[ib], p[ib + 1], p[ib + 2]];
    const c: Vec3 = [p[ic], p[ic + 1], p[ic + 2]];
    const plane = planeFromPoints(a, b, c);
    if (dot3(plane.normal, plane.normal) < 0.5) continue;
    polys.push({
      vertices: [
        { pos: a, normal: plane.normal },
        { pos: b, normal: plane.normal },
        { pos: c, normal: plane.normal },
      ],
      plane,
    });
  }
  return polys;
}

function polygonsToMesh(polygons: Polygon[]): TriMesh {
  const positions: number[] = [];
  const indices: number[] = [];
  let base = 0;
  for (const poly of polygons) {
    const n = poly.vertices.length;
    if (n < 3) continue;
    for (const v of poly.vertices) positions.push(v.pos[0], v.pos[1], v.pos[2]);
    for (let i = 2; i < n; i++) {
      indices.push(base, base + i - 1, base + i);
    }
    base += n;
  }
  return { positions, indices };
}

export function csgOp(op: BooleanOp, a: TriMesh, b: TriMesh): TriMesh {
  if (!a.indices.length) return op === "union" ? b : { positions: [], indices: [] };
  if (!b.indices.length) return op === "intersect" ? { positions: [], indices: [] } : a;
  const aNode = new BspNode(meshToPolygons(a));
  const bNode = new BspNode(meshToPolygons(b));

  if (op === "union") {
    aNode.clipTo(bNode);
    bNode.clipTo(aNode);
    bNode.invert();
    bNode.clipTo(aNode);
    bNode.invert();
    aNode.build(bNode.allPolygons());
    return polygonsToMesh(aNode.allPolygons());
  }
  if (op === "subtract") {
    aNode.invert();
    aNode.clipTo(bNode);
    bNode.clipTo(aNode);
    bNode.invert();
    bNode.clipTo(aNode);
    bNode.invert();
    aNode.build(bNode.allPolygons());
    aNode.invert();
    return polygonsToMesh(aNode.allPolygons());
  }
  aNode.invert();
  bNode.clipTo(aNode);
  bNode.invert();
  aNode.clipTo(bNode);
  bNode.clipTo(aNode);
  aNode.build(bNode.allPolygons());
  aNode.invert();
  return polygonsToMesh(aNode.allPolygons());
}

export function csgUnion(a: TriMesh, b: TriMesh): TriMesh {
  return csgOp("union", a, b);
}

export function csgSubtract(a: TriMesh, b: TriMesh): TriMesh {
  return csgOp("subtract", a, b);
}

export function csgIntersect(a: TriMesh, b: TriMesh): TriMesh {
  return csgOp("intersect", a, b);
}
