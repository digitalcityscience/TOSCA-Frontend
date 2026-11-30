/**
 * Change sets for `feature-edits` inputs (TOSCA simulation profile 1): edits of
 * one reference layer inside an edit area, sent as
 * `{area, deleted, updated, created}`. The UI keeps an ordered list of edits so
 * each one can be undone; the change set is built from that list.
 */

import booleanWithin from "@turf/boolean-within";

export type Position = [number, number];
/** `[west, south, east, north]` in CRS84. */
export type Bbox = [number, number, number, number];
export type FeatureId = string | number;

export interface LineFeature {
    type: "Feature";
    geometry: { type: "LineString"; coordinates: Position[] };
    properties: Record<string, unknown>;
}

export interface ChangeSet {
    area: Bbox;
    deleted: FeatureId[];
    updated: Array<{ id: FeatureId; properties: Record<string, unknown> }>;
    created: LineFeature[];
}

/** One user action; `delete` may remove several features ("remove node"). */
export type FeatureEdit =
    | { kind: "delete"; ids: FeatureId[] }
    | { kind: "update"; id: FeatureId; properties: Record<string, unknown> }
    | { kind: "create"; feature: LineFeature };

const EARTH_RADIUS_KM = 6371.0088;

export function isValidBbox(value: unknown): value is Bbox {
    if (!Array.isArray(value) || value.length !== 4 || !value.every((n) => typeof n === "number" && Number.isFinite(n))) return false;
    const [west, south, east, north] = value as number[];
    return west >= -180 && east <= 180 && south >= -90 && north <= 90 && west < east && south < north;
}

/** Area of a lon/lat box on the sphere, in km². */
export function bboxAreaKm2([west, south, east, north]: Bbox): number {
    const rad = Math.PI / 180;
    return EARTH_RADIUS_KM ** 2 * (east - west) * rad * Math.abs(Math.sin(north * rad) - Math.sin(south * rad));
}

export function bboxContains([west, south, east, north]: Bbox, [x, y]: Position): boolean {
    return x >= west && x <= east && y >= south && y <= north;
}

/** A study area: a polygon (a drawn box becomes one). */
export type AreaGeometry = { type: "Polygon"; coordinates: Position[][] } | { type: "MultiPolygon"; coordinates: Position[][][] };

export function bboxPolygon([west, south, east, north]: Bbox): AreaGeometry {
    return { type: "Polygon", coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] };
}

/** Spherical area of a ring in km² (as `@turf/area`, which is not installed). */
function ringAreaKm2(ring: Position[]): number {
    const rad = Math.PI / 180;
    let sum = 0;
    for (let i = 0; i < ring.length - 1; i++) {
        const [x1, y1] = ring[i];
        const [x2, y2] = ring[i + 1];
        sum += (x2 - x1) * rad * (2 + Math.sin(y1 * rad) + Math.sin(y2 * rad));
    }
    return Math.abs(sum * EARTH_RADIUS_KM ** 2 / 2);
}

export function areaKm2(geometry: AreaGeometry): number {
    const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    return polygons.reduce((total, [outer, ...holes]) => total + ringAreaKm2(outer) - holes.reduce((sum, hole) => sum + ringAreaKm2(hole), 0), 0);
}

/** `inner` (a point or polygon) lies inside the study area. */
export function insideArea(inner: { type: string; coordinates: unknown }, area: AreaGeometry): boolean {
    return booleanWithin(inner as never, area as never);
}

/** `outer` contains all of `inner`. */
export function bboxWithin(inner: Bbox, outer: Bbox): boolean {
    return bboxContains(outer, [inner[0], inner[1]]) && bboxContains(outer, [inner[2], inner[3]]);
}

/** The change set of an edit list; later updates of one feature merge, a deleted feature drops its updates. */
export function buildChangeSet(area: Bbox, edits: FeatureEdit[]): ChangeSet {
    const deleted = new Set<FeatureId>();
    const updated = new Map<FeatureId, Record<string, unknown>>();
    const created: LineFeature[] = [];
    for (const edit of edits) {
        if (edit.kind === "delete") edit.ids.forEach((id) => deleted.add(id));
        else if (edit.kind === "update") updated.set(edit.id, { ...updated.get(edit.id), ...edit.properties });
        else created.push(edit.feature);
    }
    return {
        area,
        deleted: [...deleted],
        updated: [...updated].filter(([id]) => !deleted.has(id)).map(([id, properties]) => ({ id, properties })),
        created,
    };
}

export function changeSetSize(changeSet: { deleted: unknown[]; updated: unknown[]; created: unknown[] }): number {
    return changeSet.deleted.length + changeSet.updated.length + changeSet.created.length;
}

/** A tile piece of a line feature as MapLibre returns it (LineString or MultiLineString). */
export interface LinePiece {
    id: FeatureId;
    geometry: { type: string; coordinates: unknown };
}

function distance2(a: Position, b: Position): number {
    return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
}

/**
 * Start and end of each line feature. Vector tiles clip lines at tile edges,
 * so a feature can come as several pieces; its real ends are then taken as the
 * two piece ends farthest apart.
 * shortcut: wrong for strongly curved segments spanning tiles; upgrade by reading unclipped geometry from the backend.
 */
export function lineEnds(pieces: LinePiece[]): Map<FeatureId, [Position, Position]> {
    const candidates = new Map<FeatureId, Position[]>();
    for (const piece of pieces) {
        const parts = piece.geometry.type === "LineString"
            ? [piece.geometry.coordinates as Position[]]
            : piece.geometry.type === "MultiLineString" ? piece.geometry.coordinates as Position[][] : [];
        for (const part of parts) {
            if (part.length < 2) continue;
            const list = candidates.get(piece.id) ?? [];
            list.push(part[0], part[part.length - 1]);
            candidates.set(piece.id, list);
        }
    }
    const ends = new Map<FeatureId, [Position, Position]>();
    for (const [id, points] of candidates) {
        let best: [Position, Position] = [points[0], points[1]];
        for (let i = 0; i < points.length; i++) {
            for (let j = i + 1; j < points.length; j++) {
                if (distance2(points[i], points[j]) > distance2(...best)) best = [points[i], points[j]];
            }
        }
        ends.set(id, best);
    }
    return ends;
}

/** The end point closest to `target` (in screen pixels via `project`), within `tolerancePx`. */
export function nearestEnd(
    ends: Iterable<[Position, Position]>,
    target: { x: number; y: number },
    project: (position: Position) => { x: number; y: number },
    tolerancePx = 12
): Position | undefined {
    let best: Position | undefined;
    let bestDistance = tolerancePx ** 2;
    for (const pair of ends) {
        for (const point of pair) {
            const pixel = project(point);
            const d = (pixel.x - target.x) ** 2 + (pixel.y - target.y) ** 2;
            if (d <= bestDistance) {
                best = point;
                bestDistance = d;
            }
        }
    }
    return best;
}

/** Ids of the features that start or end at `node` ("remove node" deletes them). */
export function featuresEndingAt(ends: Map<FeatureId, [Position, Position]>, node: Position, epsilon = 1e-7): FeatureId[] {
    return [...ends].filter(([, pair]) => pair.some((point) => distance2(point, node) <= epsilon ** 2)).map(([id]) => id);
}

/** A new segment between two existing end points ("connect nodes"). */
export function connectingLine(from: Position, to: Position, properties: Record<string, unknown>): LineFeature {
    return { type: "Feature", geometry: { type: "LineString", coordinates: [from, to] }, properties };
}
