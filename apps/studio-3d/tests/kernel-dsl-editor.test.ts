import { describe, expect, it } from "vitest";
import { diffSceneV2 } from "../src/kernel/diff";
import { parseFroyekDsl } from "../src/kernel/dsl";
import { sceneFromSketchSolid, serializeFroyekDsl } from "../src/kernel/serialize";
import type { FroyekSceneV2 } from "../src/kernel/scene";
import type { Vec2 } from "../src/kernel/profile";

const BASE_DSL = `scene Uji
material beton color=#9aa3ab roughness=0.9 metalness=0 texture=concrete
box a at=0,0.5,0 size=2,1,1 material=beton
`;

function sceneOf(text: string): FroyekSceneV2 {
  const parsed = parseFroyekDsl(text);
  expect(parsed.errors).toEqual([]);
  expect(parsed.scene).not.toBeNull();
  return parsed.scene!;
}

describe("diffSceneV2", () => {
  it("adegan identik menghasilkan diff kosong", () => {
    const diff = diffSceneV2(sceneOf(BASE_DSL), sceneOf(BASE_DSL));
    expect(diff.lines).toEqual([]);
    expect(diff.empty).toBe(true);
  });

  it("mendeteksi node, nama, dan kamera yang ditambah", () => {
    const next = sceneOf(
      BASE_DSL.replace("scene Uji", "scene Uji Baru") +
        "box b1 at=3,0.5,0 size=1,1,1 material=beton\ncamera at=2,2,2 target=0,1,0 fov=60\n",
    );
    const diff = diffSceneV2(sceneOf(BASE_DSL), next);
    expect(diff.empty).toBe(false);
    expect(diff.nodes.added).toEqual(["b1"]);
    expect(diff.nameChanged).toBe(true);
    expect(diff.cameraChanged).toBe(true);
    expect(diff.lines).toContain("+ node b1");
    expect(diff.lines).toContain("~ kamera");
    expect(diff.lines.some((l) => l.startsWith("~ nama:"))).toBe(true);
  });

  it("mendeteksi node dihapus dan diubah", () => {
    const withB = sceneOf(`${BASE_DSL}box b1 at=3,0.5,0 size=1,1,1 material=beton\n`);
    const removed = diffSceneV2(withB, sceneOf(BASE_DSL));
    expect(removed.nodes.removed).toEqual(["b1"]);
    expect(removed.lines).toContain("- node b1");

    const resized = sceneOf(BASE_DSL.replace("size=2,1,1", "size=3,1,1"));
    const changed = diffSceneV2(sceneOf(BASE_DSL), resized);
    expect(changed.nodes.changed).toEqual(["a"]);
    expect(changed.lines).toContain("~ node a");
  });

  it("mendeteksi material dan cahaya yang berubah", () => {
    const darker = sceneOf(BASE_DSL.replace("roughness=0.9", "roughness=0.5"));
    const materialDiff = diffSceneV2(sceneOf(BASE_DSL), darker);
    expect(materialDiff.materials.changed).toEqual(["beton"]);
    expect(materialDiff.lines).toContain("~ material beton");

    const lit = sceneOf(`${BASE_DSL}light l1 type=point at=1,2,1 intensity=500 color=#ffcc00 shadow=1\n`);
    const lightDiff = diffSceneV2(sceneOf(BASE_DSL), lit);
    expect(lightDiff.lights.added).toEqual(["l1"]);
    expect(lightDiff.lines).toContain("+ cahaya l1");
  });

  it("mendeteksi boolean yang ditambah", () => {
    const next = sceneOf(`${BASE_DSL}box b1 at=3,0.5,0 size=1,1,1 material=beton\nbool union a b1\n`);
    const diff = diffSceneV2(sceneOf(`${BASE_DSL}box b1 at=3,0.5,0 size=1,1,1 material=beton\n`), next);
    expect(diff.booleans).toEqual({ added: 1, removed: 0 });
    expect(diff.lines).toContain("+ boolean union a b1");
  });

  it("diff null vs scene menghitung semua isi sebagai tambahan", () => {
    const diff = diffSceneV2(null, sceneOf(BASE_DSL));
    expect(diff.nodes.added).toEqual(["a"]);
    expect(diff.materials.added).toEqual(["beton"]);
    expect(diff.empty).toBe(false);
  });
});

describe("round-trip FroyekDSL untuk pratinjau perubahan", () => {
  it("sceneFromSketchSolid → serialize → parse menghasilkan diff kosong", () => {
    const profile: Vec2[] = [
      [0, 0],
      [3, 0],
      [3, 2],
      [0, 2],
    ];
    const scene = sceneFromSketchSolid({ profile, baseY: 0, height: 2.6 });
    const reparsed = sceneOf(serializeFroyekDsl(scene));
    const diff = diffSceneV2(scene, reparsed);
    expect(diff.lines).toEqual([]);
    expect(diff.empty).toBe(true);
  });

  it("adegan kaya (material, node, modifier, boolean, cahaya, section, kamera) stabil", () => {
    const rich = sceneOf(`scene Rumah Tropis
material kaca color=#88ccff roughness=0.1 metalness=0.2 emissive=#224466 intensity=0.6 opacity=0.4 texture=none
material kayu color=#aa7744 roughness=0.8 metalness=0 texture=wood
material beton color=#c0c0c0 roughness=0.7 metalness=0 texture=triplanar
box lantai at=0,0.1,0 size=6,0.2,4 material=kayu
array lantai count=3 offset=0,1,0
prism atap at=0,0.2,0 profile=(3,2);(3,0);(0,0);(0,2) h=1.5 material=kayu
mirror atap axis=x
sweep railing profile=(0.05,0.05);(-0.05,0.05);(-0.05,-0.05);(0.05,-0.05) path=(0,0,0);(3,0,0);(3,0,1) closed=1 material=kayu
cyl tiang at=3,1.5,2 r=0.15 h=3 seg=16 material=beton
lathe vas at=1,0,1 profile=(0,0);(0.3,0);(0.4,0.5);(0.2,0.9) seg=12 material=kaca
bool subtract lantai tiang
light utama type=point at=2,3,2 intensity=900 color=#ffffff shadow=1
light sorot type=spot at=0,4,0 intensity=600 color=#ffeecc distance=8 angle=35
light blok type=area at=0,3,4 intensity=400 color=#eef2ff
section potongan-a axis=x pos=1.5 flip=1
camera at=9,6,10 target=0,1.5,0 fov=50
`);
    const dsl = serializeFroyekDsl(rich);
    const reparsed = sceneOf(dsl);
    const diff = diffSceneV2(rich, reparsed);
    expect(diff.lines).toEqual([]);
    expect(diff.empty).toBe(true);
    expect(serializeFroyekDsl(reparsed)).toBe(dsl);
  });
});

describe("galat sintaks DSL", () => {
  it("melaporkan nomor baris perintah tidak dikenal", () => {
    const parsed = parseFroyekDsl("scene A\nkambing x\n");
    expect(parsed.errors.length).toBeGreaterThan(0);
    expect(parsed.errors[0]).toContain("baris 2");
    expect(parsed.errors[0]).toContain("perintah tidak dikenal");
  });

  it("melaporkan nilai angka tidak valid dengan nomor baris", () => {
    const parsed = parseFroyekDsl("scene A\nbox a size=satu,1,1\n");
    expect(parsed.errors.some((e) => e.startsWith("baris 2"))).toBe(true);
  });
});
