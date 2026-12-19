import * as THREE from 'three';

export interface CreaseLineOptions {
  color?: number;
  opacity?: number;
  thresholdAngle?: number;
}

/**
 * SketchUp-style subtle architectural crease lines for boxy meshes (wall mass,
 * roof slabs, cabinet panels). Adds a non-pickable `LineSegments` child using
 * `EdgesGeometry` so silhouette corners read sharp without heavy wireframe.
 * Call `disposeCreaseLines(root)` before disposing the owning mesh.
 */
export function addArchitecturalCreaseLines(mesh: THREE.Mesh, opts: CreaseLineOptions = {}): THREE.LineSegments {
  const geo = new THREE.EdgesGeometry(mesh.geometry, opts.thresholdAngle ?? 28);
  const mat = new THREE.LineBasicMaterial({
    color: opts.color ?? 0x1e293b,
    transparent: true,
    opacity: opts.opacity ?? 0.14,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.name = `${mesh.name || 'mesh'}-crease`;
  lines.userData.crease = true;
  lines.raycast = () => {};
  mesh.add(lines);
  return lines;
}

/** Remove and dispose every crease `LineSegments` under `root`. */
export function disposeCreaseLines(root: THREE.Object3D): number {
  const targets: THREE.LineSegments[] = [];
  root.traverse((o) => {
    if ((o as THREE.LineSegments).isLineSegments && o.userData?.crease === true) targets.push(o as THREE.LineSegments);
  });
  for (const l of targets) {
    l.parent?.remove(l);
    l.geometry.dispose();
    (l.material as THREE.Material).dispose();
  }
  return targets.length;
}
