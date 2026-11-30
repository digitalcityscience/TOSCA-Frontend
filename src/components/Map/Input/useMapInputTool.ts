import { computed, onBeforeUnmount, ref, shallowRef, watch, type Ref } from "vue";
import type { GeoJSONSource, MapMouseEvent } from "maplibre-gl";
import { useMapStore } from "@store/map";
import { type DrawMode, useDrawStore } from "@store/draw";
import { type Feature } from "@helpers/geojson";
import { waitForMapStyle } from "@helpers/geosimulationLayers";

/**
 * Map tools of form inputs (draw a shape, click features). One tool is active
 * at a time across all inputs; it flags the draw store as used by an external
 * app, so the generic draw panel and attribute popups stay out of the way.
 */
const activeOwner = shallowRef<symbol>();
let stopActive: (() => void) | undefined;

export function useMapInputTool() {
    const owner = Symbol("map-input");
    const mapStore = useMapStore();
    const draw = useDrawStore();
    const active = computed(() => activeOwner.value === owner);
    const zoom = ref<number>(mapStore.map?.getZoom() ?? 0);
    const onZoom = (): void => { zoom.value = mapStore.map.getZoom(); };
    mapStore.map?.on("zoomend", onZoom);
    let cleanup: (() => void) | undefined;

    function begin(): void {
        stopActive?.();
        activeOwner.value = owner;
        stopActive = stop;
        draw.externalAppOnProgress = true;
        draw.editOnProgress = true;
    }

    function stop(): void {
        if (!active.value) return;
        cleanup?.();
        cleanup = undefined;
        activeOwner.value = undefined;
        stopActive = undefined;
        draw.externalAppOnProgress = false;
        draw.editOnProgress = false;
        draw.drawOnProgress = false;
    }

    /** Each map click goes to `onClick` until `stop()`. */
    function startClick(onClick: (event: MapMouseEvent) => void): void {
        const map = mapStore.map;
        if (map === undefined) return;
        begin();
        map.on("click", onClick);
        map.getCanvas().style.cursor = "crosshair";
        cleanup = () => {
            map.off("click", onClick);
            map.getCanvas().style.cursor = "";
        };
    }

    /** Draw with terra-draw; each finished shape goes to `onFinish` and is removed from the drawing. */
    function startDraw(mode: DrawMode, onFinish: (feature: Feature) => void): void {
        const terraDraw = draw.terraDraw;
        if (terraDraw === undefined) return;
        begin();
        draw.changeMode(mode);
        const finish = (id: string | number): void => {
            const feature = terraDraw.getSnapshot().find((item) => item.id === id);
            terraDraw.removeFeatures([id]);
            if (feature !== undefined) onFinish(feature as Feature);
        };
        terraDraw.on("finish", finish);
        cleanup = () => {
            terraDraw.off("finish", finish);
            draw.stopDrawMode();
        };
    }

    onBeforeUnmount(() => {
        stop();
        mapStore.map?.off("zoomend", onZoom);
    });
    return { active, zoom, startClick, startDraw, stop };
}

export interface OverlayFeature {
    type: "Feature";
    geometry: { type: string; coordinates: unknown };
    properties?: Record<string, unknown>;
}

/**
 * A GeoJSON overlay that shows an input's value (fill, line and point layers).
 * Features with `properties.state` `"removed"` are drawn red.
 */
export function useGeoJsonOverlay(features: Readonly<Ref<OverlayFeature[]>>): void {
    const mapStore = useMapStore();
    const id = `map-input:${Math.random().toString(36).slice(2)}`;
    const color = ["match", ["get", "state"], "removed", "#dc2626", "#2563eb"];
    const sync = (): void => {
        const map = mapStore.map;
        if (map === undefined) return;
        const data = { type: "FeatureCollection", features: features.value.map((feature) => ({ properties: {}, ...feature })) };
        const source = map.getSource(id) as GeoJSONSource | undefined;
        if (source !== undefined) {
            source.setData(data as never);
            return;
        }
        if (features.value.length === 0) return;
        if (!map.isStyleLoaded()) {
            void waitForMapStyle(map).then(sync);
            return;
        }
        map.addSource(id, { type: "geojson", data });
        map.addLayer({ id: `${id}:fill`, type: "fill", source: id, filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": color, "fill-opacity": 0.08 } });
        map.addLayer({ id: `${id}:line`, type: "line", source: id, filter: ["!=", ["geometry-type"], "Point"], paint: { "line-color": color, "line-width": 3 } });
        map.addLayer({ id: `${id}:point`, type: "circle", source: id, filter: ["==", ["geometry-type"], "Point"], paint: { "circle-color": color, "circle-radius": 5, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
    };
    watch(features, sync, { immediate: true, deep: true });
    onBeforeUnmount(() => {
        const map = mapStore.map;
        if (map?.getSource(id) === undefined) return;
        ["fill", "line", "point"].forEach((suffix) => map.removeLayer(`${id}:${suffix}`));
        map.removeSource(id);
    });
}

/** The reference layer as drawn on the map (see `addReferenceLayer`). */
export interface MapReferenceLayer {
    sourceId: string;
    sourceLayer: string;
    /** Rendered style layer ids, for `queryRenderedFeatures`. */
    layerIds: string[];
    idProperty: string;
    geometryType: string;
    /** Absent: select only. `properties`: JSON Schema of the editable attributes. */
    editable?: { create?: boolean; delete?: boolean; properties?: Record<string, unknown> };
    bounds?: [number, number, number, number] | null;
}

/** Highlight features of a reference layer by id (selected: blue, removed: red). */
export function useReferenceHighlight(layer: Readonly<Ref<MapReferenceLayer | undefined>>, ids: Readonly<Ref<Array<string | number>>>, state: "selected" | "removed"): void {
    const mapStore = useMapStore();
    const id = `map-input:${state}:${Math.random().toString(36).slice(2)}`;
    const sync = (): void => {
        const map = mapStore.map;
        const reference = layer.value;
        if (map === undefined || reference === undefined || map.getSource(reference.sourceId) === undefined) return;
        const filter = ["in", ["get", reference.idProperty], ["literal", ids.value]];
        if (map.getLayer(id) !== undefined) {
            map.setFilter(id, filter);
            return;
        }
        const color = state === "removed" ? "#dc2626" : "#2563eb";
        map.addLayer(reference.geometryType.endsWith("Point")
            ? { id, type: "circle", source: reference.sourceId, "source-layer": reference.sourceLayer, filter, paint: { "circle-color": color, "circle-radius": 6 } }
            : { id, type: "line", source: reference.sourceId, "source-layer": reference.sourceLayer, filter, paint: { "line-color": color, "line-width": 5, "line-opacity": 0.8, ...(state === "removed" ? { "line-dasharray": [1, 1] } : {}) } });
    };
    watch([layer, ids], sync, { immediate: true, deep: true });
    onBeforeUnmount(() => {
        if (mapStore.map?.getLayer(id) !== undefined) mapStore.map.removeLayer(id);
    });
}

export interface ReferenceFeature {
    id: string | number;
    properties: Record<string, unknown>;
    geometry: { type: string; coordinates: unknown };
}

/** Reference-layer features rendered around a pixel, or in the whole view (ids from `idProperty`). */
export function referenceFeatures(map: any, layer: MapReferenceLayer, point?: { x: number; y: number }, radiusPx = 6): ReferenceFeature[] {
    const box = point === undefined ? undefined : [[point.x - radiusPx, point.y - radiusPx], [point.x + radiusPx, point.y + radiusPx]];
    const layers = layer.layerIds.filter((id) => map.getLayer(id) !== undefined);
    if (layers.length === 0) return [];
    return (map.queryRenderedFeatures(box, { layers }) as Array<{ properties: Record<string, unknown>; geometry: ReferenceFeature["geometry"] }>)
        .map((feature) => ({ id: feature.properties[layer.idProperty] as string | number, properties: feature.properties, geometry: feature.geometry }))
        .filter((feature) => feature.id !== undefined && feature.id !== null);
}
