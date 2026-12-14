import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { generateThreePlanRecommendations } from '../src/architecture/floorPlanSolver';
import { detectFurnitureCollisions } from '../src/architecture/geometry';
import { buildHouseArchitectureGroup } from '../src/architecture/meshes';
import { exportSceneGlb, prepareSceneForGlbExport } from '../src/architecture/sectionAndExport';
import type { ArchRoofType } from '../src/architecture/contract';

describe('Fase 3 — Geometri 3D Presisi 1:1, Atap Sandar/Pelana/Limasan/Datar, Anti-Tabrakan Furnitur & Instancing', () => {
  it('membangun mesh 3D bebas NaN untuk ke-5 jenis atap (termasuk sandar) dan berhasil ekspor biner GLB', async () => {
    const roofTypes: ArchRoofType[] = ['pelana', 'limasan', 'datar', 'sandar', 'perisai'];
    const { cards } = generateThreePlanRecommendations({
      landWidthM: 8,
      landDepthM: 15,
      floors: 2,
      bedrooms: 3,
      bathrooms: 2,
      style: 'tropis',
      houseModel: 'keluarga',
    });

    for (const rt of roofTypes) {
      const scene = structuredClone(cards[1].scene); // konsep inner_courtyard 2 lantai
      scene.roof.type = rt;
      scene.facade.roofType = rt;
      scene.facade.secondarySkin = true;
      scene.facade.fence = true;

      const built = buildHouseArchitectureGroup(scene, {
        roofMode: 'solid',
        lightingPreset: 'siang',
      });

      let meshCount = 0;
      let creaseLineObjects = 0;
      let lodObjects = 0;
      built.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          meshCount++;
          const pos = (obj as THREE.Mesh).geometry.getAttribute('position');
          if (pos) {
            for (let i = 0; i < Math.min(30, pos.count); i++) {
              expect(Number.isFinite(pos.getX(i))).toBe(true);
              expect(Number.isFinite(pos.getY(i))).toBe(true);
              expect(Number.isFinite(pos.getZ(i))).toBe(true);
            }
          }
        }
        if (obj.userData?.isCreaseEdge) creaseLineObjects++;
        if (obj instanceof THREE.LOD) lodObjects++;
      });

      expect(meshCount).toBeGreaterThan(20);
      // Seluruh garis tepi arsitektur digabung menjadi tepat 1 LineSegments (1 draw call)
      expect(creaseLineObjects).toBe(1);
      expect(built.stats.mergedEdgeSegments).toBeGreaterThan(50);
      expect(built.stats.instancedCount).toBeGreaterThanOrEqual(3);
      expect(lodObjects).toBeGreaterThanOrEqual(1);

      if (rt === 'sandar') {
        built.group.updateMatrixWorld(true);
        let roofGroup: THREE.Object3D | null = null;
        built.group.traverse((o) => {
          if (!roofGroup && o.userData?.archId === 'roof' && (o as THREE.Group).isGroup) roofGroup = o;
        });
        expect(roofGroup).not.toBeNull();
        // Bidang atap miring pertama pada grup atap sandar harus lebih tinggi di depan (-Z) daripada di belakang (+Z)
        const mainSlab = (roofGroup as unknown as THREE.Group).children[0] as THREE.Mesh;
        const pFront = new THREE.Vector3(0, 0, -3000).applyMatrix4(mainSlab.matrixWorld);
        const pBack = new THREE.Vector3(0, 0, 3000).applyMatrix4(mainSlab.matrixWorld);
        expect(pFront.y).toBeGreaterThan(pBack.y + 400);
      }

      if (rt === 'sandar' || rt === 'limasan') {
        const glbRoot = prepareSceneForGlbExport(built.group, 0.001);
        const buf = await exportSceneGlb(glbRoot);
        const magic = Buffer.from(buf.slice(0, 4)).toString('utf8');
        expect(magic).toBe('glTF');
        expect(buf.byteLength).toBeGreaterThan(2048);
      }

      built.dispose();
    }
  }, 30000);

  it('menempatkan furnitur sesuai skala ruang tanpa menabrak dinding, ayunan pintu, atau furnitur lain', () => {
    const { cards } = generateThreePlanRecommendations({
      landWidthM: 8,
      landDepthM: 15,
      floors: 2,
      bedrooms: 3,
      bathrooms: 2,
    });

    expect(cards).toHaveLength(3);
    for (const card of cards) {
      expect(card.scene.furniture.length).toBeGreaterThanOrEqual(5);
      const report = detectFurnitureCollisions(card.scene);
      expect(report.wallCollisions).toEqual([]);
      expect(report.doorCollisions).toEqual([]);
      expect(report.itemOverlaps).toEqual([]);
    }
  });
});
