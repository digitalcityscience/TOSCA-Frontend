/**
 * Run forms generated from a simulation model's `parameter_schema` (JSON Schema,
 * draft 2020-12) and TOSCA simulation profile 1. A field's widget is chosen by
 * `x-ui.widget`, then `format`, then `enum`, then `type`. Properties no widget
 * fits are not shown; the backend fills them from `default_parameters`.
 * The backend validates again and answers with `"path: message"` errors.
 */
import { type AreaGeometry, areaKm2, bboxAreaKm2, bboxContains, bboxPolygon, bboxWithin, changeSetSize, insideArea, isValidBbox, type Bbox, type Position } from "./featureEdits";

export type ParameterFieldKind =
    | "integer" | "number" | "enum" | "boolean" | "date" | "text"
    | "date-time" | "list" | "geometry" | "feature-collection" | "bbox" | "feature-select" | "feature-edits" | "number-map";
export type ParameterValue = string | number | boolean | null | Array<string | number> | Record<string, unknown>;

/** `x-ui` of an input's schema (profile 1); every key is optional. */
export interface ParameterUi {
    widget?: string;
    group?: string;
    unit?: string;
    geometryTypes?: string[];
    layer?: string;
    maxItems?: number;
    maxEdits?: number;
    maxAreaKm2?: number;
    minZoom?: number;
    /** `study-area`: the area that is simulated (addendum "data needs"); other roles are ignored. */
    role?: string;
}

export interface ParameterField {
    name: string;
    title: string;
    description: string;
    kind: ParameterFieldKind;
    minimum?: number;
    maximum?: number;
    options?: Array<string | number | boolean>;
    required: boolean;
    group?: string;
    unit?: string;
    /** `list`: type of free-text items (`string`, `integer`, `number`). */
    itemType?: string;
    /** `geometry` / `feature-collection`: allowed GeoJSON geometry types (empty: any). */
    geometryTypes?: string[];
    /** `feature-select` / `feature-edits`: reference layer id and limits (profile defaults applied). */
    layer?: string;
    maxItems?: number;
    maxEdits?: number;
    maxAreaKm2?: number;
    minZoom?: number;
    /** The study area (a `bbox` or polygon `geometry` input); shown first. */
    role?: "study-area";
    /** `number-map`: the named numbers, and the schema default the form offers when the user chooses to set them. */
    entries?: Array<{ key: string; title: string; minimum?: number }>;
    default?: Record<string, number>;
}

export type ParameterProblem =
    | { code: "required" }
    | { code: "number" }
    | { code: "integer" }
    | { code: "minimum"; limit: number }
    | { code: "maximum"; limit: number }
    | { code: "option" }
    | { code: "date" }
    | { code: "dateTime" }
    | { code: "geometry" }
    | { code: "bbox" }
    | { code: "maxItems"; limit: number }
    | { code: "changeSet" }
    | { code: "areaTooLarge"; limit: number }
    | { code: "outsideBounds" }
    | { code: "maxEdits"; limit: number }
    | { code: "editProperties" }
    | { code: "geometryType" }
    | { code: "outsideArea" }
    | { code: "outsideStudyArea" };

interface PropertySchema {
    type?: string | string[];
    enum?: Array<string | number | boolean>;
    title?: string;
    description?: string;
    minimum?: number;
    maximum?: number;
    format?: string;
    items?: PropertySchema;
    properties?: Record<string, PropertySchema>;
    default?: unknown;
    "x-ui"?: ParameterUi;
}

/** What `feature-edits` validation needs of the reference layer. */
export interface EditableLayer {
    geometryType: string;
    editable?: { properties?: Record<string, unknown> };
    bounds?: Bbox | null;
}

/** Profile 1 defaults; `maxEdits` is also the hard cap. */
export const PROFILE_LIMITS = { maxItems: 100, maxEdits: 500, maxAreaKm2: 4, minZoom: 15 };

const WIDGET_KINDS: Record<string, ParameterFieldKind> = {
    number: "number", integer: "integer", text: "text", date: "date", select: "enum", switch: "boolean",
    "date-time": "date-time", list: "list", geometry: "geometry", "feature-collection": "feature-collection",
    bbox: "bbox", "feature-select": "feature-select", "feature-edits": "feature-edits",
};
const FORMAT_KINDS: Record<string, ParameterFieldKind> = {
    date: "date", "date-time": "date-time", "geojson-geometry": "geometry",
    "geojson-feature-collection": "feature-collection", "ogc-bbox": "bbox",
};
const SCALAR_TYPES = ["string", "integer", "number"];

function humanize(name: string): string {
    const words = name.replaceAll("_", " ").trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
}

function typeOf(property: PropertySchema): string | undefined {
    return Array.isArray(property.type) ? property.type.find((item) => item !== "null") : property.type;
}

/** The widget of an input: `x-ui.widget`, then `format`, then `enum`, then `type`. */
export function kindOf(property: PropertySchema): ParameterFieldKind | undefined {
    const widget = property["x-ui"]?.widget;
    if (widget !== undefined && widget in WIDGET_KINDS) return WIDGET_KINDS[widget];
    if (property.format !== undefined && property.format in FORMAT_KINDS) return FORMAT_KINDS[property.format];
    if (Array.isArray(property.enum)) return "enum";
    const type = typeOf(property);
    if (type === "integer") return "integer";
    if (type === "number") return "number";
    if (type === "boolean") return "boolean";
    if (type === "string") return "text";
    // An object of named numbers (cyclists per bike type): shown as a switch and one number per name.
    if (type === "object" && property.properties !== undefined && Object.values(property.properties).every((entry) => ["integer", "number"].includes(typeOf(entry) ?? ""))) return "number-map";
    if (type === "array" && property.items !== undefined) {
        if (Array.isArray(property.items.enum) || SCALAR_TYPES.includes(typeOf(property.items) ?? "")) return "list";
    }
    return undefined;
}

/** Profile keys of a field, only those that apply (fields without `x-ui` stay as they were). */
function profileKeys(kind: ParameterFieldKind, property: PropertySchema): Partial<ParameterField> {
    const ui = property["x-ui"] ?? {};
    const keys: Partial<ParameterField> = {};
    if (typeof ui.group === "string") keys.group = ui.group;
    if (typeof ui.unit === "string") keys.unit = ui.unit;
    if (kind === "list") {
        if (Array.isArray(property.items?.enum)) keys.options = property.items.enum;
        else keys.itemType = typeOf(property.items ?? {}) ?? "string";
    }
    if (kind === "geometry" || kind === "feature-collection") keys.geometryTypes = Array.isArray(ui.geometryTypes) ? ui.geometryTypes : [];
    if (kind === "feature-select" || kind === "feature-edits") {
        keys.layer = ui.layer ?? "";
        keys.minZoom = ui.minZoom ?? PROFILE_LIMITS.minZoom;
    }
    if (kind === "number-map") {
        keys.entries = Object.entries(property.properties ?? {}).map(([key, entry]) => ({ key, title: entry.title ?? humanize(key), ...(typeof entry.minimum === "number" ? { minimum: entry.minimum } : {}) }));
        if (isRecord(property.default)) keys.default = property.default as Record<string, number>;
    }
    if (kind === "feature-select") keys.maxItems = ui.maxItems ?? PROFILE_LIMITS.maxItems;
    if (ui.role === "study-area" && (kind === "bbox" || kind === "geometry")) {
        keys.role = "study-area";
        if (typeof ui.maxAreaKm2 === "number") keys.maxAreaKm2 = ui.maxAreaKm2;
        if (kind === "geometry" && keys.geometryTypes?.length === 0) keys.geometryTypes = ["Polygon", "MultiPolygon"];
    }
    if (kind === "feature-edits") {
        keys.maxEdits = Math.min(ui.maxEdits ?? PROFILE_LIMITS.maxEdits, PROFILE_LIMITS.maxEdits);
        keys.maxAreaKm2 = ui.maxAreaKm2 ?? PROFILE_LIMITS.maxAreaKm2;
    }
    return keys;
}

/**
 * Property names in form order: the schema's `x-order` list when present (the
 * backend stores schemas as Postgres jsonb, which does not keep key order),
 * then any remaining properties.
 */
function propertyOrder(schema: Record<string, unknown>, properties: Record<string, PropertySchema>): string[] {
    const listed = Array.isArray(schema["x-order"])
        ? (schema["x-order"] as unknown[]).filter((name): name is string => typeof name === "string" && name in properties)
        : [];
    return [...listed, ...Object.keys(properties).filter((name) => !listed.includes(name))];
}

/** Form fields in the schema's form order. */
export function parameterFields(schema: Record<string, unknown> | null | undefined): ParameterField[] {
    const properties = (schema?.properties ?? {}) as Record<string, PropertySchema>;
    const required = new Set(Array.isArray(schema?.required) ? (schema.required as string[]) : []);
    const fields: ParameterField[] = [];
    for (const name of propertyOrder(schema ?? {}, properties)) {
        const property = properties[name];
        const kind = kindOf(property ?? {});
        if (kind === undefined) continue;
        fields.push({
            name,
            title: property.title ?? humanize(name),
            description: property.description ?? "",
            kind,
            ...(typeof property.minimum === "number" ? { minimum: property.minimum } : {}),
            ...(typeof property.maximum === "number" ? { maximum: property.maximum } : {}),
            ...(kind === "enum" ? { options: property.enum } : {}),
            required: required.has(name),
            ...profileKeys(kind, property),
        });
    }
    // The study area comes first (the sort is stable).
    return fields.sort((a, b) => Number(b.role === "study-area") - Number(a.role === "study-area"));
}

/** The study area as a polygon, when the form has one and it is filled in validly. */
export function studyAreaOf(fields: ParameterField[], values: Record<string, ParameterValue>): AreaGeometry | undefined {
    const field = fields.find((item) => item.role === "study-area");
    const value = field === undefined ? undefined : values[field.name];
    if (!isRecord(value)) return undefined;
    if (field?.kind === "bbox") return isValidBbox(value.bbox) ? bboxPolygon(value.bbox) : undefined;
    return (value.type === "Polygon" || value.type === "MultiPolygon") && Array.isArray(value.coordinates) ? value as unknown as AreaGeometry : undefined;
}

/** Fields by `group`, groups in order of their first field (ungrouped fields form the group `""`). */
export function fieldGroups(fields: ParameterField[]): Array<{ group: string; fields: ParameterField[] }> {
    const groups = new Map<string, ParameterField[]>();
    for (const field of fields) groups.set(field.group ?? "", [...(groups.get(field.group ?? "") ?? []), field]);
    return [...groups].map(([group, members]) => ({ group, fields: members }));
}

/** Start values: the model's defaults, else empty (booleans false; a `number-map` is unset). */
export function initialParameterValues(
    fields: ParameterField[],
    defaults: Record<string, unknown> | null | undefined
): Record<string, ParameterValue> {
    return Object.fromEntries(fields.map((field) => {
        // A number-map left unset is not sent: its default would override the total it complements (`bike_counts` over `agents`).
        if (field.kind === "number-map") return [field.name, null];
        const value = defaults?.[field.name];
        if (value !== undefined) return [field.name, value as ParameterValue];
        return [field.name, field.kind === "boolean" ? false : null];
    }));
}

const RFC3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/i;
const DRAWN_TYPES = ["Point", "LineString", "Polygon", "MultiPoint", "MultiLineString", "MultiPolygon"];

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEmpty(value: unknown): boolean {
    return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
}

function isGeometry(value: unknown, allowed: string[] | undefined): boolean {
    return isRecord(value) && typeof value.type === "string" && DRAWN_TYPES.includes(value.type)
        && Array.isArray(value.coordinates) && (allowed === undefined || allowed.length === 0 || allowed.includes(value.type));
}

function positionsOf(coordinates: unknown): Position[] {
    if (!Array.isArray(coordinates)) return [];
    if (typeof coordinates[0] === "number") return [coordinates as Position];
    return coordinates.flatMap(positionsOf);
}

/** Problems of one value; `undefined` when it is fine. */
function problemOf(field: ParameterField, value: ParameterValue, layers: Record<string, EditableLayer>, study?: AreaGeometry): ParameterProblem | undefined {
    const problem = kindProblem(field, value, layers, study);
    if (problem !== undefined || field.role !== "study-area" || field.maxAreaKm2 === undefined || study === undefined) return problem;
    return areaKm2(study) > field.maxAreaKm2 ? { code: "areaTooLarge", limit: field.maxAreaKm2 } : undefined;
}

function kindProblem(field: ParameterField, value: ParameterValue, layers: Record<string, EditableLayer>, study?: AreaGeometry): ParameterProblem | undefined {
    switch (field.kind) {
        case "integer":
        case "number":
            if (typeof value !== "number" || !Number.isFinite(value)) return { code: "number" };
            if (field.kind === "integer" && !Number.isInteger(value)) return { code: "integer" };
            if (field.minimum !== undefined && value < field.minimum) return { code: "minimum", limit: field.minimum };
            if (field.maximum !== undefined && value > field.maximum) return { code: "maximum", limit: field.maximum };
            return undefined;
        case "enum":
            return (field.options ?? []).includes(value as string | number | boolean) ? undefined : { code: "option" };
        case "date":
            return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? undefined : { code: "date" };
        case "date-time":
            return typeof value === "string" && RFC3339.test(value) && !Number.isNaN(Date.parse(value)) ? undefined : { code: "dateTime" };
        case "list":
            if (!Array.isArray(value)) return { code: "option" };
            if (field.options !== undefined) return value.every((item) => field.options?.includes(item)) ? undefined : { code: "option" };
            if (field.itemType === "integer" && !value.every(Number.isInteger)) return { code: "integer" };
            if (field.itemType === "number" && !value.every((item) => typeof item === "number" && Number.isFinite(item))) return { code: "number" };
            return undefined;
        case "geometry":
            return isGeometry(value, field.geometryTypes) ? undefined : { code: "geometry" };
        case "feature-collection":
            return isRecord(value) && value.type === "FeatureCollection" && Array.isArray(value.features)
                && value.features.every((feature) => isRecord(feature) && feature.type === "Feature" && isGeometry(feature.geometry, field.geometryTypes))
                ? undefined : { code: "geometry" };
        case "bbox":
            return isRecord(value) && isValidBbox(value.bbox) ? undefined : { code: "bbox" };
        case "feature-select": {
            if (!Array.isArray(value)) return { code: "option" };
            const limit = field.maxItems ?? PROFILE_LIMITS.maxItems;
            return value.length > limit ? { code: "maxItems", limit } : undefined;
        }
        case "number-map":
            return isRecord(value) && Object.values(value).every((item) => typeof item === "number" && Number.isFinite(item) && item >= 0) ? undefined : { code: "number" };
        case "feature-edits":
            return changeSetProblem(field, value, layers[field.layer ?? ""], study);
        default:
            return undefined;
    }
}

/**
 * What TOSCA validates of a change set (spec section 1): shape; the area is a
 * valid box no larger than `maxAreaKm2` and inside the layer's bounds when
 * known and inside the study area; at most `maxEdits` edits; properties against the layer's
 * `editable.properties`; created geometries of the layer's type inside the area.
 */
export function changeSetProblem(field: ParameterField, value: unknown, layer: EditableLayer | undefined, study?: AreaGeometry): ParameterProblem | undefined {
    if (!isRecord(value) || !Array.isArray(value.deleted) || !Array.isArray(value.updated) || !Array.isArray(value.created)) return { code: "changeSet" };
    if (!value.deleted.every((id) => typeof id === "string" || typeof id === "number")) return { code: "changeSet" };
    if (!value.updated.every((item) => isRecord(item) && (typeof item.id === "string" || typeof item.id === "number") && isRecord(item.properties))) return { code: "changeSet" };
    if (!value.created.every((item) => isRecord(item) && item.type === "Feature" && isRecord(item.geometry) && isRecord(item.properties ?? {}))) return { code: "changeSet" };
    if (!isValidBbox(value.area)) return { code: "bbox" };
    const area = value.area;
    const maxAreaKm2 = field.maxAreaKm2 ?? PROFILE_LIMITS.maxAreaKm2;
    if (bboxAreaKm2(area) > maxAreaKm2) return { code: "areaTooLarge", limit: maxAreaKm2 };
    if (layer?.bounds && !bboxWithin(area, layer.bounds)) return { code: "outsideBounds" };
    if (study !== undefined && !insideArea(bboxPolygon(area), study)) return { code: "outsideStudyArea" };
    const maxEdits = field.maxEdits ?? PROFILE_LIMITS.maxEdits;
    if (changeSetSize(value as { deleted: unknown[]; updated: unknown[]; created: unknown[] }) > maxEdits) return { code: "maxEdits", limit: maxEdits };
    const propertySchema = layer?.editable?.properties;
    const created = value.created as Array<{ geometry: { type?: unknown; coordinates?: unknown }; properties?: Record<string, unknown> }>;
    const updated = value.updated as Array<{ properties: Record<string, unknown> }>;
    if (propertySchema !== undefined) {
        // Updates carry only the changed attributes, so `required` applies to created features only.
        const all = parameterFields(propertySchema);
        const partial = parameterFields({ ...propertySchema, required: [] });
        const known = new Set(all.map((item) => item.name));
        const bad = (fields: ParameterField[], properties: Record<string, unknown>): boolean =>
            Object.keys(properties).some((name) => !known.has(name))
            || Object.keys(validateParameterValues(fields.filter((item) => item.name in properties || item.required), properties as Record<string, ParameterValue>)).length > 0;
        if (updated.some((item) => bad(partial, item.properties)) || created.some((item) => bad(all, item.properties ?? {}))) return { code: "editProperties" };
    } else if (updated.length > 0) {
        return { code: "editProperties" };
    }
    if (layer !== undefined && created.some((item) => item.geometry.type !== layer.geometryType)) return { code: "geometryType" };
    if (created.some((item) => positionsOf(item.geometry.coordinates).some((point) => !bboxContains(area, point)))) return { code: "outsideArea" };
    return undefined;
}

/** Problems the form can show before submitting (the backend checks everything again). */
export function validateParameterValues(
    fields: ParameterField[],
    values: Record<string, ParameterValue>,
    layers: Record<string, EditableLayer> = {}
): Record<string, ParameterProblem> {
    const problems: Record<string, ParameterProblem> = {};
    const study = studyAreaOf(fields, values);
    for (const field of fields) {
        const value = values[field.name];
        if (isEmpty(value)) {
            if (field.required) problems[field.name] = { code: "required" };
            continue;
        }
        const problem = problemOf(field, value, layers, study);
        if (problem !== undefined) problems[field.name] = problem;
    }
    return problems;
}

/** The values to send: empty optional fields are left out so the backend applies its defaults. */
export function submittedParameters(values: Record<string, ParameterValue>): Record<string, ParameterValue> {
    return Object.fromEntries(Object.entries(values).filter(([, value]) => !isEmpty(value)));
}

/** Split backend messages (`"agents: 0 is less than the minimum of 1"`) by field. */
export function serverParameterErrors(
    errors: string[],
    fields: ParameterField[]
): { byField: Record<string, string>; other: string[] } {
    const names = new Set(fields.map((field) => field.name));
    const byField: Record<string, string> = {};
    const other: string[] = [];
    for (const error of errors) {
        const separator = error.indexOf(": ");
        const path = separator > 0 ? error.slice(0, separator) : "";
        const name = path.split(".")[0];
        if (!names.has(name)) {
            other.push(error);
            continue;
        }
        // Nested paths (`network_edits.updated.0.properties.x`) keep the part below the field.
        const message = path === name ? error.slice(separator + 2) : error.slice(name.length + 1);
        byField[name] = byField[name] === undefined ? message : `${byField[name]} ${message}`;
    }
    return { byField, other };
}
