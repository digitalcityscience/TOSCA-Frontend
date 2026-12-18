import maplibre from "maplibre-gl";
import { useMapStore } from "@store/map";
import { addCatalogVectorLayer, loadCatalogLayerStyling, resolveCatalogLayer } from "./catalogLayerLoader";
import { bandFilters, XMC_PROVIDER_ID, XMC_WORKSPACE, type XmcIndex, type XmcRow } from "./xmc";

/**
 * Add an XmC catalog layer with its default band style (three band fills and an outline).
 * Returns the runtime id, or `undefined` when the catalog does not serve the layer.
 */
export async function addXmcLayer(layerName: string): Promise<string | undefined> {
    const resolved = await resolveCatalogLayer({ providerId: XMC_PROVIDER_ID, workspace: XMC_WORKSPACE, layerName });
    if (!resolved.ok || !("featureType" in resolved.detail)) return undefined;
    const styling = await loadCatalogLayerStyling(resolved.info, XMC_WORKSPACE, XMC_PROVIDER_ID, layerName);
    const { runtimeId } = await addCatalogVectorLayer({ detail: resolved.detail, workspace: XMC_WORKSPACE, styling });
    const mapStore = useMapStore();
    // The sidebar owns clicks on these layers; the generic attribute popup would cover its own.
    const record = mapStore.layersOnMap.find((layer) => layer.id === runtimeId);
    if (record !== undefined) record.attributePopupSuppressed = true;
    return runtimeId;
}

/** Low, moderate and good fills, then the outline. */
export function xmcStyleLayerIds(runtimeId: string): string[] {
    return [runtimeId, ...[1, 2, 3].map((index) => `${runtimeId}:style:${index}`)];
}

/**
 * Colour the layer by `column` with the bands of the definitions.
 * Style layers 0 to 2 are the low, moderate and good fills, 3 the outline (catalog band styles).
 */
export function colorXmcLayer(map: any, runtimeId: string, column: string, checked?: string[], scope?: XmcIndex[]): void {
    const filters = bandFilters(column, checked, scope);
    xmcStyleLayerIds(runtimeId).forEach((id, index) => {
        if (map.getLayer(id) !== undefined) map.setFilter(id, filters[index] ?? null);
    });
}

export function selectionLayerId(runtimeId: string): string {
    return `${runtimeId}:selection`;
}

/** Outline the selected units (`statgebiet` ids) with a thick line over the fills; no ids hides it. */
export function highlightXmcUnits(map: any, runtimeId: string, ids: string[]): void {
    const id = selectionLayerId(runtimeId);
    const base = map.getLayer(runtimeId);
    if (map.getLayer(id) === undefined) {
        if (base === undefined) return;
        map.addLayer({ id, type: "line", source: base.source, "source-layer": base.sourceLayer, paint: { "line-color": "#1d4ed8", "line-width": 3 } });
    }
    map.setFilter(id, ["in", ["to-string", ["get", "statgebiet"]], ["literal", ids]]);
}

export function removeXmcHighlight(map: any, runtimeId: string): void {
    if (map?.getLayer(selectionLayerId(runtimeId)) !== undefined) map.removeLayer(selectionLayerId(runtimeId));
}

/** Name and score under the pointer on the three fills, and a click callback. Returns a function that detaches both. */
export function attachXmcPointer(
    map: any,
    runtimeId: string,
    describe: (row: XmcRow) => string,
    onClick: (row: XmcRow) => void,
): () => void {
    const fills = xmcStyleLayerIds(runtimeId).slice(0, 3);
    const popup = new maplibre.Popup({ closeButton: false, closeOnClick: false, className: "xmc-hover" });
    const rowOf = (event: any): XmcRow | undefined => event.features?.[0]?.properties;
    const move = (event: any): void => {
        const row = rowOf(event);
        if (row === undefined) return;
        map.getCanvas().style.cursor = "pointer";
        popup.setLngLat(event.lngLat).setText(describe(row)).addTo(map);
    };
    const leave = (): void => {
        map.getCanvas().style.cursor = "";
        popup.remove();
    };
    const click = (event: any): void => {
        const row = rowOf(event);
        if (row !== undefined) onClick(row);
    };
    fills.forEach((id) => {
        map.on("mousemove", id, move);
        map.on("mouseleave", id, leave);
        map.on("click", id, click);
    });
    return () => {
        fills.forEach((id) => {
            map.off("mousemove", id, move);
            map.off("mouseleave", id, leave);
            map.off("click", id, click);
        });
        leave();
    };
}
