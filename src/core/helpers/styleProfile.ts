/**
 * TOSCA style profile 1: the `tosca:` keys in the `metadata` of a MapLibre
 * style document and of its layers. This is the only module that spells them.
 *
 * The backend warns about a style that breaks the profile but still serves it,
 * so every reader here returns undefined for a missing or malformed value.
 */
import type { LayerSpecification, StyleSpecification } from "maplibre-gl";

export const TOSCA_ATTRIBUTES = "tosca:attributes";
export const TOSCA_LEGEND_LABEL = "tosca:legend-label";
export const TOSCA_MEMBER_ID = "tosca:member-id";
export const TOSCA_STYLE_ID = "tosca:style-id";
export const TOSCA_SCENE_LAYER_ID = "tosca:scene-layer-id";
export const TOSCA_LAYER_ID = "tosca:layer-id";
export const TOSCA_ROLE = "tosca:role";

/** One popup attribute of a style: the feature property and its labels per language. */
export interface PopupAttributeDefinition {
    name: string;
    labels?: Record<string, string>;
    /** Optional local presentation metadata; absent preserves catalog popup behavior. */
    description?: Record<string, string>;
    nullLabel?: Record<string, string>;
}

/** `metadata` of a style document. Other keys pass through untouched. */
export interface ToscaStyleMetadata {
    [TOSCA_ATTRIBUTES]?: PopupAttributeDefinition[];
    [key: string]: unknown;
}

/** `metadata` of one style layer. Only `tosca:legend-label` is written by a style author. */
export interface ToscaLayerMetadata {
    [TOSCA_LEGEND_LABEL]?: string;
    [TOSCA_MEMBER_ID]?: string;
    [TOSCA_STYLE_ID]?: string;
    [TOSCA_SCENE_LAYER_ID]?: string;
    [TOSCA_LAYER_ID]?: string;
    [TOSCA_ROLE]?: "highlight";
    [key: string]: unknown;
}

/** A MapLibre layer with typed metadata. `source` is optional: a stored style may leave it out. */
export type ToscaStyleLayer = LayerSpecification extends infer Layer
    ? Layer extends unknown
        ? Omit<Layer, "metadata" | "source"> & { source?: string; metadata?: ToscaLayerMetadata }
        : never
    : never;

/** A MapLibre style document with typed metadata; only `version` and `layers` are required. */
export type ToscaStyle = Partial<Omit<StyleSpecification, "version" | "metadata" | "layers">> & {
    version: 8;
    metadata?: ToscaStyleMetadata;
    layers: ToscaStyleLayer[];
};

type WithMetadata = { metadata?: unknown } | null | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function metadataString(layer: WithMetadata, key: string): string | undefined {
    const metadata = layer?.metadata;
    const value = isRecord(metadata) ? metadata[key] : undefined;
    return typeof value === "string" ? value : undefined;
}

/** Id of the group member or scene layer a render layer belongs to. */
export function toscaMemberId(layer: WithMetadata): string | undefined {
    return metadataString(layer, TOSCA_MEMBER_ID);
}

/** Id of the style a render layer was copied from. */
export function toscaStyleId(layer: WithMetadata): string | undefined {
    return metadataString(layer, TOSCA_STYLE_ID);
}

export function toscaRole(layer: WithMetadata): "highlight" | undefined {
    return metadataString(layer, TOSCA_ROLE) === "highlight" ? "highlight" : undefined;
}

/** First non-empty of `tosca:legend-label`, `legend-label` and `title`, trimmed. */
export function toscaLegendLabel(layer: WithMetadata): string | undefined {
    for (const key of [TOSCA_LEGEND_LABEL, "legend-label", "title"]) {
        const value = metadataString(layer, key)?.trim();
        if (value !== undefined && value !== "") return value;
    }
    return undefined;
}

export function isAttributeList(value: unknown): value is PopupAttributeDefinition[] {
    return Array.isArray(value) && value.every((attribute: unknown) => isRecord(attribute) &&
        typeof attribute.name === "string" &&
        (attribute.labels === undefined || (isRecord(attribute.labels) &&
            Object.values(attribute.labels).every((label) => typeof label === "string"))));
}

/** `tosca:attributes` of a style document, or undefined when it is missing or malformed. */
export function toscaAttributes(style: unknown): PopupAttributeDefinition[] | undefined {
    const attributes = isRecord(style) && isRecord(style.metadata) ? style.metadata[TOSCA_ATTRIBUTES] : undefined;
    return isAttributeList(attributes) ? attributes : undefined;
}
