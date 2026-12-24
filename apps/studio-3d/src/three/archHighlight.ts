import * as THREE from 'three';

export class ArchHighlightLayer {
  readonly group = new THREE.Group();
  private outlines = new Map<string, THREE.LineSegments>();

  constructor() {
    this.group.name = 'arch-highlight-layer';
    this.group.renderOrder = 1000;
  }

  sync(root: THREE.Object3D, selected: readonly string[], hoverId: string | null): void {
    const wanted = new Map<string, number>();
    selected.forEach((id) => wanted.set(id, 0x10b981));
    if (hoverId && !wanted.has(hoverId)) wanted.set(hoverId, 0xf59e0b);
    for (const [id, line] of this.outlines) {
      if (!wanted.has(id)) { line.parent?.remove(line); line.geometry.dispose(); (line.material as THREE.Material).dispose(); this.outlines.delete(id); }
    }
    for (const [id, color] of wanted) {
      const target = findTagged(root, id);
      if (!target) continue;
      let line = this.outlines.get(id);
      if (!line) {
        line = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false }));
        line.userData.highlightId = id;
        line.renderOrder = 1001;
        this.group.add(line);
        this.outlines.set(id, line);
      }
      (line.material as THREE.LineBasicMaterial).color.setHex(color);
      const box = new THREE.Box3().setFromObject(target);
      const size = box.getSize(new THREE.Vector3());
      line.position.copy(box.getCenter(new THREE.Vector3()));
      line.scale.copy(size);
      line.updateMatrixWorld(true);
    }
  }

  clear(): void { this.sync(new THREE.Group(), [], null); }
  dispose(): void { this.clear(); this.group.removeFromParent(); }
}

function findTagged(root: THREE.Object3D, id: string): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((object) => { if (!found && object.userData.archId === id && (object as THREE.Mesh).isMesh) found = object; });
  return found;
}
