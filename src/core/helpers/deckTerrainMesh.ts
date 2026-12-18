import { TerrainLayer } from "@deck.gl/geo-layers";
import { authFetch } from "../../auth/authFetch";

/**
 * The hidden terrain mesh. deck.gl sets the mesh's height range while its
 * layers update and then drops that change, so picking, which needs the range
 * to find the tile under the pointer, would miss until the next map move.
 * Here the range is set right after the update instead.
 */
export class DeckTerrainMeshLayer<ExtraProps extends object = object> extends TerrainLayer<ExtraProps> {
    onViewportLoad(tiles: Parameters<TerrainLayer["onViewportLoad"]>[0]): void {
        queueMicrotask(() => {
            if (this.internalState !== null) super.onViewportLoad(tiles);
        });
    }
}

/** The fields of MapLibre's raster-dem source that the mesh needs. */
export interface TerrainDemSource {
    tiles?: string[];
    encoding?: string;
    tileSize?: number;
    minzoom?: number;
    maxzoom?: number;
}

const DECODERS: Record<string, { rScaler: number, gScaler: number, bScaler: number, offset: number }> = {
    mapbox: { rScaler: 6553.6, gScaler: 25.6, bScaler: 0.1, offset: -10000 },
    terrarium: { rScaler: 256, gScaler: 1, bScaler: 1 / 256, offset: -32768 },
};

/**
 * Props of an invisible deck.gl `TerrainLayer` built from the same DEM as
 * MapLibre's terrain. deck.gl drapes 2D layers onto a terrain mesh of its own,
 * and only onto one in the same interleave group, so the overlay adds one of
 * these per group while terrain is on.
 *
 * Returns undefined when the DEM cannot be meshed (no tile template yet, or a
 * custom encoding).
 */
export function deckTerrainMeshProps(
    source: TerrainDemSource | undefined,
    exaggeration: number
): Record<string, unknown> | undefined {
    const decoder = DECODERS[source?.encoding ?? "mapbox"];
    const template = source?.tiles?.[0];
    // shortcut: "custom" DEM encodings are not draped, add their factors here when a provider needs them.
    if (source === undefined || template === undefined || decoder === undefined) return undefined;
    return {
        elevationData: template,
        elevationDecoder: {
            rScaler: decoder.rScaler * exaggeration,
            gScaler: decoder.gScaler * exaggeration,
            bScaler: decoder.bScaler * exaggeration,
            offset: decoder.offset * exaggeration,
        },
        tileSize: source.tileSize ?? 512,
        minZoom: source.minzoom ?? 0,
        maxZoom: source.maxzoom ?? 22,
        // The mesh shows only what is draped on it: no colour and no shading of its own.
        operation: "terrain+draw",
        color: [0, 0, 0, 0],
        material: false,
        pickable: false,
        parameters: {
            // MapLibre's terrain and this mesh are tessellated separately from the
            // same DEM, so the mesh needs a depth bias to win against the ground.
            // shortcut: tuned by eye on alpine relief, retune if draped layers flicker or show through ridges.
            depthBias: -30,
            depthBiasSlopeScale: -1,
            // MapLibre draws its terrain again for the layers above this group; a
            // biased depth left behind here would hide them.
            depthWriteEnabled: false,
            // The draped texture is premultiplied.
            blendColorSrcFactor: "one",
        },
        loadOptions: { fetch: authFetch },
    };
}

/**
 * Height correction for the mesh. Below zoom 12 deck.gl scales the height of
 * preprojected meshes with the equator's metres-per-unit, which makes the
 * terrain too low by cos(latitude).
 * shortcut: uses the map centre's latitude for the whole view, a per-tile factor is exact.
 */
export function deckTerrainHeightScale(zoom: number, latitude: number): number {
    return zoom < 12 ? 1 / Math.cos((Math.round(latitude * 10) / 10) * Math.PI / 180) : 1;
}
