import bbox from "@turf/bbox";
import type { SimulationRunDetail, SimulationVectorLayerOutput } from "@store/geosimulation";
import { isVectorLayerOutput } from "@store/geosimulation";
import { addSimulationOutputLayer, buildSimulationSource, buildSimulationStyleLayers, simulationSourceId } from "./geosimulationLayers";
import type { Bbox } from "./featureEdits";
import type { PendingChange } from "./xmcRun";

/** Layers of the baseline run (step 4 and 5) and of the run with changes (step 6 and 7), in drawing order. */
export const BASELINE_ROLES = ["bike_flow", "pois", "avoided_streets"];
export const CHANGE_ROLES = ["flow_change", "avoided_streets_change"];
export const CHANGE_SHOWN = ["avoided_streets_change"];

export const outputOf = (run: SimulationRunDetail, role: string): SimulationVectorLayerOutput | undefined =>
    run.outputs.filter(isVectorLayerOutput).find((output) => output.role === role);

/** Add the run's layers of `roles` in that order, the last one on top. */
export function showRunLayers(mapStore: Parameters<typeof addSimulationOutputLayer>[0], run: SimulationRunDetail, roles: string[]): void {
    roles.forEach((role) => {
        const output = outputOf(run, role);
        if (output !== undefined) addSimulationOutputLayer(mapStore, run, output);
    });
}

/** Where an output's street lines are on the map: its source, tile layer and first style layer. */
export function streetLayer(run: SimulationRunDetail, role: string): { sourceId: string; sourceLayer: string; layerId: string } | undefined {
    const output = outputOf(run, role);
    if (output === undefined) return undefined;
    const sourceId = simulationSourceId(run.id, output.id);
    return { sourceId, sourceLayer: output.source_layer, layerId: buildSimulationStyleLayers(output, sourceId)[0]?.id as string };
}

/** An avoided street as the tiles carry it. */
export interface AvoidedStreet {
    id: string;
    name: string;
    reason: string;
    tripsLost: number;
    avoidedBy: string;
    oberflaeche: string | null;
    breite: number | null;
    infrastructure_type: string | null;
    bbox: Bbox;
}

function streetOf(feature: { properties: Record<string, unknown> | null; geometry: GeoJSON.Geometry }): AvoidedStreet | undefined {
    const p = feature.properties ?? {};
    if (typeof p.gml_id !== "string") return undefined;
    return {
        id: p.gml_id, name: typeof p.street_name === "string" ? p.street_name : "", reason: typeof p.reason === "string" ? p.reason : "", tripsLost: Number(p.trips_lost ?? 0),
        avoidedBy: typeof p.avoided_by === "string" ? p.avoided_by : "", oberflaeche: typeof p.oberflaeche === "string" ? p.oberflaeche : null, breite: typeof p.breite === "number" ? p.breite : null, infrastructure_type: typeof p.infrastructure_type === "string" ? p.infrastructure_type : null,
        bbox: bbox(feature as GeoJSON.Feature) as Bbox,
    };
}

/**
 * The avoided streets in the loaded tiles, most trips lost first. A street cut by a tile edge comes as several pieces: one is kept.
 * shortcut: only streets in view are listed, upgrade with a street table output of the runner for the whole area.
 */
export function listStreets(map: any, layer: { sourceId: string; sourceLayer: string }, limit = 15): AvoidedStreet[] {
    if (map.getSource(layer.sourceId) === undefined) return [];
    const streets = new Map<string, AvoidedStreet>();
    (map.querySourceFeatures(layer.sourceId, { sourceLayer: layer.sourceLayer }) as any[]).forEach((feature) => {
        const street = streetOf(feature);
        if (street !== undefined && !streets.has(street.id)) streets.set(street.id, street);
    });
    return [...streets.values()].sort((a, b) => b.tripsLost - a.tripsLost).slice(0, limit);
}

/** A click on an avoided street (within a few pixels of the thin line) calls `onPick`; the pointer shows where one can be picked. Returns the detach function. */
export function attachStreetPick(map: any, layerId: string, onPick: (street: AvoidedStreet) => void): () => void {
    const at = (point: { x: number; y: number }): AvoidedStreet | undefined => {
        if (map.getLayer(layerId) === undefined) return undefined;
        const found = map.queryRenderedFeatures([[point.x - 6, point.y - 6], [point.x + 6, point.y + 6]], { layers: [layerId] }) as any[];
        return found.map(streetOf).find((street) => street !== undefined);
    };
    const click = (event: any): void => {
        const street = at(event.point);
        if (street !== undefined) onPick(street);
    };
    const move = (event: any): void => { map.getCanvas().style.cursor = at(event.point) === undefined ? "" : "pointer"; };
    map.on("click", click);
    map.on("mousemove", move);
    return () => {
        map.off("click", click);
        map.off("mousemove", move);
        map.getCanvas().style.cursor = "";
    };
}

const EDITS_ID = "xmc-edited-streets";

/** Outline the streets `ids` of the run's `role` layer in dark under the layer's own colour; no ids (or no layer) removes the outline. */
export function outlineStreets(map: any, run: SimulationRunDetail | undefined, role: string, ids: string[]): void {
    if (map.getLayer(EDITS_ID) !== undefined) map.removeLayer(EDITS_ID);
    if (map.getSource(EDITS_ID) !== undefined) map.removeSource(EDITS_ID);
    const output = run === undefined ? undefined : outputOf(run, role);
    if (run === undefined || output === undefined || ids.length === 0) return;
    // Its own source: a layer on the output's source would block removing that source with the layer.
    map.addSource(EDITS_ID, buildSimulationSource(output));
    const before = streetLayer(run, role)?.layerId;
    map.addLayer({
        id: EDITS_ID, type: "line", source: EDITS_ID, "source-layer": output.source_layer,
        filter: ["in", ["get", "gml_id"], ["literal", ids]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#111827", "line-width": 8, "line-opacity": 0.85 },
    }, before !== undefined && map.getLayer(before) !== undefined ? before : undefined);
}

/** The ids the outline marks: the pending changes while fixing, the run's own edits once it ran. */
export function editedIds(pending: PendingChange[], rerun: SimulationRunDetail | undefined, showRerun: boolean): string[] {
    if (!showRerun) return pending.map((change) => change.id);
    const edits = rerun?.parameters.network_edits as { updated?: Array<{ id: unknown }> } | undefined;
    return (edits?.updated ?? []).map((item) => String(item.id));
}
