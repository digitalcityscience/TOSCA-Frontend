<template>
    <div class="grid gap-2">
        <div class="flex flex-wrap gap-2">
            <UButton
                v-for="mode in modes"
                :key="mode"
                size="sm"
                color="neutral"
                :variant="tool.active.value && drawing === mode ? 'solid' : 'outline'"
                :icon="MODE_ICONS[mode]"
                :label="t(`mapInput.draw.${mode}`)"
                :aria-pressed="tool.active.value && drawing === mode"
                @click="start(mode)"
            />
            <UButton v-if="tool.active.value" size="sm" color="neutral" variant="soft" icon="i-lucide-check" :label="t('mapInput.done')" @click="tool.stop()" />
            <UButton v-if="modelValue" size="sm" color="neutral" variant="ghost" icon="i-lucide-trash-2" :label="t('mapInput.clear')" @click="emit('update:modelValue', null)" />
        </div>
        <p class="text-xs text-muted" aria-live="polite">{{ summary }}</p>
        <p v-if="notice" class="text-xs text-warning" role="status">{{ notice }}</p>
    </div>
</template>

<script setup lang="ts">
/** Draw a GeoJSON geometry, a FeatureCollection, or an OGC bbox (`{bbox: [w, s, e, n]}`) on the map, in CRS84. */
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import bbox from "@turf/bbox";
import type { DrawMode } from "@store/draw";
import type { Feature } from "@helpers/geojson";
import type { ParameterValue } from "@helpers/simulationParameters";
import { type AreaGeometry, areaKm2, bboxPolygon, type Bbox } from "@helpers/featureEdits";
import { type OverlayFeature, useGeoJsonOverlay, useMapInputTool } from "./useMapInputTool";

type Geometry = { type: string; coordinates: unknown };

const props = withDefaults(defineProps<{
    modelValue: ParameterValue;
    kind: "geometry" | "feature-collection" | "bbox";
    /** Allowed geometry types (empty: any). */
    geometryTypes?: string[];
    /** Largest area of a drawn box or polygon (study areas). */
    maxAreaKm2?: number;
}>(), { geometryTypes: () => [], maxAreaKm2: undefined });
const emit = defineEmits<{ "update:modelValue": [value: ParameterValue] }>();
const { t } = useI18n();
const tool = useMapInputTool();
const drawing = ref<DrawMode>();
const notice = ref("");

const MODE_ICONS: Partial<Record<DrawMode, string>> = {
    point: "i-lucide-map-pin", linestring: "i-lucide-spline", polygon: "i-lucide-pentagon", rectangle: "i-lucide-square-dashed",
};
const MODE_OF_TYPE: Record<string, DrawMode> = {
    Point: "point", MultiPoint: "point", LineString: "linestring", MultiLineString: "linestring", Polygon: "polygon", MultiPolygon: "polygon",
};

const modes = computed<DrawMode[]>(() => {
    if (props.kind === "bbox") return ["rectangle"];
    const fromTypes = props.geometryTypes.map((type) => MODE_OF_TYPE[type]).filter((mode) => mode !== undefined);
    return fromTypes.length > 0 ? [...new Set(fromTypes)] : ["point", "linestring", "polygon"];
});

/** Drawn single geometries become their Multi type when only that is allowed. */
function allowed(geometry: Geometry): Geometry {
    const multi = `Multi${geometry.type}`;
    if (props.geometryTypes.length === 0 || props.geometryTypes.includes(geometry.type) || !props.geometryTypes.includes(multi)) return geometry;
    return { type: multi, coordinates: [geometry.coordinates] };
}

const features = computed<OverlayFeature[]>(() => {
    const value = props.modelValue as Record<string, unknown> | null;
    if (value === null || typeof value !== "object") return [];
    if (props.kind === "bbox" && Array.isArray(value.bbox)) {
        const [w, s, e, n] = value.bbox as number[];
        return [{ type: "Feature", geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } }];
    }
    if (props.kind === "feature-collection") return (value.features as OverlayFeature[] | undefined) ?? [];
    return [{ type: "Feature", geometry: value as unknown as Geometry }];
});
useGeoJsonOverlay(features);

const summary = computed(() => {
    const value = props.modelValue as Record<string, unknown> | null;
    if (value === null || typeof value !== "object") return t("mapInput.nothingDrawn");
    const area = drawnArea(value);
    if (area !== undefined && props.maxAreaKm2 !== undefined) return t("mapInput.edits.areaSize", { km2: areaKm2(area).toFixed(2), max: props.maxAreaKm2 });
    if (props.kind === "bbox") return (value.bbox as number[]).map((n) => n.toFixed(5)).join(", ");
    if (props.kind === "feature-collection") return t("mapInput.featureCount", { count: features.value.length }, features.value.length);
    return String(value.type);
});

/** The value as a polygon, for the area limit (boxes and polygons only). */
function drawnArea(value: Record<string, unknown>): AreaGeometry | undefined {
    if (Array.isArray(value.bbox)) return bboxPolygon(value.bbox as Bbox);
    return value.type === "Polygon" || value.type === "MultiPolygon" ? value as unknown as AreaGeometry : undefined;
}

/** A drawn shape larger than `maxAreaKm2` is refused, like the edit area of `feature-edits`. */
function tooLarge(value: Record<string, unknown>): boolean {
    const area = drawnArea(value);
    notice.value = area !== undefined && props.maxAreaKm2 !== undefined && areaKm2(area) > props.maxAreaKm2
        ? t("mapInput.edits.areaTooLarge", { max: props.maxAreaKm2 })
        : "";
    return notice.value !== "";
}

function start(mode: DrawMode): void {
    drawing.value = mode;
    notice.value = "";
    tool.startDraw(mode, (feature: Feature) => {
        const geometry = feature.geometry as unknown as Geometry;
        if (props.kind === "bbox") {
            const value = { bbox: bbox(feature as never) };
            if (tooLarge(value)) return;
            emit("update:modelValue", value);
            tool.stop();
        } else if (props.kind === "geometry") {
            const value = allowed(geometry);
            if (tooLarge(value)) return;
            emit("update:modelValue", value);
            tool.stop();
        } else {
            const existing = features.value;
            emit("update:modelValue", { type: "FeatureCollection", features: [...existing, { type: "Feature", geometry: allowed(geometry), properties: {} }] });
        }
    });
}
</script>
