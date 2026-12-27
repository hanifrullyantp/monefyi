# OPUS-BLUEPRINT: `apps/studio-3d`

Tujuan akhir file: `apps/studio-3d/docs/OPUS-BLUEPRINT.md`. Pelaksana: `gpt-6.2-sol`.
Status: rancangan dari inspeksi kode. Belum ada kode yang diubah, dan belum ada tes yang dijalankan.
Semua path relatif ke `apps/studio-3d/`. Tanda **[BARU]** berarti nama belum ada di kode.

## 0. Konvensi

| Hal | Nilai |
|---|---|
| Satuan | mm (root scene berskala 0.001); sudut Three.js radian, `Item.rotationY` derajat |
| Origin item | tengah-bawah; depan = `+z` lokal; muka karkas `z = d/2` |
| Konstanta | `T=18`, `BACK_T=5`, `GAP=2` |
| Item → world | `x = X + px·cosρ + pz·sinρ`; `z = Z − px·sinρ + pz·cosρ` |
| Rotasi pivot `rotation.y=φ` | `x' = x·cosφ + z·sinφ`; `z' = −x·sinφ + z·cosφ` |
| Rotasi pivot `rotation.x=φ` | `y' = y·cosφ − z·sinφ`; `z' = y·sinφ + z·cosφ` |
| Dinding | `dir`; `normal=(−dir.z, dir.x)` ke dalam ruang; `ρ=atan2(−dir.z, dir.x)` |

Konstanta baru, taruh di `src/engine/door-kinematics.ts` **[BARU]**:

```ts
export const STATIC_CLEARANCE = 15;   // ujung daun/handle ke dinding, kulkas, halangan
export const LEAF_CLEARANCE   = 3;    // antar daun/laci bergerak
export const ROOT_CLEARANCE   = 1;    // separuh daun dekat engsel
export const CORNER_CLEARANCE = 50;   // filler sudut dalam tanpa kabinet sudut
export const PULL_RATIO       = 0.72;
export const PHASE_SPLIT      = 0.45;
export const MIN_DOOR_FOR_PULL = 85;  // derajat
```

Urutan kerja: W1.1 → W1.3 → W1.2 → W1.5 → W1.4 → W2 → W3 → W4.

---

# WAVE 1: Kinematika, handle, material

## W1.1 Engsel

### Masalah
`makeDoor` memusatkan tebal daun di pivot (`z ∈ [−9,+9]`). Pada 90° daun melebar 9 mm ke luar engsel. Karena reveal hanya 2 mm, daun melewati batas kabinet 7 mm.

### Solusi: sumbu engsel di MUKA DEPAN tepi daun
Mesh daun di ruang pivot: `x ∈ dir·[0,w]`, `z ∈ [−t,0]`. Untuk `dir=+1`, `φ=−θ`:

```
x' = x·cosθ − z·sinθ
z' = x·sinθ + z·cosθ
```

Untuk `0 ≤ θ ≤ 90°`:
- `x' ≥ 0`: tidak pernah melewati sisi engsel, sehingga tidak memakan panel atau pintu sebelah.
- `z' ≥ −t`: tidak pernah masuk karkas.
- Tepat 90°: `x' ∈ [0,t]`, `z' ∈ [0,w]`.
- Tepi bebas melebar maksimum `e(w)=√(w²+t²)−w ≈ t²/(2w)`: 0,41 mm pada w=396.
- Untuk `θ > 90°`, daun melintas di depan kabinet sebelah dengan `z' ≥ 0`. Pintu sebelah yang tertutup aman; handle dan pintu terbuka diperiksa solver.

Kabinet ganda: `2·e(w) < GAP` mensyaratkan daun ≥ 163 mm. Pakai pintu ganda hanya bila lebar kabinet ≥ 340 mm.

### Rumus lebar dan posisi

| Kasus | `doorWidth` | Pivot X | Pivot Z |
|---|---|---|---|
| Tunggal kiri | `w − 2·GAP` | `−w/2 + GAP` | `d/2 + T` |
| Tunggal kanan | `w − 2·GAP` | `+w/2 − GAP` | `d/2 + T` |
| Ganda | `(w − 3·GAP)/2` | `∓(w/2 − GAP)` | `d/2 + T` |
| Rak gas `swing_door` | `o.w − 2` | `∓(o.w/2 − 1)` | `T` (lokal rak) |
| Pintu kulkas (tebal 40) | sesuai pintu | tepi pintu | `zFront` (muka depan pintu) |

### Perubahan `common.ts/makeDoor`

```ts
const zc = -thick / 2;
// semua box daun dan kaca: argumen z terakhir 0 -> zc
// handle: hg.position.set(hx, hy, 0)     // sebelumnya thick/2
// open tetap: -dir * openAngle
```

**Wajib serentak:** setiap pemanggil `makeDoor` menambah `thick/2` ke `pivot.position.z`. Cari dengan `rg "makeDoor\(" src`. Bila terlewat, pintu mundur 9 mm. Posisi tertutup di world harus identik dengan sebelumnya.

### Pintu angkat `makeLiftDoor`
Pivot di tepi atas, muka depan: `(0, yTop−GAP, d/2+T)`. Mesh `y ∈ [−h,0]`, `z ∈ [−T,0]`, `rotation.x = −θ`:

```
y' = y·cosθ + z·sinθ ≤ 0      // tidak menembus panel/unit di atas
z' = −y·sinθ + z·cosθ ≥ −T    // tidak masuk karkas
```

- `θ = 85°`. Sudut di atas 90° tidak dipakai.
- Pintu jatuh (engsel BAWAH): mesh `y ∈ [0,h]`, `rotation.x = +θ`.
- `+85°` pada `cabinets.ts:249` hanya benar bila pivotnya di tepi bawah. Bila pivot di atas, ganti menjadi `−85°`.

### Handle dan tonjolannya
`handleProtrusion(type)` **[BARU]**, diukur dari muka pintu:

| Tipe | Tonjolan `hp` | Rentang X di daun |
|---|---|---|
| `gola` | **0** | seluruh lebar |
| `j` | 16 | `L=min(w−8,220)`, rata tepi bebas: pusat `dir·(w−4−L/2)` |
| `bar` | 27 | `dir·(w−45) ± 5` |
| `knob` | 38 | `dir·(w−45) ± 14` |
| `push` | 0 | tidak ada |

**Gola wajib rata.** Sekarang gola menonjol 11 mm sepanjang daun, sehingga pada 90° ujung dekat engsel menabrak gola sebelah. Bentuk baru:
- panel daun dipendekkan 34 mm pada tepi gola;
- kanal gola: tinggi 34, `z ∈ [−T, −6]`, lebar `w−4`;
- `profileEdge='top'`: panel `y ∈ [0,h−34]`; `'bottom'`: panel `y ∈ [34,h]`;
- berlaku juga untuk muka laci dan pintu angkat.

### `resolveHingeSide` **[BARU]**
Tambah field `hingeSideSource?: 'auto' | 'manual'` di config kabinet (`types.ts`).
- Generator menulis `'auto'`. Mengubah engsel di panel menulis `'manual'`.
- Proyek lama tanpa field dianggap `'manual'` agar desain tersimpan tidak berubah.

```ts
function resolveHingeSide(item, ctx): 'left' | 'right' {
  if (item.config.hingeSideSource !== 'auto') return item.config.hingeSide ?? 'left';
  const L = maxSafeAngle(item, 'left', ctx.staticObstacles);
  const R = maxSafeAngle(item, 'right', ctx.staticObstacles);
  if (Math.abs(L - R) > 1) return L > R ? 'left' : 'right';
  const gL = sideGap(item, 'left'), gR = sideGap(item, 'right');
  if (Math.abs(gL - gR) > 1) return gL > gR ? 'left' : 'right';
  return item.config.hingeSide ?? 'left';
}
```

`sideGap`: jarak sepanjang `dir` dari sisi item ke dinding tegak lurus, sudut, unit `tall`, atau kulkas terdekat. Dinding di kiri menghasilkan engsel kanan. Hitung di `rebuild()` sebelum generator dipanggil, lalu teruskan lewat `ctx`; jangan menulis ke store.

## W1.2 Buka pintu dan solver

### State dan aksi

| Aksi store | Perilaku |
|---|---|
| `toggleOpenMode()` | Hanya item terpilih. Tanpa seleksi: tidak mengubah state, tampilkan "Pilih kabinet dahulu" |
| `toggleItemDoor(id)` | Satu item; dipakai klik ganda dan pop-up |
| `toggleOpenAll()` **[BARU]** | Semua item. Bila semuanya sudah terbuka, tutup semua |
| `setOpenMode(bool)` | Pertahankan untuk kompatibilitas; delegasikan ke jalur "semua" |

- State tetap `openIds` dan `openCabinetIds`. Tambah `openIntent: 'single' | 'all'` **[BARU]**, tidak dipersist.
- `toggleHudDoors` (`Viewport.tsx`) berhenti menulis state langsung; panggil aksi store.
- UI: dua tombol, `Buka Pintu` (nonaktif tanpa seleksi) dan `Buka Semua Pintu`.
- `openCabinetIds` tetap memakai `animateCabinetDoors` dan tidak masuk solver ini.

### Deskriptor geometri
Generator mengisi data solver supaya rumus tidak diduplikasi. Perluas `Animatable`:

```ts
export interface LeafBox { center: [number,number,number]; half: [number,number,number];
                           role: 'root' | 'tip' | 'handle' | 'body' }
export interface Animatable {
  /* field lama tetap */
  leafId?: string;              // 'A','B','door','drawer0','rack'
  phase?: [number, number];     // default [0,1]
  boxes?: LeafBox[];            // ruang lokal obj, posisi tertutup
  minBefore?: { leafId: string; deg: number };
}
```

Pintu ayun: `root` = separuh dekat engsel, `tip` = separuh bebas, `handle` = sesuai tabel. Laci/rak: satu `body` yang mencakup muka + kotak, ditambah `handle`.

### Pose tanpa mengubah scene

```ts
type Targets = Map<string /* itemId:leafId */, number>;   // nilai open efektif
const smooth = (u: number) => u * u * (3 - 2 * u);
const phaseT = (p: number, [a, b]: [number, number]) => smooth(clamp((p - a) / (b - a), 0, 1));
const valueAt = (a: Animatable, open: number, p: number) =>
  a.closed + (open - a.closed) * phaseT(p, a.phase ?? [0, 1]);

function leafMatrix(item, leaf, targets, p): THREE.Matrix4 {
  // M = M_item · Π(dari anak grup item sampai leaf.obj) compose(pos, rot, scale)
  // Untuk obj yang punya Animatable di item ini, ganti komponen prop.axis dengan valueAt(...).
  // M_item dari Item.position dan rotationY. JANGAN pakai matrixWorld karena sync() men-tween 0,4 dtk.
}
```

Bifold bersarang dan cermin `c.scale.x=−1` otomatis benar karena berada di rantai matriks.

### OBB dan uji tabrakan

```ts
function toOBB(M, box, inflate): OBB {
  c = M · box.center;  A[i] = normalize(kolom_i(M));      // scale −1 hanya membalik arah: aman
  h[i] = box.half[i] · |kolom_i(M)| + inflate;
}
function overlap(a, b, eps = 0.05): boolean {             // SAT 15 sumbu
  for (L of [a.A0..2, b.A0..2, cross(a.Ai, b.Aj)]) {
    if (|L|² < 1e-8) continue;  L = normalize(L);
    ra = Σ a.h[i]·|a.A[i]·L|;   rb = Σ b.h[i]·|b.A[i]·L|;
    if (|(b.c − a.c)·L| >= ra + rb − eps) return false;
  }
  return true;
}
```

Clearance diberikan dengan membesarkan OBB **yang bergerak**:

| Pasangan | `inflate` |
|---|---|
| `tip`, `handle`, `body` vs statis | `min(15, max(0, gap0 − 1))` |
| `root` vs statis | `min(1, max(0, gap0 − 0.5))` |
| daun vs daun item lain | `min(3, max(0, gap0 − 1))` |

`gap0` = jarak pada posisi tertutup. Tanpa aturan ini, pintu yang wajar bersebelahan 2 mm langsung dianggap menabrak.

Halangan statis: dinding (tebal 100 mm ke arah `−normal`), karkas item lain, badan kulkas, unit tall, kolom. Karkas milik item sendiri dilewati karena dijamin oleh W1.1. Dinding tempat item menempel juga dilewati.

### Rumus analitik (pembanding dalam tes)
Dinding tegak lurus tepat di sisi engsel. Titik daun berjarak `a` dari engsel dan menonjol `hp`:

```
a·cosθ − hp·sinθ + GAP ≥ 15
θmax = acos((15 − GAP)/√(a²+hp²)) − atan2(hp, a)
```

Kabinet 400 mm: gola `a=396, hp=0` → **88,1°**; bar `a=351, hp=27` → sekitar **83,5°** (abaikan jari-jari bar; toleransi tes 1,5°).

Dua pintu bersebelahan, engsel saling membelakangi, sudut sama: `2a·cosθ + 2·GAP − 2·hp·sinθ ≥ 3`. Untuk bar batasnya sekitar 85–86°.

### `maxSafeAngle` dan `computeSafeOpenTargets`

```ts
function maxSafeAngle(item, leaf, obstacles): number {
  let ok = 0;
  for (let deg = 1; deg <= leaf.maxDeg; deg += 1) {       // berhenti di tabrakan PERTAMA
    if (hit(deg)) return Math.max(0, bisect(ok, deg, 0.1));
    ok = deg;
  }
  return leaf.maxDeg;
}

export interface OpenPlan { targets: Targets; closeFirst: string[]; blocked: string[] }

export function computeSafeOpenTargets(input: {
  items: Item[]; entries: Map<string, Animatable[]>; walls: Wall[];
  openIds: string[]; requestIds: string[]; mode: 'single' | 'all';
}): OpenPlan {
  // 1. Batas statis
  for (leaf of request) target = signedOpen(leaf, min(leaf.maxOpen, maxStatic(leaf)));
  // 2. Batas fase: rak di belakang pintu
  applyPullDependency(targets);
  // 3. Klik individual
  if (mode === 'single') for (other of openIds − requestIds)
    if (pathHits(request, other @ p=1)) {
      const opposed = angleDiff(rot(request), rot(other)) >= 45;
      const limited = limitAgainst(request, other);
      if (opposed || limited < 60) closeFirst.push(other.id);
      else target = limited;
    }
  // 4. Semua / antar daun, menurut prioritas
  accepted = mode === 'single' ? openIds − closeFirst (p=1) : [];
  for (item of sortPriority(request)) {
    while (pathHitsAccepted(item, accepted)) {
      reduce(item);                    // sudut −5°, laci −25 mm; lalu bisect 0,5° / 5 mm
      if (target <= min) { target = closed; blocked.push(item.id); break; }
    }
    accepted.push(item);
  }
  // 5. Ulangi langkah 2 karena sudut pintu mungkin mengecil
}
```

`pathHits`: uji `p = 0, 1/40, …, 1`. Pada mode `all`, kedua item diuji pada `p` yang **sama**. Pada `single`, item lain tetap di `p=1`. Saring dulu dengan bola pembatas.

Prioritas `all`: (1) sudut `bifold`/`two`/`diagonal`; (2) pintu ayun terlebar; (3) rak gas; (4) laci dan pull-out; (5) lift. Seri: urut `id` supaya hasil deterministik.

Contoh sudut L: bifold membuka penuh; pintu di seberangnya dipangkas ke sudut aman atau masuk `blocked`.

**Penutupan** juga diperiksa: jika jalur `1→0` menabrak item yang tetap terbuka, item itu masuk `closeFirst`.

### Integrasi `SceneController` dan `AnimationController`

```ts
setOpenItems(ids, open, mode: 'single' | 'all' = 'single') {
  const plan = open ? computeSafeOpenTargets(...) : planClose(...);
  if (plan.closeFirst.length) await this.anim.setOpenFor(plan.closeFirst, false);
  this.anim.setTargets(plan.targets);
  await this.anim.setOpenFor(ids, open);
  return plan;
}
```

- `Viewport.tsx:564` (diff `openIds`) dan `:146` (mount awal) sama-sama lewat fungsi ini. Mount awal memakai mode `all`, instan.
- Setelah selesai, `Viewport` menghapus `closeFirst` dari `openIds`. Beri penjaga agar perubahan ini tidak memicu animasi kedua.
- Pakai nomor urut `openSeq`; bila ada perintah baru, hasil `await` lama diabaikan.
- `register()` setelah `rebuild`: hitung ulang target item yang terbuka sebelum menerapkan pose instan.
- Geser, resize, atau hapus item saat ada pintu terbuka: hitung ulang setelah perubahan selesai (debounce 100 ms).

## W1.3 Urutan pintu dan rak

Ganti tween per properti dengan satu progres `p` per item:

```ts
private progress = new Map<string, { p: number }>();
setOpenFor(ids, open): Promise<void> {
  // per id: killTweensOf(progress[id])
  // gsap.to(progress[id], { p: open ? 1 : 0, duration, ease: 'none',
  //   onUpdate: () => entries.forEach(a => a.obj[a.prop][a.axis] = valueAt(a, target(a), p)) })
}
```

- Durasi: satu fase 0,6 dtk; dua fase 1,1 dtk; tutup `×0.8`; dikali `|pAkhir − pAwal|`.
- Mode `all` memakai stagger 0. Jeda antar item membuat uji pada `p` yang sama tidak berlaku.
- `spin` (kipas dll.) tetap memakai jalur lama.
- Tutup adalah fungsi yang sama dengan `p: 1→0`, jadi urutannya otomatis terbalik, termasuk saat animasi diinterupsi.

| Bagian | `phase` | Saat buka | Saat tutup |
|---|---|---|---|
| Pintu | `[0, 0.45]` | lebih dahulu | terakhir |
| Rak / inner drawer | `[0.45, 1]` | setelah pintu selesai | masuk penuh dahulu |

Ketergantungan rak pada sudut pintu. `e` = jarak engsel ke tepi rak di sisi engsel (rak gas: `29`):

```
bila θ < 85°  → travel = 0
bila θ ≥ 90°  → travel dibatasi aturan umum saja
selain itu    → travel ≤ (e − 3 − T·sinθ)·tanθ − T·cosθ
```

Pada 85° hanya tersedia sekitar 90 mm. Karena itu target normal pintu rak gas tetap 110°, dan 85° hanyalah batas minimum.

`genGasRack` mode `swing_door`:
- engsel dari `o.hinge` (hasil `resolveHingeSide`), bukan selalu `'left'`;
- rail bergerak, grid, dan tabung masuk ke satu grup `rack`; rail tetap di luar;
- `phase` pintu `[0,.45]`, rak `[.45,1]`, `minBefore={leafId:'door',deg:85}`.

Travel maksimum semua laci/rak/pull-out: `travelMax = min(batas khusus, 0.72·d)`.

| Unit | Sekarang | Baru |
|---|---|---|
| Laci | `0.9d` | `0.72d` |
| Piring | `0.72d` | tetap |
| Bumbu / sampah | `0.75d` / maks 420 | `0.72d` / `min(420, 0.72d)` |
| Gas | `min(380, 0.7d)` | tetap |
| Sendok | `0.55d` | tetap |
| Magicom | 350 | `min(350, 0.72d)` |
| Freezer | `0.6fD` | tetap |

Laci berhadapan di sudut L: solver mencari travel terbesar dengan langkah 5 mm sampai tabrakan pertama.

## W1.2b Kabinet sudut (`corner.ts`)

Ruang lokal `c`; sudut dinding di `(0,0)`. Definisikan `F = D + T` (bidang muka pintu). Ruang bebas: `x > F, z > F`.
Kode lama menaruh daun B di `x ∈ [D−16, D+2]`, yaitu di dalam karkas, dan ujungnya melewati `legB`. Ganti seluruh posisi berikut.

```
w1 = legA − F − 2·GAP          w2 = legB − F − 2·GAP
Daun A tertutup: x ∈ [F+GAP, legA−GAP], z ∈ [D, F]
Daun B tertutup: z ∈ [F+GAP, legB−GAP], x ∈ [D, F]
```

### `bifold`: dua daun terlipat muka ke muka

| Objek | Induk | Posisi pivot | Mesh lokal | `rotation.y` |
|---|---|---|---|---|
| A | `c` | `(legA−GAP, y0+GAP, F)` | `x ∈ [−w1,0]`, `z ∈ [−T,0]` | `+α`, maks 85° |
| B | A | `(−(w1+GAP), 0, 0)` | `x ∈ [−T,0]`, `z ∈ [GAP, GAP+w2]` | `+β`, maks 88° |
| Lidah sudut | A | (mesh) | `x ∈ [−(w1+T), −(w1+GAP)]`, `z ∈ [−T,0]` | ikut A |

Fase: **B `[0,0.5]`, lalu A `[0.5,1]`**. Bila A bergerak dahulu, ujung B terdorong `w1·sinα` ke arah `+z` dan menabrak kabinet di kaki B.

- B berputar di titik `(F,F)`: `x' = x·cosβ + z·sinβ`, `z' = −x·sinβ + z·cosβ ≥ 0`, sehingga tidak menembus A.
- Setelah terlipat, tumpukan A+B selalu berada di `x ≥ F`, sehingga bebas dari muka kaki B.
- Syarat: `w2 ≤ w1 + GAP`. Bila tidak, tukar peran kedua kaki (A pada kaki yang lebih panjang).
- Handle: B di `z = GAP + w2 − 45`; A di `x = −(w1 + GAP − sA)` dengan `sA = w1 − 45` (dekat engsel utama). Posisi lama dekat lipatan menghalangi lipatan.
- `βmax = min(88°, acos((hpA + hpB + 5)/min(sA, w2−45)))`.
- Pada 85°, tumpukan menonjol ke depan kabinet sebelah. Solver memangkas `α` bila ada handle sebelah atau laci terbuka.

### `two`: dua pintu mandiri

| Daun | Pivot | Mesh | Target | Fase |
|---|---|---|---|---|
| A | `(legA−GAP, y0+GAP, F)` | `x ∈ [−w1,0]`, `z ∈ [−T,0]` | `+100°` | `[0,0.5]` |
| B | `(F, y0+GAP, legB−GAP)` | `z ∈ [−w2,0]`, `x ∈ [−T,0]` | `−100°` | `[0.5,1]` |

- Kedua busur berpotongan, jadi harus berurutan. Bila A hanya 90°, ujung B masuk sekitar 16 mm ke A; pada 100° A sudah menjauh. Jika A terpangkas, solver ikut memangkas B.
- Tiang tetap: `x,z ∈ [D,F]`.
- Handle harus cukup jauh dari sudut agar daun lawan lewat: `c0 = hp + 3 − GAP`; `sudut→handle ≥ √(2·w·c0 − c0²) + 14`, dibatasi `w − 45`.

### `diagonal`: muka miring sungguhan
Sekarang kode jatuh ke "satu pintu + panel tetap". Rancangan baru:

```
P0 = (legA, D);  P1 = (D, legB);  Ld = hypot(legA−D, legB−D)
u  = (legA−D, −(legB−D))/Ld            // +x lokal muka
n  = (legB−D, legA−D)/Ld               // normal keluar
ψ  = atan2(n.x, n.z)                    // rotation.y; 45° bila kaki sama
mA = (T·n.x + GAP)/u.x                  // ≈ 20,8 bila kaki sama
mB = (T·n.z + GAP)/|u.z|
doorW = Ld − mA − mB
```

- Pelat karkas menjadi segi lima: `(0,0),(legA,0),(legA,D),(D,legB),(0,legB)`. Top Table mengikuti, ditambah overhang searah `n`.
- Engsel di ujung `P0`: pivot `P0 − u·mA + n·T`, `rotation.y = ψ` pada grup induk; daun kanan (`dir=−1`), target `90°`. Batas geometris ke muka sebelah 135°.
- `one`: tetap daun A dengan panel B tetap di `x ∈ [D,F]`, `z ∈ [F+GAP, legB−GAP]`.

## W1.4 Handle, kulkas, profil, material

### Handle
- Default `handleType='gola'` di: `DEFAULT_MATERIALS`, `STYLE_PRESETS`, `Wizard.tsx`, `Landing.tsx`, `GlobalCabinet.tsx`, `estimator-launch.ts`, `ai/gateway.ts`, `ai/room-brief.ts`, `projectdoc/adapter.ts`. Untuk adapter, ubah hanya fallback; nilai tersimpan jangan ditimpa.
- Helper **[BARU]** di `common.ts`:

```ts
export const isUpperUnit = (it: Item) => it.position.y > 0 && it.type !== 'corner_base'
  || ['wall', 'corner_wall', 'hood'].includes(it.type);
export const handleEdge = (it: Item): 'top' | 'bottom' => isUpperUnit(it) ? 'bottom' : 'top';
```

| Tipe, kabinet atas | Y dari bawah daun |
|---|---|
| `gola` | 17 (kanal `[0,34]`) |
| `j` | 13 |
| `bar` vertikal | `L/2 + 20` |
| `knob` | 45 |
| pintu angkat (`h`) | gola 17; j 13; bar/knob 45, yaitu `y = −h + nilai` |

- Terapkan ke `genWall`, kaca, `corner_wall`, hood, atas kulkas, dan pintu angkat. Handle sudut memakai lebar daun nyata (`w1`/`w2`), bukan 300.
- Gola sejajar: semua unit atas dalam satu run memakai tepi bawah daun yang sama, `y0 + GAP`. Unit yang elevasinya berbeda (hood, atas kulkas) mengikuti tepi bawahnya sendiri.
- Global Handle: satu patch untuk **semua** item (atas dan bawah) dalam satu langkah undo.

### Kulkas (`appliances.ts`)

```
panel samping: tebal T, x = ±(w/2 − T/2), y mulai 0
fW = min(fridgeW, w − 2T − 10)            // sela 5 mm per sisi
fH = min(fridgeH, effH − T − 5)
kabinet atas mulai y = fH + 5             // sebelumnya fH + 40
```

Badan berongga, dinding `tw=30`, `z ∈ [zB, zF]`:

| Dinding | Ukuran | Pusat |
|---|---|---|
| Kiri/kanan | `tw × fH × fD` | `x = ±(fW/2 − tw/2)`, `y = fH/2` |
| Atas/bawah | `(fW−2tw) × tw × fD` | `y = fH − tw/2` / `tw/2` |
| Belakang | `(fW−2tw) × (fH−2tw) × tw` | `z = zB + tw/2` |
| Rak ×4 | `(fW−2tw−6) × 6 × (fD−tw−60)` | jarak `(fH−2tw)/5` |

Bagian freezer diberi sekat `tw`. Pintu memakai pivot muka depan, tebal 40. Tipe `single` memakai `resolveHingeSide`. Kaki/kisi bawah mulai di `y=0` agar tidak tampak melayang.

### Profil kabinet

| Label | Patch |
|---|---|
| 1 Pintu Kiri | `doorCount:1, hingeSide:'left', hingeSideSource:'manual'` |
| 1 Pintu Kanan | `doorCount:1, hingeSide:'right', hingeSideSource:'manual'` |
| 2 Pintu | `doorCount:2` (nonaktif bila `w < 340`) |
| Laci | `drawerCount ≥ 1`, tanpa pintu |
| Tanpa Pintu | `doorCount:0`; interior dan ambalan memakai material kayu |

Cocokkan nama field dengan `types.ts` yang ada; jangan membuat field ganda. Opsi Gas: `gasAccessStyle:'swing_door'` ("Pintu + rak tarik") dan `'pull_out'`. Default generator baru: `'swing_door'`; proyek lama tetap.

### Magicom, Top Table, ubin, hijau
- Magicom: badan `min(w−2T−40, 280)` lebar, tinggi `0.85×` lebar, kedalaman `1.05×` lebar. `placement:'pullout'`: rak tebal 12 mm. `placement:'countertop'`: alas tepat di `baseHeight + ct.thickness`, tanpa tatakan.
- Default Top Table dan Backsplash: marmer. `corner.ts` wajib meneruskan `finishType` dan `backsplashType`.
- Cutout sink di `genCountertopRun`, untuk item sink dengan posisi awal `s` pada dinding:

```
bw = min(w−160, 760);  bd = d − 240
xh = s + w/2 − (run.start + run.end)/2
zh = −(run.depth + ct.overhang)/2 + d/2 − 20
```

  Bangun `THREE.Shape` persegi `L × depth` dengan `holes` `bw × bd`, lalu ekstrusi setebal slab. UV memakai mm dunia (`u=x/2400, v=z/2400`) agar motif tidak meregang. Rim sink menutup tepi 30 mm.
- Ubin 60×60: tekstur 4 petak, maka `repeat = ukuranLantai_mm/2400` pada kedua sumbu.
- Hijau Froyek: hanya `BRAND` / `--brand-primary` (`#1B9D6B`). Ganti hijau lain yang dipakai sebagai warna merek.

## W1.5 Tes `tests/door-collision-kinematics.test.ts`

Fixture `makeLKitchen()`: dinding kiri dan kanan-L; `corner_base` 900×900; satu kabinet pintu di tiap kaki; rak gas `swing_door`; unit laci; dinding samping di ujung.

```ts
const OPEN = [0, .25, .5, .75, 1], CLOSE = [1, .5, 0];
for (const style of ['bifold', 'two', 'diagonal'])
 for (const handle of ['gola', 'bar', 'knob', 'j'])
  for (const p of [...OPEN, ...CLOSE])
    expect(collisions(scene, plan.targets, p, { inflate: 0 })).toEqual([]);
```

`collisions` memakai OBB sebagai penentu. `Box3` hanya untuk penyaringan awal, sebab `Box3` daun miring lebih besar dari daun aslinya dan memberi tabrakan palsu.

Kasus wajib:
1. Tertutup: muka daun di `d/2+T`, tidak ada tumpang tindih.
2. 90°: `x'` daun `≥ −w/2 + GAP − 0.01`.
3. Dinding di sisi engsel: 88,1° (gola) dan sekitar 83,5° (bar), toleransi 1,5°.
4. Stagger: `p ≤ .45` → rak 0; `p = .45` → pintu ≥ 85°. Tutup: rak 0 sebelum pintu bergerak.
5. Semua travel `≤ 0.72·d`.
6. `single` di sudut L: `closeFirst` berisi penghalang yang benar.
7. `toggleOpenMode` tanpa seleksi tidak mengubah `openIds`; `toggleOpenAll` membuka semua.
8. Cermin sudut kanan (`scale.x=−1`) juga nol tabrakan.
9. `hingeSideSource:'manual'` tidak ditimpa.
10. Uji tambahan `p` kelipatan 1/40 untuk menangkap tabrakan di antara sampel utama.

---

# WAVE 2: Wizard

## W2.1 Bentuk Ruang dan Preset
- Bentuk Ruang: `I`, `L`, `U`, `2 Sisi`. `2 Sisi` adalah label untuk `KitchenShape='G'` (dinding `back` + `front`); jangan menambah enum.
- Preset Model adalah struktur kabinet dan tidak mengubah `shape`:

```ts
interface StructurePreset { id: string; label: string;
  base: 'doors' | 'drawers' | 'mixed'; upper: 'full' | 'glass-accent' | 'open-shelf' | 'none';
  tall: 'none' | 'fridge' | 'pantry+fridge'; upperToCeiling: boolean }
```

| Preset | base | upper | tall | ke plafon |
|---|---|---|---|---|
| Minimalis Hemat | doors | full | none | tidak |
| Laci Modern | drawers | full | fridge | tidak |
| Full Plafon | mixed | full | pantry+fridge | ya |
| Rak Terbuka | mixed | open-shelf | fridge | tidak |
| Aksen Kaca | mixed | glass-accent | fridge | tidak |

Palet warna tetap menjadi pilihan terpisah.

- Istilah UI: Dinding Kiri, Dinding Kanan, Kabinet Atas, Kabinet Bawah, Backsplash, Top Table. Ambil label dinding dari `WALL_NAMES`; hapus teks "belakang" di Wizard. ID internal `back` tetap.

## W2.2 Input ukuran
Komponen `DraftNumberInput` **[BARU]**, memakai `commitNumberText` dari `lib/utils`:

```ts
const [draft, setDraft] = useState<string | null>(null);
value = draft ?? String(value);
onChange: setDraft(text)                       // tanpa clamp, tanpa commit
onBlur / Enter: commit(parse(draft)); setDraft(null)
Escape: setDraft(null)
```

Kosong atau bukan angka → kembali ke nilai lama. `0` sah untuk jarak. Panjang dinding boleh diketik bebas, tetapi "Lanjut" nonaktif dengan pesan bila kurang dari minimum. Hapus `Math.max(120, …)` dari `onChange`.

## W2.3 Satu sumber posisi
Denah dan 3D berbeda karena keduanya menghitung posisi sendiri. Tambah fungsi murni di `layout-generator.ts`:

```ts
export interface PlannedSlot { key: string; type: ItemType; wallId: string;
  row: 'base' | 'wall' | 'tall'; offset: number; w: number; d: number }
export function planLayout(input: WizardInput): { walls: Wall[]; slots: PlannedSlot[]; warnings: string[] }
```

- Generator: `slots → placeOnWall(wall, offset, w, d) → Item`.
- Denah: menggambar `slots` yang sama dengan `placeOnWall`, tanpa lebar bawaan `APP_DEFS`.
- Hapus override posisi `fridgeAtStart`, pemindahan sink antar dinding secara diam-diam, dan perbedaan lebar kompor 600/800. Bila permintaan tidak muat, hasilkan `warnings`.
- Denah juga menggambar cadangan sudut (900 bawah, 600 atas).
- `commit-layout.ts` tidak memanggil `repackWall` setelah `planLayout`, karena itu menghapus celah.

Algoritme per dinding dan baris:

```
1. cadangkan sudut
2. offset peralatan = clamp(fromCorner·10, batasAwal, panjang − w)
3. urutkan; selesaikan tumpang tindih ke kanan, lalu ke kiri bila mentok
4. isi celah dengan fillWidths
```

Kulkas di tepi: `fromCorner = 0` → `offset = 0`; di ujung lain → `offset = panjang − w`. Celah `0 < g < 150` antara kulkas dan ujung/tetangga diserap kabinet pengisi terdekat; bila tidak ada pengisi, kulkas digeser rapat ke tepi. Dilarang membuat kabinet dari celah < 250 mm di sisi kulkas.

Tes: untuk tiap bentuk, urutan dan offset denah sama dengan hasil proyeksi item 3D: `offset = (pos − start)·dir − w/2`, toleransi 0,5 mm.

---

# WAVE 3: Interaksi

## W3.1 Switch `3D | 2D`
Di `TopToolbar.tsx`, tepat di samping Search (`Ctrl+K`). State: `viewDim: '3d' | '2d'`, `ortho2D: 'top' | 'frontLeft' | 'frontRight'` **[BARU]**. Simpan pose kamera perspektif saat masuk 2D dan pulihkan saat kembali.

Kamera tampak depan mengikuti dinding, bukan `left/right` lama:

```
M = titik tengah dinding + normal·(d/2)
camera.position = M + normal·5000;  lookAt(M);  up = +Y
camera.near = 5000 − 1200;  camera.far = 5000 + 700
zoom = min(vw/(panjang·1.15), vh/(tinggiRuang·1.15))
```

| Sub-mode | Dinding |
|---|---|
| Tampak Atas | kamera `+Y`, `up = −Z` |
| Tampak Depan Kiri | `left`; pada `2 Sisi` → `front` |
| Tampak Depan Kanan | `back`; pada `U`, sediakan pilihan `back`/`right` |

Bentuk `I` hanya punya satu dinding: nonaktifkan "Depan Kiri". Angka jarak di atas dalam mm; kalikan skala root bila kamera memakai meter. Rotasi orbit mati di 2D; pan dan zoom aktif.

## W3.2 Geser batas tanpa efek berantai

```ts
export function resizeEdge(items, wall, id, edge: 'start' | 'end', delta): Partial<Item> {
  const s0 = dot(pos − wall.start, dir) − w / 2, s1 = s0 + w;
  const peers = itemsOnWall.filter(o => o.id !== id && sharesRow(o, item));  // tall bentrok dengan keduanya
  const lo = max(0, ...peers.filter(o => o.s1 <= s0 + .5).map(o => o.s1));
  const hi = min(len, ...peers.filter(o => o.s0 >= s1 − .5).map(o => o.s0));
  const n0 = edge === 'start' ? clamp(snap(s0 + delta), lo, s1 − minW) : s0;
  const n1 = edge === 'end'   ? clamp(snap(s1 + delta), s0 + minW, hi) : s1;
  return { dims: { ...dims, w: n1 − n0 }, ...placeOnWall(wall, n0, n1 − n0, d) };
}
```

- Snap 10 mm, lalu menempel tepat ke tetangga bila selisih < 10 mm.
- Jalur ini **tidak** memanggil `repackWall`. Audit pemanggil `repackWall` (`walls.ts:114`, `:139`) dan sediakan perintah eksplisit "Rapatkan Kabinet".
- Drag hanya pratinjau; satu entri undo saat `pointerup`.
- Input lebar di panel memakai fungsi yang sama dengan `edge:'end'`.
- Tes: tetangga identik sebelum dan sesudah; celah di tempat lain tetap.

## W3.3 Pop-up 4 grup
Komponen `CabinetQuickMenu.tsx` **[BARU]**, menggantikan isi `ctxMenu` di `Viewport`. Klik memilih dan membuka pop-up; klik kanan membuka di posisi kursor. Tidak muncul saat drag > 4 px, `shareMode==='view'`, readOnly, atau simple shell.

| Ikon | Isi |
|---|---|
| Cat | Warna dan material, tab Luar / Dalam |
| Edit | Buka/tutup pintu ini, duplikat, hapus, tukar kiri/kanan |
| Size | Lebar (`resizeEdge`), tinggi, kedalaman, elevasi |
| Jenis Kabinet | 1/2/tanpa pintu, handle, ambalan, gas/magicom/rak/sink/kompor |

```ts
interface QuickMenuPref { mode: 'float' | 'docked'; x: number; y: number }
// localStorage 'intero_quickMenu'; baca dalam try/catch; clamp ke viewport saat load dan resize
```

- Drag lewat pegangan header. Lepas pada jarak ≤ 48 px dari Top Toolbar → `docked`, dirender lewat portal ke slot toolbar. Tarik keluar → `float`.
- "Tukar kiri/kanan": tukar slot dengan tetangga satu baris. Pasangan `[a0,a1]`, `[b0,b1]`: unit kanan mulai di `a0`, unit kiri berakhir di `b1`; celah tengah tetap.
- Semua aksi memakai aksi store yang ada (`patchItems`, `toggleItemDoor`, duplikat).
- Sidebar kanan: rel ikon selalu dirender; panel isi berada di sampingnya, bukan menggantikannya.

## W3.4 Dimensi
Ganti sprite `makeDimLabel` dengan badge HTML; garis tetap di 3D. `DimensionOverlay.tsx` **[BARU]** menerima `DimLine[]` dari `computeDimLines`.

```
mid = (a+b)/2 + off;  ndc = project(mid·0.001, camera)
sx = (ndc.x+1)/2·vw;  sy = (1−ndc.y)/2·vh;  sembunyikan bila ndc.z > 1
```

- Perbarui `transform: translate3d()` lewat ref di loop render, bukan state React.
- Gaya: 13 px minimum, 14 px untuk item terpilih, tebal 700, `tabular-nums`; teks `#111` di atas putih dengan border; terpilih putih di atas `--brand-active` (`#0F6B46`).
- Bentrok: item terpilih diutamakan; badge lain yang bertumpuk digeser 18 px, lalu disembunyikan bila tetap bentrok.
- `DimLine` ditambah `itemId?` agar penyorotan tidak menebak dari label.
- Ekspor gambar/PDF tidak menangkap HTML. Pertahankan jalur sprite khusus ekspor.

---

# WAVE 4: Mode produksi

## W4.1 Layer

| Mesh | `userData.prodLayer` | Isi |
|---|---|---|
| Rangka | `'frame'` | Batang hollow dari `cabinetFrameLocal.ts` |
| Panel | `'cladding_acp'` | Kulit ACP, pintu, panel belakang |
| Hardware | `'hardware'` | Engsel, rel, handle |

Rangka dan panel adalah mesh terpisah per kabinet, dengan `userData.itemId` dan `userData.partId`. `partId` sama dengan ID baris cutlist/hardware. Sumber ukuran batang tunggal: `cabinetFrameLocal.ts`; `frame3d.ts` hanya merender hasilnya.

Batang hollow nyata, penampang `a×b`, tebal dinding `tw`: `Shape` persegi luar dengan `hole` `(a−2tw)×(b−2tw)`, diekstrusi sepanjang batang. Untuk ponsel, boleh `InstancedMesh` per penampang + panjang.

## W4.2 Mode tampilan

```ts
type ProdView = 'frame_only' | 'frame_acp';
function applyProductionView(root: THREE.Object3D, view: ProdView) {
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o.userData.prodLayer === 'frame') {
      o.visible = true; o.renderOrder = 1;
      own(o, m => { m.transparent = false; m.opacity = 1; m.depthWrite = true; });
    } else if (o.userData.prodLayer === 'cladding_acp') {
      o.visible = view === 'frame_acp'; o.renderOrder = 2;
      own(o, m => { m.transparent = true; m.opacity = 0.28; m.depthWrite = false; });
    }
  });
}
```

- `own()` meng-clone material sekali per mesh, menyimpan aslinya di `userData.origMaterial`, dan menangani array material. Jangan mengubah material dari `MatCache`, karena dipakai bersama.
- Keluar mode produksi: pulihkan material asli dan `dispose()` hanya hasil clone.
- `setSkinOpacity` tidak dipakai di mode ini karena ikut meredupkan rangka.
- `frameHideDoors` dan `frameHideBlocks` tetap berlaku setelah mode diterapkan.
- `getSkins()`: ganti `Box3` world + `rotationY` dengan dimensi lokal item (`w,h,d`) lalu transform item. `Box3` world membesar pada unit berputar.

## W4.3 Rancangan `docs/AUDIT-VISUAL-PRODUKSI.md`

```md
# Audit Visual Produksi
## Ringkasan dan tanggal audit
## Temuan
| ID | Temuan | Bukti (file:baris) | Dampak | Perbaikan | Status |
| P1 | Rangka dan panel belum bertanda layer | frame3d.ts | mode tak bisa memisahkan | prodLayer | Terbuka |
| P2 | ACP di cabinetFrameLocal menulis depth | cabinetFrameLocal.ts | rangka tertutup | depthWrite=false | Terbuka |
| P3 | renderOrder belum diatur | frame3d.ts | urutan transparan tidak stabil | 1 / 2 | Terbuka |
| P4 | getSkins memakai Box3 world | SceneController.ts | ukuran salah saat berputar | dimensi lokal | Terbuka |
| P5 | setSkinOpacity meredupkan semua | SceneController.ts | rangka pudar | applyProductionView | Terbuka |
## Matriks kesesuaian per tipe kabinet
| Tipe | Batang 3D | Batang cutlist | Selisih mm | Panel 3D | Panel cutlist | Hardware |
## Bukti visual: Rangka Only, Rangka + ACP (kabinet lurus, sudut, tall)
## Sisa risiko
```

Status hanya menjadi "Selesai" bila ada hasil tes dan gambar nyata.

## W4.4 Tes `tests/production-view-layers.test.ts`
1. Tiap kabinet berangka punya ≥ 1 mesh `frame` dan ≥ 1 `cladding_acp`.
2. `frame_only`: semua panel `visible=false`; rangka opacity 1.
3. `frame_acp`: opacity .28, `depthWrite=false`, `renderOrder` 1 dan 2.
4. Jumlah dan panjang batang 3D sama dengan cutlist, toleransi 0,5 mm.
5. Kabinet berputar 90° punya ukuran kulit yang sama dengan yang 0°.
6. Setelah keluar mode, material kembali ke objek asli.

---

# Gerbang per wave

| Wave | Selesai bila |
|---|---|
| 1 | Tes W1.5 lulus untuk semua gaya sudut dan handle; tes pintu dan produksi lama tetap lulus |
| 2 | Tes denah = 3D lulus untuk I/L/U/2 Sisi; `240` dapat dihapus dan `0` diterima |
| 3 | Tes `resizeEdge` lulus; pop-up bertahan setelah muat ulang |
| 4 | Tes W4.4 lulus; dokumen audit berisi bukti nyata |

Setiap wave: `vitest run`, typecheck, build, lalu gerbang repo dan laporan dev-os sesuai `AGENTS.md`.

Risiko utama:
1. Pergeseran pivot `+thick/2` harus mencakup **semua** pemanggil `makeDoor`, sudut, dan pintu angkat dalam satu commit.
2. `cabinet-frame.test.ts` dan `kitchen-production-parity.test.ts` mungkin mengunci angka daun sudut lama. Perbarui hanya bila angka barunya sesuai rumus W1.2b, dan sinkronkan cutlist-nya.
3. Gola rata dan muka diagonal mengubah ukuran panel, jadi cutlist dan RAB terkait harus ikut.

---

# WAVE 5: Seleksi, pembagian ruang, struktur, dan ACP sandwich

Wave 5 menyatukan alur pemilihan objek, pembagian bidang yang saling terikat, wizard, dan mode produksi. Semua ukuran tetap dalam mm dan semua perubahan desain memakai aksi store yang sudah ada agar undo, redo, serialisasi, dan mode read-only tetap konsisten.

## W5.1 Selection bar

Tambahkan `SelectionBar.tsx` pada shell studio dan letakkan di bawah Top Toolbar. Bar hanya tampil ketika ada satu atau lebih item terpilih, termasuk saat seleksi berasal dari denah, 3D, atau hasil pencarian.

Isi minimum:

- jumlah item terpilih dan nama item tunggal;
- `Pilih semua di baris`, `Pilih semua di dinding`, `Sembunyikan`, `Kunci`, `Duplikat`, dan `Hapus`;
- kontrol jenis objek yang seragam untuk seleksi multi-item, dengan nilai campuran ditampilkan sebagai `—`;
- `Esc` membersihkan seleksi, `Delete/Backspace` meminta konfirmasi lalu menghapus, dan `Ctrl/Cmd+A` mengikuti konteks viewport;
- tombol `Buka Pintu` hanya aktif untuk seleksi yang memiliki daun; `Buka Semua Pintu` tetap memakai aksi global W1.2;
- aksi batch dikelompokkan menjadi satu transaksi undo dan tidak mengubah item yang terkunci atau item yang tidak boleh diedit pada `shareMode='view'`.

Kontrak state:

```ts
interface SelectionBarModel {
  selectedIds: string[];
  lockedIds: string[];
  mixed: boolean;
  canEdit: boolean;
}
```

Selection bar membaca selector store, bukan menyalin state lokal. Klik pada bar tidak membatalkan seleksi viewport. Saat item dihapus atau proyek dimuat, ID yang sudah tidak ada dibersihkan sebelum model dirender. Fokus keyboard dikembalikan ke viewport setelah aksi selesai. Tes wajib mencakup seleksi tunggal, multi-seleksi lintas dinding, item terkunci, mode view, undo satu langkah, dan seleksi kosong.

## W5.2 Coupled divider

Divider pada wizard dan editor denah harus menjadi batas yang terhubung, bukan dua garis independen. Tambahkan model `CoupledDivider` di layout domain:

```ts
interface CoupledDivider {
  id: string;
  wallId: string;
  axis: 'x' | 'z';
  offset: number;
  minOffset: number;
  maxOffset: number;
  linkedIds: string[];
  source: 'wizard' | 'plan' | '3d';
}
```

- Satu perubahan divider menghasilkan satu `patchLayout` berisi semua slot, panel, top table, backsplash, dan cutout yang berada di sisi divider.
- Divider yang berbagi sudut atau batas kabinet memakai ID hubungan yang sama; memindahkan satu sisi menggeser pasangan dengan delta yang sama dan menjaga lebar minimum tiap region.
- Batas dihitung dari geometri aktual `planLayout`, dengan toleransi 0,5 mm. Jangan menghitung ulang dari lebar default `APP_DEFS`.
- Drag memakai preview lokal dan commit tunggal pada `pointerup`; Escape membatalkan preview. Tidak boleh ada `repackWall` otomatis.
- Bila batas tidak dapat digeser karena region tetangga, handle berhenti di batas valid dan menampilkan alasan singkat di dekat divider.
- Perubahan divider memanggil satu rebuild terjadwal, lalu menghitung ulang target pintu terbuka melalui solver W1.2.

Tes: divider tunggal, pasangan divider pada sudut L/U, batas minimum, undo/redo, resize saat pintu terbuka, dan kesamaan proyeksi denah dengan posisi item 3D.

## W5.3 Perbaikan wizard

Wizard harus memakai `planLayout` dan `CoupledDivider` sebagai sumber kebenaran tunggal.

- Langkah ukuran tidak kehilangan input ketika validasi gagal; nilai teks draf tetap terlihat sampai pengguna memperbaiki nilai.
- Tombol Lanjut menampilkan semua error pada langkah aktif, memfokuskan input pertama yang gagal, dan tidak membuat item parsial.
- `0` diterima untuk jarak yang diizinkan; ukuran dinding, tinggi, dan kedalaman divalidasi terhadap minimum yang berasal dari kontrak layout.
- Tombol kembali mempertahankan seluruh draft, termasuk bentuk ruang, preset, palet, posisi alat, dan pembagian divider.
- Preset hanya mengubah struktur yang didefinisikan W2.1. Preset tidak boleh menimpa `shape`, handle manual, hinge manual, atau ukuran yang sudah diketik pengguna.
- Ringkasan akhir memperlihatkan dinding, slot, divider, warning kapasitas, dan objek yang akan dibuat. Warning tidak boleh tersembunyi di balik tooltip.
- Saat wizard dibuka dari proyek lama, field baru diberi default kompatibilitas tanpa menulis ulang nilai tersimpan sampai pengguna menekan Simpan.
- Reload, deep link, dan pembukaan ulang wizard dari item terpilih harus menghasilkan layout dan divider yang sama secara deterministik.

Gerbang wizard: setiap bentuk I/L/U/2 Sisi, setiap preset, kulkas di kedua ujung, nilai kosong, nilai nol, input nonangka, lebar di bawah minimum, dan proyek lama tanpa field Wave 5 harus lulus tanpa item yatim atau perubahan diam-diam.

## W5.4 Beton dan rebar

Tambahkan domain struktur untuk elemen beton dan tulangan yang terlihat dalam studio serta masuk ke dokumen produksi. Unit geometri tetap mm; berat dan volume boleh diturunkan untuk estimator setelah kontrak ini stabil.

```ts
type ConcreteKind = 'slab' | 'beam' | 'column' | 'footing' | 'wall';
type RebarShape = 'straight' | 'stirrup' | 'l_bar' | 'u_bar';

interface ConcreteElement {
  id: string;
  kind: ConcreteKind;
  start: [number, number, number];
  end: [number, number, number];
  width: number;
  height: number;
  cover: number;
  materialId: string;
}

interface RebarElement {
  id: string;
  hostId: string;
  shape: RebarShape;
  diameter: number;
  spacing?: number;
  count?: number;
  path: [number, number, number][];
  lap?: number;
}
```

- Beton dirender sebagai solid terpisah pada `prodLayer='concrete'`; tulangan dirender sebagai batang instanced atau sweep pada `prodLayer='rebar'`.
- `cover` adalah jarak bersih dari permukaan beton ke muka luar tulangan. Validasi `cover > diameter/2` dan jarak antar batang tidak boleh negatif.
- `spacing` dan `count` saling diturunkan secara deterministik; satu input menjadi sumber dan nilai turunan diberi label.
- Rebar harus berada di dalam volume host setelah transform item, termasuk elemen yang diputar dan elemen pada sudut. Toleransi geometri 0,5 mm.
- Ekspor cutlist struktur memuat ID host, diameter, panjang jalur, jumlah, spacing, lap, dan total panjang. Jangan mencampur rebar dengan hardware kabinet.
- Material beton dan besi memakai cache terpisah dari material ACP/kabinet. Mode transparansi produksi tidak boleh mengubah material bersama.

Tes wajib memeriksa cover, jumlah dan spacing, lintasan L/U/stirrup, elemen diputar 90°, rebar tetap di dalam host, serialisasi proyek lama, dan kesamaan total panjang antara mesh, data domain, serta ekspor.

## W5.5 ACP sandwich production

Panel ACP produksi menjadi sandwich eksplisit: kulit ACP luar, inti, dan kulit ACP dalam. Panel tidak boleh direpresentasikan sebagai satu slab transparan ketika mode produksi memerlukan inspeksi lapisan.

```ts
type SandwichLayer = 'acp_outer' | 'core' | 'acp_inner';

interface AcpSandwichSpec {
  panelId: string;
  width: number;
  height: number;
  thickness: number;
  outerSkin: number;
  core: number;
  innerSkin: number;
  finishOuter: string;
  finishInner: string;
}
```

Validasi harus memastikan `outerSkin + core + innerSkin === thickness` dalam toleransi 0,01 mm dan semua ketebalan positif. Generator menghasilkan tiga mesh atau satu instanced geometry dengan `userData.prodLayer` yang konsisten: `acp_outer`, `acp_core`, dan `acp_inner`; setiap mesh membawa `itemId`, `partId`, dan `panelId`. Pada mode `frame_only`, seluruh sandwich tersembunyi. Pada `frame_acp`, kulit dan inti terlihat dengan opacity yang ditentukan mode, depth write inti tetap benar, dan urutan render tidak menutup rangka secara keliru. Mode inspeksi tambahan boleh menampilkan lapisan satu per satu tanpa mengubah data proyek.

Cutlist ACP memuat tiga lapisan, ukuran bersih setelah bukaan, finish masing-masing muka, dan part ID yang sama dengan mesh. Bukaan pintu, sink, dan panel sudut harus mengurangi ketiga lapisan sesuai normal panel. Panel yang diputar 90° harus memiliki ukuran dan urutan lapisan identik setelah transform lokal. `own()` tetap wajib mengkloning material per mesh dan memulihkannya saat keluar mode.

## W5.6 Gate produksi Wave 5

Wave 5 hanya selesai bila seluruh bukti berikut tersedia:

1. Tes unit/domain untuk selection bar, coupled divider, wizard validation, concrete/rebar, dan ACP sandwich lulus.
2. Tes integrasi memastikan satu aksi divider atau batch selection menghasilkan satu undo dan layout 2D/3D tetap sama.
3. Tes visual produksi memeriksa `frame_only`, `frame_acp`, beton, rebar, sandwich tiga lapis, material clone, `depthWrite`, `renderOrder`, dan pemulihan material.
4. Snapshot fixture proyek lama dapat dimuat, disimpan, dan dibuka kembali tanpa kehilangan field atau mengubah hinge manual.
5. Cutlist kabinet, ACP, beton, dan rebar cocok dengan mesh dalam toleransi 0,5 mm; angka turunan tidak boleh berasal dari `Box3` world untuk item yang berputar.
6. Bukti gambar nyata mencakup selection bar, divider terhubung, wizard dengan error, rangka + ACP sandwich, beton + rebar, serta mode produksi setelah keluar dan masuk kembali.

Tambahkan gerbang ini ke tabel wave:

| 5 | Tes selection/divider/wizard/struktur lulus; fixture lama lulus; mesh dan cutlist ACP sandwich, beton, serta rebar cocok; bukti visual produksi tersedia |

Perintah minimal: `vitest run`, typecheck, build, gerbang repo, dan laporan dev-os sesuai `AGENTS.md`. Status Wave 5 tetap terbuka bila hanya build yang lulus tetapi fixture, tes geometri, cutlist, atau bukti visual belum tersedia.
