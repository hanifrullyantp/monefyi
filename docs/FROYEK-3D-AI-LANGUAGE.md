# Froyek 3D AI Language — FroyekSceneV2 & FroyekDSL (.f3d)

Dokumen ini menjelaskan bahasa kanonik untuk membuat dan mengedit adegan 3D Froyek Studio lewat AI, sesuai implementasi di `apps/studio-3d/src/kernel/`.

## 1. JSON Kanonik — `FroyekSceneV2`

Skema zod: `apps/studio-3d/src/kernel/scene.ts` (`FroyekSceneV2Schema`). Satuan meter, sumbu Y ke atas, sudut rotasi derajat.

```json
{
  "version": "2.0",
  "name": "Rumah Tropis",
  "units": "m",
  "materials": {
    "beton": { "baseColor": "#999999", "roughness": 0.9, "metalness": 0, "opacity": 1, "texture": "concrete" }
  },
  "nodes": [
    { "id": "dinding", "type": "box", "size": [4, 3, 0.15], "at": [0, 0, -2], "material": "beton", "modifiers": [] },
    { "id": "lubang", "type": "box", "size": [1.2, 1.2, 0.4], "at": [0, 1, -2] }
  ],
  "booleans": [{ "op": "subtract", "target": "dinding", "tool": "lubang" }],
  "lights": [{ "id": "lampu_1", "type": "point", "at": [0, 2.6, 0], "intensity": 800, "color": "#ffd9a0" }],
  "sections": [{ "id": "potong_a", "axis": "x", "position": 1.5 }],
  "camera": { "at": [8, 6, 10], "target": [0, 1.5, 0], "fov": 45 }
}
```

### Node (`nodes[]`)
| Field | Keterangan |
|---|---|
| `id` | unik, dipakai oleh `booleans`, `array`, `mirror` |
| `type` | `box`, `cylinder`, `prism`, `sweep`, `lathe` |
| `at`, `rotation`, `scale` | translasi (m), rotasi (derajat XYZ), skala |
| `material` | kunci di `materials` |
| `size` | `box`: `[w, h, d]`, berpusat di XZ, alas y=0 |
| `radius`, `height`, `segments` | `cylinder`: alas y=0, default 24 segmen |
| `profile` | `prism`: `[[x,z],...]`; `lathe`: `[[r,y],...]`; `sweep`: `[[u,v],...]` |
| `path`, `closed` | `sweep`: polyline `[[x,y,z],...]`, `closed=true` untuk loop |
| `modifiers[]` | `{ "kind": "array", "count": n, "offset": [dx,dy,dz] }` atau `{ "kind": "mirror", "axis": "x" \| "y" \| "z" }` |
| `hidden` | `true` = tidak dikompilasi |

### Boolean (`booleans[]`)
`{ "op": "union" | "subtract" | "intersect", "target": "<id>", "tool": "<id>" }` — CSG BSP (`csg.ts`) dijalankan setelah modifier & transform; mesh `tool` dikonsumsi (tidak dirender terpisah).

### Material (`materials`)
`baseColor` (hex), `roughness` 0–1, `metalness` 0–1, `emissive` (hex), `emissiveIntensity`, `opacity` 0–1, `texture`: `none | triplanar | wood | tile | concrete | metal`.

### Cahaya, section, kamera
- `lights[]`: `type` `point | spot | area`, `at`, `intensity`, `color`, `distance?`, `angle?` (1–89°, spot), `castShadow?`.
- `sections[]`: `axis` `x | y | z`, `position` (m), `flip?`.
- `camera`: `at`, `target`, `fov` (10–120).

## 2. FroyekDSL (`.f3d`)

Parser: `apps/studio-3d/src/kernel/dsl.ts` (`parseFroyekDsl`, `compileFroyekDsl`). Satu perintah per baris; komentar `#` atau `//`; argumen `key=value` atau posisional; nilai berisi spasi ditulis dalam tanda kutip.

```text
# Rumah tropis mini
scene "Rumah Tropis Mini"
material beton color=#999999 roughness=0.9 texture=concrete

box dinding size=2,1,1 material=beton
box kusen size=1,1,1 at=0,0,0
array dinding count=2 offset=3,0,0
subtract dinding kusen

cyl tiang r=0.15 h=2.5 at=4,0,0 seg=16
lathe vas profile="0.01,0 0.4,0" at=0,0,2
prism teras profile="0,0 3,0 3,0.1 0,0.1" h=2.4 at=6,0,0
sweep pipa profile="0,0 0.1,0 0.1,0.1 0,0.1" path="0,2.4,0 2,2.4,0 2,2.4,2"

light lampu type=point at=1,2.4,0 intensity=900 color=#ffd9a0
section potong_a axis=x pos=1.5
camera at=8,6,10 target=0,1,1 fov=50
```

| Perintah | Argumen |
|---|---|
| `scene <nama>` | nama adegan |
| `material <id>` | `color`, `roughness`, `metalness`, `emissive`, `intensity`, `opacity`, `texture` |
| `box <id>` | `size=w,h,d`, `at`, `rot`, `scale`, `material`, `hidden` |
| `cyl <id>` | `r`, `h`, `seg`, `at`, `rot`, `scale`, `material` |
| `prism <id>` | `profile="x,z x,z ..."`, `h`, `at`, ... |
| `sweep <id>` | `profile="u,v ..."`, `path="x,y,z ..."`, `closed=1` |
| `lathe <id>` | `profile="r,y ..."`, `seg` |
| `array <id>` | `count`, `offset=x,y,z` |
| `mirror <id>` | `axis=x\|y\|z` |
| `bool <op> <target> <tool>` atau `subtract <target> <tool>` | `op`: `union`, `subtract`, `intersect` |
| `light <id>` | `type`, `at`, `intensity`, `color`, `distance`, `angle`, `shadow=1` |
| `section <id>` | `axis`, `pos`, `flip=1` |
| `camera` | `at`, `target`, `fov` |

Kesalahan dilaporkan dengan nomor baris (`baris N (<perintah>): ...`) dan tidak menghentikan parsing baris lain.

## 3. Operasi Geometri (kernel)

- `mesh.ts`: `transformMesh` (matriks 4×4), `mergeMeshes`, `boundingBox`, `meshVolume` (bertanda), `meshArea`, `isClosedManifold`.
- `csg.ts`: `csgOp("union"|"subtract"|"intersect", a, b)` berbasis BSP. Input sebaiknya mesh tertutup; hasil boolean dapat memiliki T-junction (volume benar, manifold ketat belum tentu).
- `profile.ts`: `prismMesh` (ear clipping, kontur cekung didukung), `boxMesh`, `cylinderMesh`, `latheMesh`, `sweepMesh` (Follow-Me), `triangulatePolygon`.
- `sketch.ts`: `sketchOnFace` + `pushPull` + `sketchToMesh` (2D Sketch on Face / Push-Pull pada bidang horizontal), `parseVcb` / `formatLength` (Measurement Box: angka polos = meter, satuan `mm`/`cm`/`m`), `collectSnapTargets` + `inferSnap` (inference snapping: endpoint > midpoint > tepi fitur, axis lock X/Y/Z).
- `section.ts`: `clipMeshByPlane` (potong terbuka tanpa tutup, sisi `<= position` atau `>=` bila `flip`), `sliceMeshByPlane` (irisan segmen garis, segmen kolinier digabung; untuk gambar kerja 2D).
- `threeBridge.ts`: `sceneToThreeGroup(compiled, materials)` → `THREE.Group` (mesh `MeshStandardMaterial` per node, lampu point/spot, clipping plane section via `sectionToClippingPlane`), `meshToBufferGeometry`, `materialToStandard`, `lightToThree`, `disposeThreeGroup`.
- `workingDrawing.ts`: `buildWorkingDrawing(compiled, { view: "denah" | "tampak" | "potongan", cutHeight?, direction?, axis?, position? })` → garis 2D (`cut` tebal / `outline` tipis) + SVG berskala (`workingDrawingToSvg`). Denah = potongan horizontal (default 1,2 m); tampak depan/samping = proyeksi ortografis; potongan = irisan bidang x/y/z.
- `viewportTools.ts`: state machine murni alat viewport (`createViewportState`, `reduceViewport`) untuk alur `sketch_click` (dengan snapping) → `close_profile` → `vcb_input` → `pushpull_commit`, `section_move`, `undo`; hasilnya `mesh` siap dirender.

## 4. Remote MCP Tools

Didaftarkan di `apps/studio-3d/src/mcp/mcpServer.ts`:
- `parse_froyek_dsl` — `{ dsl: string, compile?: boolean }` → `{ ok, errors, scene, stats?, nodes? }`.
- `compile_froyek_scene_v2` — `{ scene: object }` → `{ ok, errors, stats: { nodeCount, triangleCount, volumeM3, bbox }, nodes }`.
- `generate_working_drawing` — `{ view: "denah"|"tampak"|"potongan", dsl? | scene?, cutHeight?, direction?, axis?, position? }` → `{ ok, errors, title, widthM, heightM, lineCount, svg }`.

- `inspect_scene_diagnostics` — `{ dsl?: string, scene?: object }` → `{ ok, errors, counts: { error, warning, info }, diagnostics: [{ code, severity, message, ids, suggestion? }], stats, nodes: [{ id, type, material, volumeM3, bbox }] }`. Kode: `EMPTY_SCENE`, `DUPLICATE_NODE_ID`, `NODE_HIDDEN`, `NODE_DEFAULT_MATERIAL`, `MATERIAL_UNKNOWN`, `UNUSED_MATERIAL`, `BOOLEAN_SELF_REFERENCE`, `BOOLEAN_UNRESOLVED`, `BOOLEAN_MUTUAL`, `BOOLEAN_COMPILE`, `NODE_INVALID`, `NODE_EMPTY_GEOMETRY`, `BELOW_GROUND`, `NODE_OVERLAP`, `LIGHT_BELOW_GROUND`, `LIGHT_OUTSIDE_SCENE`, `LIGHT_SPOT_DEFAULT_ANGLE`, `SECTION_OUTSIDE_SCENE`, `CAMERA_BELOW_GROUND`.

## 5. Batasan saat ini

- Kernel berupa modul murni (tanpa React); sudah dipasang ke viewport utama (`store.kernelScene`, `Viewport`/`SceneController`) dan Modal Pemodelan Bebas (`KernelModelerModal.tsx`) dengan render PBR triplanar, GTAO, lampu, section cut, dan gambar kerja 2D.
- Gambar kerja 2D tersedia lewat kernel/MCP (`generate_working_drawing`) dan tombol "Gambar Kerja" di Modeler 3D (ekspor SVG).
- Editor FroyekDSL `.f3d` live di Modeler 3D menampilkan cek sintaks per baris, pratinjau perubahan (`diffSceneV2`), dan diagnosa spasial (`diagnoseSceneV2`); belum ada undo/redo khusus di dalam textarea editor.
- Diagnosa spasial bersifat heuristik bounding-box (bukan uji tabrakan mesh eksak), sehingga node berotasi dapat memicu `NODE_OVERLAP` palsu.
- `prismMesh` belum mendukung lubang langsung di profil — gunakan boolean `subtract`.
- `clipMeshByPlane` tidak menutup bidang potong (luas bertambah bila tutup dibutuhkan).
