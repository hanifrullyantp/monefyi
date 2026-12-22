import { describe, expect, it } from "vitest";
import { houseSceneV1Schema, parseHouseSceneV1 } from "../src/architecture/contract";
import { migrateHouseSceneV1ToV2, parseSceneV2 } from "../src/kernel/scene";

const V1 = {
  schemaVersion: "HouseSceneV1",
  meta: {
    projectId: "p-1",
    projectName: "Rumah Tropis",
    createdAt: "2026-12-22T00:00:00.000Z",
    updatedAt: "2026-12-22T00:00:00.000Z",
  },
  site: { landWidthM: 8, landDepthM: 15, roadDirection: 0, setbackFrontM: 3, kdbLimit: 0.6 },
  levels: [{ index: 0, name: "Lantai 1", elevationM: 0, heightM: 3, footprint: [{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 10 }, { x: 0, z: 10 }] }],
  rooms: [{ id: "tamu", name: "Tamu", fungsi: "ruang_tamu", level: 0, polygon: [{ x: 1, z: 1 }, { x: 5, z: 1 }, { x: 5, z: 5 }, { x: 1, z: 5 }], wet: false }],
  archWalls: [], openings: [], stairs: [], columns: [],
  roof: { type: "pelana", pitchDeg: 30, overhangM: 0.5 },
  facade: { style: "minimalis", palette: "putih-kayu", roofType: "pelana" },
  furniture: [],
  spec: { finishing: "menengah", foundation: "batu_kali", soil: "sedang" },
};

describe("HouseSceneV1 backward compatibility", () => {
  it("keeps legacy parsing valid and migrates deterministically to V2", () => {
    const legacy = parseHouseSceneV1(V1);
    if (!legacy) throw new Error(JSON.stringify(houseSceneV1Schema.safeParse(V1), null, 2));
    expect(legacy).not.toBeNull();
    const a = migrateHouseSceneV1ToV2(legacy);
    const b = migrateHouseSceneV1ToV2(legacy);
    expect(a).not.toBeNull();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a?.version).toBe("2.0");
    expect(a?.meta?.sourceSchema).toBe("HouseSceneV1");
    expect(a?.nodes.length).toBe(4);
    expect(parseSceneV2(a).errors).toEqual([]);
  });
});
