import { describe, expect, it, vi } from "vitest";

vi.mock("../../auth/authFetch", () => ({ authFetch: vi.fn() }));

import { deckTerrainHeightScale, deckTerrainMeshProps } from "./deckTerrainMesh";

describe("deckTerrainMeshProps", () => {
    it("decodes mapbox DEM tiles and applies the exaggeration", () => {
        const props = deckTerrainMeshProps({ tiles: ["https://dem/{z}/{x}/{y}"], tileSize: 256, maxzoom: 14 }, 2);
        expect(props).toMatchObject({
            elevationData: "https://dem/{z}/{x}/{y}",
            elevationDecoder: { rScaler: 13107.2, gScaler: 51.2, bScaler: 0.2, offset: -20000 },
            tileSize: 256,
            maxZoom: 14,
            operation: "terrain+draw",
        });
    });

    it("decodes terrarium DEM tiles", () => {
        const props = deckTerrainMeshProps({ tiles: ["https://dem/{z}/{x}/{y}"], encoding: "terrarium" }, 1);
        expect(props?.elevationDecoder).toEqual({ rScaler: 256, gScaler: 1, bScaler: 1 / 256, offset: -32768 });
    });

    it("returns undefined without a tile template or with a custom encoding", () => {
        expect(deckTerrainMeshProps(undefined, 1)).toBeUndefined();
        expect(deckTerrainMeshProps({}, 1)).toBeUndefined();
        expect(deckTerrainMeshProps({ tiles: ["https://dem/{z}/{x}/{y}"], encoding: "custom" }, 1)).toBeUndefined();
    });
});

describe("deckTerrainHeightScale", () => {
    it("corrects the height below zoom 12 only", () => {
        expect(deckTerrainHeightScale(11.9, 60)).toBeCloseTo(2);
        expect(deckTerrainHeightScale(12, 60)).toBe(1);
    });
});
