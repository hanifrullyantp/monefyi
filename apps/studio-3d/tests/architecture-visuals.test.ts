import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { generateArchitecturalHouse } from '../src/architecture/geometry';
import { buildHouseArchitectureGroup } from '../src/architecture/meshes';

describe('architecture visual calibration', () => {
  it('uses 0.6m tile UV repeats and shadow flags for house furniture', () => {
    const scene = generateArchitecturalHouse({ areaM2: 70, floors: 1, bedrooms: 2, bathrooms: 1, roofType: 'limasan' });
    const built = buildHouseArchitectureGroup(scene);
    const textures: THREE.Texture[] = [];
    const floorRepeats: number[] = [];
    const furnitureMeshes: THREE.Mesh[] = [];
    built.group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (material.map && mesh.userData.archKind === 'room') textures.push(material.map);
      if (typeof mesh.userData.floorUvRepeat === 'number') floorRepeats.push(mesh.userData.floorUvRepeat);
      if (object.userData.archKind === 'furniture') furnitureMeshes.push(mesh);
    });
    expect(floorRepeats.some((value) => Math.abs(value - 1 / 0.6) < 1e-6)).toBe(true);
    expect(furnitureMeshes.length).toBeGreaterThan(0);
    expect(furnitureMeshes.every((mesh) => mesh.castShadow && mesh.receiveShadow)).toBe(true);
    built.dispose();
  });

  it('keeps LED emissive and point light calibrated', () => {
    const scene = generateArchitecturalHouse({ areaM2: 70, floors: 1, bedrooms: 2, bathrooms: 1, roofType: 'limasan' });
    const built = buildHouseArchitectureGroup(scene);
    const lights: THREE.PointLight[] = [];
    const emissive: number[] = [];
    built.group.traverse((object) => {
      const light = object as THREE.PointLight;
      if (light.isLight && light.userData.isLed) lights.push(light);
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.userData.isLed) {
        const material = mesh.material as THREE.MeshStandardMaterial;
        emissive.push(material.emissiveIntensity);
      }
    });
    expect(emissive.every((value) => value >= 0.6 && value <= 0.9)).toBe(true);
    expect(lights.every((light) => light.intensity >= 1 && light.intensity <= 1.5)).toBe(true);
    built.dispose();
  });

  it('creates room wall faces only from room wallColor and preserves wall tags', () => {
    const scene = generateArchitecturalHouse({ areaM2: 70, floors: 1, bedrooms: 2, bathrooms: 1, roofType: 'limasan' });
    const original = scene.rooms[0].wallColor;
    const built = buildHouseArchitectureGroup(scene);
    const faces = [] as THREE.Object3D[];
    built.group.traverse((object) => { if (object.userData.wallColorFace) faces.push(object); });
    expect(faces.length).toBeGreaterThan(0);
    expect(faces.every((object) => typeof object.userData.archId === 'string' && object.userData.archKind === 'wall')).toBe(true);
    expect(scene.rooms.every((room) => room.wallColor)).toBe(true);
    const changed = { ...scene, rooms: scene.rooms.map((room, index) => index === 0 ? { ...room, wallColor: '#112233' } : room) };
    const rebuilt = buildHouseArchitectureGroup(changed);
    const colors = [] as string[];
    rebuilt.group.traverse((object) => { if (object.userData.wallColorFace) colors.push((object as THREE.Mesh).material instanceof THREE.MeshStandardMaterial ? `#${(object as THREE.Mesh).material.color.getHexString()}` : ''); });
    expect(colors).toContain('#112233');
    expect(original).toBeTruthy();
    built.dispose();
    rebuilt.dispose();
  });

  it('colors a shared wall differently on each room side and leaves exterior/openings uncovered', () => {
    const scene = generateArchitecturalHouse({ areaM2: 70, floors: 1, bedrooms: 2, bathrooms: 1, roofType: 'limasan' });
    const sharedWall = scene.archWalls.find((wall) => wall.interior)!;
    const openingWall = scene.archWalls.find((wall) => !wall.interior && scene.openings.some((opening) => opening.wallId === wall.id))!;
    const sharedIndex = scene.archWalls.indexOf(sharedWall);
    const wall = { ...sharedWall, start: { x: 10, z: 10 }, end: { x: 14, z: 10 }, interior: true };
    const exterior = { ...openingWall, id: 'test-exterior', start: { x: 20, z: 20 }, end: { x: 24, z: 20 } };
    const opening = { id: 'test-window', wallId: exterior.id, kind: 'jendela' as const, level: exterior.level, t: 0.5, widthM: 1, heightM: 1.2, sillM: 0.9 };
    const roomA = { ...scene.rooms[0], id: 'test-room-a', level: wall.level, wallColor: '#AA1122', polygon: [{ x: 10, z: 10 }, { x: 14, z: 10 }, { x: 14, z: 12 }, { x: 10, z: 12 }] };
    const roomB = { ...scene.rooms[1], id: 'test-room-b', level: wall.level, wallColor: '#2233BB', polygon: [{ x: 14, z: 10 }, { x: 10, z: 10 }, { x: 10, z: 8 }, { x: 14, z: 8 }] };
    const testScene = {
      ...scene,
      rooms: [roomA, roomB],
      archWalls: [wall, exterior],
      openings: [opening],
    };
    expect(sharedIndex).toBeGreaterThanOrEqual(0);
    const built = buildHouseArchitectureGroup(testScene);
    const sharedFaces: THREE.Mesh[] = [];
    const exteriorFaces: THREE.Mesh[] = [];
    built.group.traverse((object) => {
      if (!object.userData.wallColorFace) return;
      const mesh = object as THREE.Mesh;
      if (mesh.userData.archId === wall.id) sharedFaces.push(mesh);
      if (mesh.userData.archId === exterior.id) exteriorFaces.push(mesh);
    });
    const sharedColors = new Set(sharedFaces.map((mesh) => (mesh.material as THREE.MeshStandardMaterial).color.getHexString()));
    expect(sharedColors).toEqual(new Set(['aa1122', '2233bb']));
    expect(new Set(sharedFaces.map((mesh) => mesh.userData.wallColorSide)).size).toBe(2);
    expect(exteriorFaces.length).toBe(0);
    const openingCenter = opening.t * 4000;
    const openingFaces = exteriorFaces.filter((mesh) => {
      const half = (mesh.geometry as THREE.BoxGeometry).parameters.width / 2;
      return Math.abs(mesh.position.x - openingCenter) < half + opening.widthM * 500 && mesh.position.y > opening.sillM * 1000 && mesh.position.y < (opening.sillM + opening.heightM) * 1000;
    });
    expect(openingFaces.length).toBe(0);
    built.dispose();
  });
});
