import type { BasemapOption } from "@helpers/baseMapControl";
import { reportDeveloperError } from "@helpers/userFacingError";
import type {
    RasterDEMSourceSpecification,
    RasterSourceSpecification,
} from "maplibre-gl";

type Translate = (key: string) => string;

interface EnvironmentValueDefinition {
    environmentVariable: string;
}

interface LiteralValueDefinition {
    value: string;
}

type ConfigurationValue = EnvironmentValueDefinition | LiteralValueDefinition;

export interface BasemapProviderDefinition {
    baseUrl: ConfigurationValue;
    apiKey?: ConfigurationValue;
    apiKeyQueryParameter?: string;
}

interface BasemapUrlDefinition {
    provider: string;
    path: string;
}

interface BaseBasemapDefinition {
    id: string;
    titleKey: string;
    /** Optional preview image; the switcher shows a plain tile without one. */
    thumbnailUrl?: BasemapUrlDefinition;
}

/**
 * Any provider that serves a MapLibre style.json (in-house, basemap.de,
 * OpenFreeMap, ...). Adding a style is a provider entry plus its style path.
 */
interface VectorBasemapDefinition extends BaseBasemapDefinition {
    kind: "vector";
    styleUrl: BasemapUrlDefinition;
    /** Defaults to `DEFAULT_BASEMAP_FONT_STACK`. */
    fontStackOverride?: string[];
}

/** The only font stack the app's own glyph endpoint (`/fonts`) serves. */
const DEFAULT_BASEMAP_FONT_STACK = ["Open Sans Regular"];

interface RasterBasemapDefinition extends BaseBasemapDefinition {
    kind: "raster";
    tiles: BasemapUrlDefinition[];
    tileSize?: number;
}

export type BasemapDefinition = VectorBasemapDefinition | RasterBasemapDefinition;

/**
 * Load source metadata from a TileJSON endpoint. The provider URL resolver
 * appends the configured API key. TileJSON normally supplies `tiles`, zoom
 * limits, bounds, and attribution; the optional values below override it.
 */
interface TileJsonSourceDefinition {
    /** Select MapLibre's `url`/TileJSON source form. */
    kind: "tilejson";
    /** Provider-relative URL of the TileJSON document. */
    url: BasemapUrlDefinition;
    /** Optional override for the TileJSON tile size. */
    tileSize?: number;
    /** Optional override for the TileJSON minimum zoom. */
    minzoom?: number;
    /** Optional override for the TileJSON maximum zoom. */
    maxzoom?: number;
    /** Attribution (HTML) shown while terrain is on. */
    attribution?: string;
}

/**
 * Load tiles directly from one or more URL templates. Use this for Martin or
 * another service without TileJSON. Since no metadata document is fetched,
 * declare tile size and zoom limits here when they differ from MapLibre's
 * defaults. Templates may contain `{z}`, `{x}`, and `{y}` placeholders.
 */
interface DirectTileSourceDefinition {
    /** Select MapLibre's direct `tiles` source form. */
    kind: "tiles";
    /** Provider-relative tile URL templates. */
    tiles: BasemapUrlDefinition[];
    /** Tile pixel size; MapLibre defaults to 512 when omitted. */
    tileSize?: number;
    /** Lowest available tile zoom; MapLibre defaults to 0 when omitted. */
    minzoom?: number;
    /** Highest available tile zoom; MapLibre defaults to 22 when omitted. */
    maxzoom?: number;
    /** Attribution (HTML) shown while terrain is on. */
    attribution?: string;
}

type TerrainSourceDefinition = TileJsonSourceDefinition | DirectTileSourceDefinition;

export interface TerrainDefinition {
    /** Vertical scale applied when terrain is enabled. Defaults to 1. */
    exaggeration?: number;
    /** Elevation source used to construct MapLibre's 3D terrain mesh. */
    dem: TerrainSourceDefinition & {
        /** DEM pixel encoding. Use the encoding produced by the tile service. */
        encoding?: RasterDEMSourceSpecification["encoding"];
    };
    /** Pre-rendered raster shading shown only while terrain is enabled. */
    hillshade: TerrainSourceDefinition;
}

export interface MapConfiguration {
    initialBasemapId: string;
    providers: Record<string, BasemapProviderDefinition>;
    basemaps: BasemapDefinition[];
    terrain: TerrainDefinition;
}

export interface ResolvedMapConfiguration {
    initialBasemapId: string;
    basemaps: BasemapOption[];
    /** Undefined when the terrain provider is not configured; the map then has no terrain option. */
    terrain?: {
        exaggeration: number;
        demSource: RasterDEMSourceSpecification;
        hillshadeSource: RasterSourceSpecification;
    };
}

/**
 * Direct Martin terrain example. Assign this to `mapConfiguration.terrain`
 * when an in-house deployment should be used instead of basemap.de.
 */
export const inHouseTerrainExample = {
    exaggeration: 1,
    dem: {
        kind: "tiles",
        tiles: [{ provider: "inHouse", path: "tiles/terrain-hamburg-official/{z}/{x}/{y}" }],
        encoding: "mapbox",
        tileSize: 256,
        minzoom: 9,
        maxzoom: 14,
    },
    hillshade: {
        kind: "tiles",
        tiles: [{ provider: "inHouse", path: "tiles/hillshade-hamburg-official/{z}/{x}/{y}" }],
        tileSize: 256,
        minzoom: 9,
        maxzoom: 14,
    },
} satisfies TerrainDefinition;

/**
 * Source note the basemap.de terms (and the 3D beta terms) require: "© GeoBasis-DE / BKG (year of
 * last data retrieval)" with BKG and the license linked. Tiles are fetched at
 * runtime, so the retrieval year is the current one.
 */
export const BASEMAP_DE_ATTRIBUTION =
    `&copy; GeoBasis-DE / <a href="https://www.bkg.bund.de" target="_blank" rel="noopener">BKG</a> ${new Date().getFullYear()} ` +
    "<a href=\"https://creativecommons.org/licenses/by/4.0/\" target=\"_blank\" rel=\"noopener\">CC BY 4.0</a>";

export const mapConfiguration = {
    initialBasemapId: "inHouseBright",
    providers: {
        inHouse: {
            baseUrl: { environmentVariable: "VITE_INHOUSE_MAP_BASE_URL" },
            apiKey: { environmentVariable: "VITE_INHOUSE_MAP_API_KEY" },
        },
        // Files shipped in the app's own public folder (e.g. thumbnails a provider does not offer).
        app: {
            baseUrl: { value: import.meta.env.BASE_URL },
        },
        // Keyless official German basemaps and terrain (BKG), see https://basemap.de/produkte-und-dienste/
        basemapDe: {
            baseUrl: { value: "https://sgx.geodatenzentrum.de" },
        },
        // Keyless public styles, see https://openfreemap.org/quick_start/
        openFreeMap: {
            baseUrl: { value: "https://tiles.openfreemap.org" },
        },
    },
    basemaps: [
        {
            kind: "vector",
            id: "inHouseBright",
            titleKey: "map.basemap.inHouseBright",
            styleUrl: { provider: "inHouse", path: "styles/osm-bright.json" },
            thumbnailUrl: { provider: "inHouse", path: "/thumbnails/osmBright.jpg" },
        },
        {
            kind: "vector",
            id: "inHouseNight",
            titleKey: "map.basemap.inHouseNight",
            styleUrl: { provider: "inHouse", path: "styles/osm-night.json" },
            thumbnailUrl: { provider: "inHouse", path: "/thumbnails/osmNight.jpg" },
        },
        {
            kind: "vector",
            id: "basemapDeColor",
            titleKey: "map.basemap.basemapDeColor",
            styleUrl: { provider: "basemapDe", path: "gdz_basemapde_vektor/styles/bm_web_col.json" },
            thumbnailUrl: { provider: "app", path: "thumbnails/basemapde-col.jpg" },
        },
        {
            kind: "vector",
            id: "basemapDeGray",
            titleKey: "map.basemap.basemapDeGray",
            styleUrl: { provider: "basemapDe", path: "gdz_basemapde_vektor/styles/bm_web_gry.json" },
            thumbnailUrl: { provider: "app", path: "thumbnails/basemapde-gry.jpg" },
        },
        {
            kind: "vector",
            id: "basemapDeRelief",
            titleKey: "map.basemap.basemapDeRelief",
            styleUrl: { provider: "basemapDe", path: "gdz_basemapde_vektor/styles/bm_web_top.json" },
            thumbnailUrl: { provider: "app", path: "thumbnails/basemapde-top.jpg" },
        },
        {
            kind: "vector",
            id: "openFreeMapLiberty",
            titleKey: "map.basemap.openFreeMapLiberty",
            styleUrl: { provider: "openFreeMap", path: "styles/liberty" },
            thumbnailUrl: { provider: "app", path: "thumbnails/openfreemap-liberty.jpg" },
        },
        {
            kind: "vector",
            id: "openFreeMapPositron",
            titleKey: "map.basemap.openFreeMapPositron",
            styleUrl: { provider: "openFreeMap", path: "styles/positron" },
            thumbnailUrl: { provider: "app", path: "thumbnails/openfreemap-positron.jpg" },
        },
        {
            kind: "vector",
            id: "openFreeMapDark",
            titleKey: "map.basemap.openFreeMapDark",
            styleUrl: { provider: "openFreeMap", path: "styles/dark" },
            thumbnailUrl: { provider: "app", path: "thumbnails/openfreemap-dark.jpg" },
        },
    ],
    terrain: {
        exaggeration: 1,
        // basemap.de 3D Gelände (DGM5). Beta service: its license allows use for testing only.
        dem: {
            kind: "tilejson",
            url: { provider: "basemapDe", path: "gdz_basemapde_3d_gelaende/dgm5_3857_rgb.json" },
            encoding: "mapbox",
            tileSize: 512,
            // The TileJSON states no zoom range; tiles exist for zoom 5 to 15 only.
            minzoom: 5,
            maxzoom: 15,
            attribution: BASEMAP_DE_ATTRIBUTION,
        },
        // basemap.de Web Raster Hillshade. Its WMTS grid starts at zoom 5, which `{z}` cannot address, so use the WMS.
        hillshade: {
            kind: "tiles",
            tiles: [{
                provider: "basemapDe",
                path: "wms_basemapde_schummerung?service=WMS&version=1.3.0&request=GetMap&layers=de_basemapde_web_raster_hillshade&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256&format=image/png&transparent=true",
            }],
            tileSize: 256,
            attribution: BASEMAP_DE_ATTRIBUTION,
        },
    },
} satisfies MapConfiguration;

/** Names of the configuration values the providers of a map configuration read. */
export function mapConfigurationVariables(configuration: MapConfiguration): string[] {
    return Object.values(configuration.providers)
        .flatMap((provider) => [provider.baseUrl, provider.apiKey])
        .flatMap((value) => value !== undefined && "environmentVariable" in value ? [value.environmentVariable] : []);
}

export function resolveMapConfiguration(
    configuration: MapConfiguration,
    environment: Record<string, string | undefined>,
    translate: Translate
): ResolvedMapConfiguration {
    // A basemap whose provider is missing a required environment value is
    // dropped from the list instead of failing map setup for every basemap.
    const basemaps = configuration.basemaps.flatMap((definition): BasemapOption[] => {
        try {
            return [resolveBasemapDefinition(definition, configuration.providers, environment, translate)];
        } catch (err) {
            reportDeveloperError(`Skipping basemap "${definition.id}"`, err);
            return [];
        }
    });

    if (basemaps.length === 0) {
        throw new Error("No basemaps could be configured");
    }

    const initialBasemapId = basemaps.some(({ id }) => id === configuration.initialBasemapId)
        ? configuration.initialBasemapId
        : basemaps[0].id;
    if (initialBasemapId !== configuration.initialBasemapId) {
        reportDeveloperError(
            `Falling back to basemap "${initialBasemapId}"`,
            new Error(`Initial basemap "${configuration.initialBasemapId}" is not configured`)
        );
    }

    return {
        initialBasemapId,
        basemaps,
        terrain: resolveTerrain(configuration, environment),
    };
}

function resolveTerrain(
    configuration: MapConfiguration,
    environment: Record<string, string | undefined>
): ResolvedMapConfiguration["terrain"] {
    try {
        return {
            exaggeration: configuration.terrain.exaggeration ?? 1,
            demSource: {
                type: "raster-dem",
                ...resolveTerrainSource(configuration.terrain.dem, configuration, environment),
                ...(configuration.terrain.dem.encoding === undefined
                    ? {}
                    : { encoding: configuration.terrain.dem.encoding }),
            },
            hillshadeSource: {
                type: "raster",
                ...resolveTerrainSource(configuration.terrain.hillshade, configuration, environment),
            },
        };
    } catch (err) {
        // Like a basemap with a missing key, terrain is turned off rather than failing map setup.
        reportDeveloperError("Disabling terrain", err);
        return undefined;
    }
}

function resolveBasemapDefinition(
    definition: BasemapDefinition,
    providers: Record<string, BasemapProviderDefinition>,
    environment: Record<string, string | undefined>,
    translate: Translate
): BasemapOption {
    const base = {
        id: definition.id,
        title: translate(definition.titleKey),
        thumbnailUrl: definition.thumbnailUrl === undefined
            ? undefined
            : resolveBasemapUrl(definition.thumbnailUrl, providers, environment),
    };

    if (definition.kind === "vector") {
        return {
            ...base,
            kind: "vector",
            styleUrl: resolveBasemapUrl(definition.styleUrl, providers, environment),
            fontStackOverride: definition.fontStackOverride ?? DEFAULT_BASEMAP_FONT_STACK,
        };
    }

    return {
        ...base,
        kind: "raster",
        source: {
            type: "raster",
            tiles: definition.tiles.map((url) => resolveBasemapUrl(url, providers, environment)),
            tileSize: definition.tileSize,
        },
    };
}

function resolveTerrainSource(
    definition: TerrainSourceDefinition,
    configuration: MapConfiguration,
    environment: Record<string, string | undefined>
): Omit<RasterSourceSpecification, "type"> {
    const endpoint = definition.kind === "tilejson"
        ? {
            url: resolveBasemapUrl(
                definition.url,
                configuration.providers,
                environment
            ),
        }
        : {
            tiles: definition.tiles.map((tile) => resolveBasemapUrl(
                tile,
                configuration.providers,
                environment
            )),
        };
    return {
        ...endpoint,
        ...(definition.tileSize === undefined ? {} : { tileSize: definition.tileSize }),
        ...(definition.minzoom === undefined ? {} : { minzoom: definition.minzoom }),
        ...(definition.maxzoom === undefined ? {} : { maxzoom: definition.maxzoom }),
        ...(definition.attribution === undefined ? {} : { attribution: definition.attribution }),
    };
}

export function resolveMapProviderUrl(
    configuration: MapConfiguration,
    provider: string,
    path: string,
    environment: Record<string, string | undefined>
): string {
    return resolveBasemapUrl({ provider, path }, configuration.providers, environment);
}

function resolveBasemapUrl(
    definition: BasemapUrlDefinition,
    providers: Record<string, BasemapProviderDefinition>,
    environment: Record<string, string | undefined>
): string {
    const provider = providers[definition.provider];
    if (provider === undefined) {
        throw new Error(`Unknown basemap provider "${definition.provider}"`);
    }
    const baseUrl = resolveConfigurationValue(provider.baseUrl, environment);
    const resolvedUrl = `${baseUrl.replace(/\/+$/, "")}/${definition.path.replace(/^\/+/, "")}`;
    if (provider.apiKey === undefined) return resolvedUrl;

    const apiKey = resolveConfigurationValue(provider.apiKey, environment);
    const separator = resolvedUrl.includes("?") ? "&" : "?";
    return `${resolvedUrl}${separator}${provider.apiKeyQueryParameter ?? "key"}=${encodeURIComponent(apiKey)}`;
}

function resolveConfigurationValue(
    definition: ConfigurationValue,
    environment: Record<string, string | undefined>
): string {
    if ("value" in definition) return definition.value;
    const value = environment[definition.environmentVariable]?.trim();
    if (value === undefined || value.length === 0) {
        throw new Error(
            `Missing basemap environment variable "${definition.environmentVariable}"`
        );
    }
    return value;
}
