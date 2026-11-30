import { describe, expect, test, vi } from "vitest";
import {
    inHouseTerrainExample,
    mapConfiguration,
    resolveMapConfiguration,
    resolveMapProviderUrl,
    type MapConfiguration,
} from "./mapConfig";

const environment = {
    VITE_INHOUSE_MAP_BASE_URL: "https://maps.example.test/",
    VITE_INHOUSE_MAP_API_KEY: "in-house key",
};
const inHouseBasemapIds = ["inHouseBright", "inHouseNight"];

describe("map configuration", () => {
    test("preserves the configured basemap order and default", () => {
        const resolved = resolveMapConfiguration(mapConfiguration, environment, (key) => key);
        const color = resolved.basemaps.find(({ id }) => id === "basemapDeColor");

        expect(resolved.initialBasemapId).toBe("inHouseBright");
        expect(resolved.basemaps.map(({ id }) => id)).toEqual([
            "inHouseBright",
            "inHouseNight",
            "basemapDeColor",
            "basemapDeGray",
            "basemapDeRelief",
            "openFreeMapLiberty",
            "openFreeMapPositron",
            "openFreeMapDark",
        ]);
        expect(color).toMatchObject({
            kind: "vector",
            id: "basemapDeColor",
            styleUrl: "https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/styles/bm_web_col.json",
            thumbnailUrl: "/thumbnails/basemapde-col.jpg",
        });
    });

    test("resolves keyless OpenFreeMap styles with app-bundled thumbnails and the app font stack", () => {
        const resolved = resolveMapConfiguration(mapConfiguration, environment, (key) => key);

        expect(resolved.basemaps.find(({ id }) => id === "openFreeMapPositron")).toEqual({
            kind: "vector",
            id: "openFreeMapPositron",
            title: "map.basemap.openFreeMapPositron",
            thumbnailUrl: "/thumbnails/openfreemap-positron.jpg",
            styleUrl: "https://tiles.openfreemap.org/styles/positron",
            fontStackOverride: ["Open Sans Regular"],
        });
    });

    test("resolves every in-house basemap through the shared provider", () => {
        const resolved = resolveMapConfiguration(mapConfiguration, environment, (key) => key);
        const inHouseBasemaps = resolved.basemaps.filter(({ id }) => id.startsWith("inHouse"));

        expect(inHouseBasemaps).toMatchObject([
            {
                kind: "vector",
                id: "inHouseBright",
                title: "map.basemap.inHouseBright",
                styleUrl: "https://maps.example.test/styles/osm-bright.json?key=in-house%20key",
                thumbnailUrl: "https://maps.example.test/thumbnails/osmBright.jpg?key=in-house%20key",
            },
            {
                kind: "vector",
                id: "inHouseNight",
                title: "map.basemap.inHouseNight",
                styleUrl: "https://maps.example.test/styles/osm-night.json?key=in-house%20key",
                thumbnailUrl: "https://maps.example.test/thumbnails/osmNight.jpg?key=in-house%20key",
            },
        ]);
    });

    test("builds direct Martin tile templates without encoding placeholders", () => {
        expect(resolveMapProviderUrl(
            mapConfiguration,
            "inHouse",
            "tiles/terrain/{z}/{x}/{y}",
            environment
        )).toBe(
            "https://maps.example.test/tiles/terrain/{z}/{x}/{y}?key=in-house%20key"
        );
    });

    test("keeps the in-house direct terrain implementation as a working example", () => {
        const directConfiguration: MapConfiguration = {
            ...mapConfiguration,
            terrain: inHouseTerrainExample,
        };
        const resolved = resolveMapConfiguration(directConfiguration, environment, (key) => key);

        expect(resolved.terrain).toMatchObject({
            exaggeration: 1,
            demSource: {
                type: "raster-dem",
                tiles: [
                    "https://maps.example.test/tiles/terrain-hamburg-official/{z}/{x}/{y}?key=in-house%20key",
                ],
                encoding: "mapbox",
                tileSize: 256,
                minzoom: 9,
                maxzoom: 14,
            },
            hillshadeSource: {
                type: "raster",
                tiles: [
                    "https://maps.example.test/tiles/hillshade-hamburg-official/{z}/{x}/{y}?key=in-house%20key",
                ],
                tileSize: 256,
                minzoom: 9,
                maxzoom: 14,
            },
        });
    });

    test("uses basemap.de terrain and hillshade with the required source note", () => {
        const resolved = resolveMapConfiguration(mapConfiguration, environment, (key) => key);

        expect(resolved.terrain).toMatchObject({
            exaggeration: 1,
            demSource: {
                type: "raster-dem",
                url: "https://sgx.geodatenzentrum.de/gdz_basemapde_3d_gelaende/dgm5_3857_rgb.json",
                encoding: "mapbox",
                tileSize: 512,
                minzoom: 5,
                maxzoom: 15,
            },
            hillshadeSource: {
                type: "raster",
                tileSize: 256,
            },
        });
        expect(resolved.terrain?.hillshadeSource.tiles?.[0])
            .toMatch(/^https:\/\/sgx\.geodatenzentrum\.de\/wms_basemapde_schummerung\?.*bbox=\{bbox-epsg-3857\}/);
        for (const source of [resolved.terrain?.demSource, resolved.terrain?.hillshadeSource]) {
            expect(source?.attribution).toContain("GeoBasis-DE");
            expect(source?.attribution).toContain("https://creativecommons.org/licenses/by/4.0/");
        }
    });

    test("appends the encoded in-house key to provider URLs", () => {
        const resolved = resolveMapConfiguration(
            mapConfiguration,
            {
                VITE_INHOUSE_MAP_BASE_URL: "https://maps.example.test",
                VITE_INHOUSE_MAP_API_KEY: "client key/+",
            },
            (key) => key
        );

        expect(resolved.basemaps.find(({ id }) => id === "inHouseBright")?.thumbnailUrl)
            .toBe("https://maps.example.test/thumbnails/osmBright.jpg?key=client%20key%2F%2B");
    });

    test("skips the in-house basemap when its API key is missing", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});

        const resolved = resolveMapConfiguration(
            mapConfiguration,
            {
                VITE_INHOUSE_MAP_BASE_URL: "https://maps.example.test",
            },
            (key) => key
        );

        expect(resolved.basemaps.filter(({ id }) => id.startsWith("inHouse"))).toHaveLength(0);
    });

    test("skips a basemap whose provider baseUrl is missing entirely", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});

        const resolved = resolveMapConfiguration(
            mapConfiguration,
            {
                // VITE_INHOUSE_MAP_BASE_URL intentionally omitted
            },
            (key) => key
        );

        expect(resolved.basemaps.filter(({ id }) => id.startsWith("inHouse"))).toHaveLength(0);
        expect(resolved.basemaps).toHaveLength(
            mapConfiguration.basemaps.length - inHouseBasemapIds.length
        );
    });

    test("falls back to the first available basemap when the initial one was skipped", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});

        const configurationWithInHouseInitial: MapConfiguration = {
            ...mapConfiguration,
            initialBasemapId: "inHouseBright",
        };

        const resolved = resolveMapConfiguration(
            configurationWithInHouseInitial,
            {},
            (key) => key
        );

        expect(resolved.initialBasemapId).toBe(resolved.basemaps[0].id);
        expect(resolved.initialBasemapId).not.toBe("inHouseBright");
    });

    test("runs without any environment: keeps the keyless basemaps and terrain", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});

        const resolved = resolveMapConfiguration(mapConfiguration, {}, (key) => key);

        expect(resolved.basemaps.map(({ id }) => id)).toEqual([
            "basemapDeColor",
            "basemapDeGray",
            "basemapDeRelief",
            "openFreeMapLiberty",
            "openFreeMapPositron",
            "openFreeMapDark",
        ]);
        expect(resolved.initialBasemapId).toBe("basemapDeColor");
        expect(resolved.terrain).toBeDefined();
    });

    test("disables terrain when its provider is not configured", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});

        const resolved = resolveMapConfiguration(
            { ...mapConfiguration, terrain: inHouseTerrainExample },
            {},
            (key) => key
        );

        expect(resolved.terrain).toBeUndefined();
    });

    test("throws only when every basemap fails to resolve", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});

        expect(() => resolveMapConfiguration(
            {
                ...mapConfiguration,
                basemaps: mapConfiguration.basemaps.filter(({ id }) => id.startsWith("inHouse")),
            },
            {},
            (key) => key
        )).toThrow("No basemaps could be configured");
    });
});
