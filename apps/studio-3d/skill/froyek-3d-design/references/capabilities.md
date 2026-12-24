# Froyek 3D Capability Reference

Generated from `src/mcp/capabilities.ts` registry version `2026-12-24.1`.

| ID | Status | Description |
| --- | --- | --- |
| import.froyek-furniture-v1 | supported | Kompilasi FroyekFurnitureV1 (meter) menjadi ProjectData mm dan ArchFurniture. |
| import.froyek-furniture-v2 | supported | Kompilasi FroyekFurnitureV2 dengan room, windowZones, ext[], notices[], orientasi dinding, dan laporan tabrakan. |
| import.projectdata-intero | supported | Buka dokumen ProjectData (.intero) melalui Buka File, Impor JSON, dan auto-import URL. |
| import.auto-url | supported | Auto-import via URL ?import=auto dengan hash #froyek_b64= atau #froyek_lz=. |
| import.postmessage | supported | Auto-import dari Canvas AI lewat window.postMessage { type: FROYEK_3D_AUTO_IMPORT }. |
| import.preserve-imported-scene | supported | Sesi impor terkunci sehingga draft Dexie dan starter house tidak menimpa scene. |
| ui.notices-banner | supported | Banner notices[] yang bisa ditutup untuk menjelaskan alternatif geometris mesin. |
| ui.import-modal-smart | supported | Modal Impor JSON kosong, deteksi jenis dokumen, tempel & ganti, dan tombol Buat via AI. |
| mcp.get-capabilities | supported | Tool MCP get_capabilities mengembalikan registry kapabilitas deterministik. |
| furniture.detail.tiers | partial | Karkas kabinet multi-tier bawah-atas dengan papan pembagi. |
| furniture.detail.sliding-door | partial | Pintu geser handleless 2/3 jalur dengan overlap dan rel aluminium. |
| furniture.detail.chrome-accent-stopper | partial | Sabuk stainless mirror horizontal penahan pintu membungkus pipi samping. |
| furniture.detail.white-interior-shelves | partial | Interior karkas putih matte dengan ambalan dan siku L putih. |
| furniture.detail.crown-molding | missing | List penutup plafon (crown molding) 40 mm di puncak unit. |
| furniture.partial-override | partial | Override parsial cabinetSpec dan auto-furnish hanya ruang tanpa furnitur eksplisit. |
| kitchen.elevation-override | supported | Menghormati yM eksplisit untuk ambalan melayang dan kabinet bertumpuk. |
| kitchen.corner-45-diagonal | missing | Karkas sudut diagonal 45 derajat dengan pintu miring dan countertop menyatu. |
| kitchen.end-shape | missing | Rak ujung trapesium miring atau seperempat lingkaran. |
| kitchen.floating-shelf | partial | Papan ambalan kayu melayang tanpa pipi dengan dukungan LED; collision dengan kabinet dilaporkan. |
| kitchen.knee-space | missing | Ruang lutut kosong pada meja belajar, rias, atau bar. |
| kitchen.base-support | missing | Penumpu kaki: plinth, kaki kayu, kaki besi hollow, atau wall-hung. |
| kitchen.waterfall | missing | Countertop waterfall turun ke lantai pada ujung bebas. |
| kitchen.countertop-marble-grey | missing | Preset countertop marmer abu-abu hangat #9E9A95. |
| kitchen.side-backsplash-return | missing | Panel side backsplash return 14 mm pada pipi kabinet tinggi. |
| kitchen.window-zone | partial | Zona jendela dapur dipakai untuk melewati kabinet atas yang bertabrakan dan dicatat sebagai notice. |
| kitchen.sink-matte-black | missing | Bak sink dan keran leher angsa hitam matte. |
| kitchen.face-style | missing | Gaya muka pintu flat, shaker, beadboard, dan wood slat. |
| kitchen.fluted-glass-led | missing | Kaca fluted berbingkai aluminium hitam dengan LED ambalan hangat. |
| kitchen.acp-champagne | missing | Material ACP satin metalik (champagne/silver-gold). |
| kitchen.drawer-ratios | missing | Proporsi tinggi laci kustom. |
| kitchen.door-flap-down | missing | Pintu rebah bawah (flap down). |
| kitchen.appliance-gap | missing | Ruang kosong terukur untuk alat freestanding. |
| kitchen.under-module | missing | Sub-modul bawah kabinet atas: open cubby atau slim hood hitam. |
| kitchen.slot-framed-pocket | missing | Ceruk dispenser berbingkai kayu dan ceruk microwave terbuka pada menara elektronik. |
| kitchen.overhead-canopy | missing | Kanopi kisi kayu atau rak gantung besi di atas bar/island. |
| kitchen.utensil-rail | missing | Pipa hitam penggantung spatula di backsplash. |
| furniture.tv-backdrop | missing | Backdrop TV wood slat/marmer dengan LED dan credenza melayang. |
| furniture.study-desk | missing | Meja belajar dengan knee space, laci samping, dan rak buku atas. |
| furniture.shoe-bench | missing | Kabinets sepatu dengan ceruk duduk berbantalan. |
| furniture.vanity | missing | Kabinet wastafel kamar mandi melayang dengan cermin LED. |
| openings.per-room-window | missing | Bukaan jendela otomatis per ruang pada dinding luar lurus multi-ruang. |
| render.front-elevation | missing | Tangkapan tampak depan/samping/perspektif bersih tanpa cutaway. |
| production.new-properties-safe | missing | Engine produksi (papan, rangka, hardware, HPP) aman untuk seluruh properti ItemConfig baru. |
