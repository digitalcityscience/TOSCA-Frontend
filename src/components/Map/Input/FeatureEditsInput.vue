<template>
    <div class="grid gap-3">
        <UAlert v-if="!layer" color="warning" variant="subtle" icon="i-lucide-layers" :title="t('mapInput.layerUnavailable')" />
        <template v-else>
            <div class="grid gap-1">
                <p class="text-xs font-semibold text-highlighted">{{ t("mapInput.edits.step1") }}</p>
                <div class="flex flex-wrap items-center gap-2">
                    <UButton
                        size="sm"
                        color="neutral"
                        :variant="mode === 'area' && tool.active.value ? 'solid' : 'outline'"
                        icon="i-lucide-square-dashed"
                        :label="area ? t('mapInput.edits.redrawArea') : t('mapInput.edits.drawArea')"
                        :aria-pressed="mode === 'area' && tool.active.value"
                        :disabled="tooFar"
                        @click="drawArea"
                    />
                    <span v-if="area" class="text-xs text-muted">{{ t("mapInput.edits.areaSize", { km2: areaKm2.toFixed(2), max: maxAreaKm2 }) }}</span>
                </div>
                <p v-if="tooFar" class="text-xs text-muted">{{ t("mapInput.zoomIn", { zoom: minZoom }) }}</p>
            </div>

            <div v-if="area" class="grid gap-2">
                <p class="text-xs font-semibold text-highlighted">{{ t("mapInput.edits.step2") }}</p>
                <div class="flex flex-wrap gap-2" role="toolbar" :aria-label="t('mapInput.edits.tools')">
                    <UButton
                        v-for="item in tools"
                        :key="item.mode"
                        size="sm"
                        color="neutral"
                        :variant="mode === item.mode && tool.active.value ? 'solid' : 'outline'"
                        :icon="item.icon"
                        :label="t(`mapInput.edits.tool.${item.mode}`)"
                        :aria-pressed="mode === item.mode && tool.active.value"
                        :disabled="tooFar"
                        @click="startTool(item.mode)"
                    />
                    <UButton v-if="tool.active.value" size="sm" color="neutral" variant="soft" icon="i-lucide-check" :label="t('mapInput.done')" @click="stopTool" />
                </div>
                <p v-if="tool.active.value && mode !== 'area'" class="text-xs text-muted">{{ t(`mapInput.edits.help.${mode}`) }}</p>
                <p v-if="notice" class="text-xs text-warning" role="status">{{ notice }}</p>

                <div v-if="mode === 'connect' && attributeFields.length > 0" class="edit-panel">
                    <p class="text-xs font-semibold text-highlighted">{{ t("mapInput.edits.newAttributes") }}</p>
                    <SchemaFormFields :fields="attributeFields" :values="newValues" :errors="newErrors" @update="(name, value) => { newValues[name] = value; delete newErrors[name]; }" />
                </div>

                <div v-if="selected" class="edit-panel">
                    <p class="text-xs font-semibold text-highlighted">{{ t("mapInput.edits.selected", { id: selected.id }) }}</p>
                    <SchemaFormFields
                        v-if="attributeFields.length > 0"
                        :fields="attributeFields"
                        :values="selectedValues"
                        :errors="selectedErrors"
                        @update="(name, value) => { selectedValues[name] = value; delete selectedErrors[name]; }"
                    />
                    <div class="flex flex-wrap gap-2">
                        <UButton v-if="attributeFields.length > 0" size="sm" icon="i-lucide-check" :label="t('mapInput.edits.apply')" @click="applyAttributes" />
                        <UButton v-if="canDelete" size="sm" color="error" variant="soft" icon="i-lucide-trash-2" :label="t('mapInput.edits.delete')" @click="deleteSelected" />
                        <UButton size="sm" color="neutral" variant="ghost" :label="t('mapInput.edits.cancel')" @click="selected = undefined" />
                    </div>
                </div>

                <div class="grid gap-1">
                    <p class="text-xs text-muted" aria-live="polite">{{ t("mapInput.edits.count", { count: size, max: maxEdits }) }}</p>
                    <ol v-if="edits.length > 0" class="grid gap-1">
                        <li v-for="(edit, index) in edits" :key="index" class="flex items-center justify-between gap-2 text-sm">
                            <span>{{ describe(edit) }}</span>
                            <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-undo-2" :label="t('mapInput.edits.undo')" :aria-label="t('mapInput.edits.undoEdit', { edit: describe(edit) })" @click="undo(index)" />
                        </li>
                    </ol>
                </div>
            </div>
        </template>
    </div>
</template>

<script setup lang="ts">
/**
 * Edit a reference layer inside an edit area and emit the change set of
 * simulation profile 1: draw the area (from `minZoom`, at most `maxAreaKm2`),
 * then change attributes (the generated form of `editable.properties`),
 * delete features, connect two end points with a new line, or remove a node
 * (delete the lines ending there). Each edit can be undone.
 */
import { computed, onMounted, reactive, ref, toRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { MapMouseEvent } from "maplibre-gl";
import bbox from "@turf/bbox";
import { useMapStore } from "@store/map";
import SchemaFormFields from "@components/Base/SchemaFormFields.vue";
import {
    initialParameterValues,
    type ParameterField,
    type ParameterValue,
    parameterFields,
    submittedParameters,
    validateParameterValues,
} from "@helpers/simulationParameters";
import {
    type AreaGeometry,
    type Bbox,
    bboxAreaKm2,
    bboxPolygon,
    insideArea,
    bboxContains,
    buildChangeSet,
    changeSetSize,
    connectingLine,
    type FeatureEdit,
    featuresEndingAt,
    lineEnds,
    nearestEnd,
    type Position,
} from "@helpers/featureEdits";
import { type MapReferenceLayer, type OverlayFeature, referenceFeatures, useGeoJsonOverlay, useMapInputTool, useReferenceHighlight } from "./useMapInputTool";

type Mode = "area" | "select" | "connect" | "removeNode";

const props = withDefaults(defineProps<{
    modelValue: ParameterValue;
    layer?: MapReferenceLayer;
    maxEdits?: number;
    maxAreaKm2?: number;
    minZoom?: number;
    /** The edit area must lie inside it. */
    studyArea?: AreaGeometry;
    /** Edit area to start with (the selected XmC Stadtteil); used only when it meets the size and study area limits. */
    initialArea?: Bbox;
}>(), { layer: undefined, maxEdits: 500, maxAreaKm2: 4, minZoom: 15, studyArea: undefined, initialArea: undefined });
const emit = defineEmits<{ "update:modelValue": [value: ParameterValue] }>();
const { t, locale } = useI18n();
const mapStore = useMapStore();
const tool = useMapInputTool();

const area = ref<Bbox>();
const edits = ref<FeatureEdit[]>([]);
const mode = ref<Mode>("area");
const notice = ref("");
const connectFrom = ref<Position>();
const selected = ref<{ id: string | number; properties: Record<string, unknown> }>();
const selectedValues = reactive<Record<string, ParameterValue>>({});
const selectedErrors = ref<Record<string, string>>({});
const newValues = reactive<Record<string, ParameterValue>>({});
const newErrors = ref<Record<string, string>>({});

const tooFar = computed(() => tool.zoom.value < props.minZoom);
const areaKm2 = computed(() => (area.value ? bboxAreaKm2(area.value) : 0));
const changeSet = computed(() => (area.value ? buildChangeSet(area.value, edits.value) : undefined));
const size = computed(() => (changeSet.value ? changeSetSize(changeSet.value) : 0));
const attributeSchema = computed(() => props.layer?.editable?.properties);
const attributeFields = computed<ParameterField[]>(() => parameterFields(attributeSchema.value));
const isLine = computed(() => props.layer?.geometryType === "LineString");
const canDelete = computed(() => props.layer?.editable?.delete === true);
const tools = computed(() => [
    { mode: "select" as const, icon: "i-lucide-mouse-pointer-click" },
    ...(isLine.value && props.layer?.editable?.create === true ? [{ mode: "connect" as const, icon: "i-lucide-git-commit-horizontal" }] : []),
    ...(isLine.value && canDelete.value ? [{ mode: "removeNode" as const, icon: "i-lucide-circle-off" }] : []),
]);

// Map feedback: the area and new lines (overlay), deleted (red) and changed or selected (blue) features.
const overlay = computed<OverlayFeature[]>(() => {
    if (area.value === undefined) return [];
    const [w, s, e, n] = area.value;
    return [
        { type: "Feature", geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } },
        ...(changeSet.value?.created ?? []),
        ...(connectFrom.value ? [{ type: "Feature" as const, geometry: { type: "Point", coordinates: connectFrom.value } }] : []),
    ];
});
useGeoJsonOverlay(overlay);
const layerRef = toRef(props, "layer");
useReferenceHighlight(layerRef, computed(() => changeSet.value?.deleted ?? []), "removed");
useReferenceHighlight(layerRef, computed(() => [
    ...(changeSet.value?.updated ?? []).map((item) => item.id),
    ...(selected.value ? [selected.value.id] : []),
]), "selected");

function emitValue(): void {
    emit("update:modelValue", changeSet.value ? { ...changeSet.value } : null);
}

// A reset of the form (value set to null from outside) clears the edits.
watch(() => props.modelValue, (value) => {
    if (value === null && area.value !== undefined) {
        area.value = undefined;
        edits.value = [];
        selected.value = undefined;
        tool.stop();
    }
});

onMounted(() => {
    const box = props.initialArea;
    if (box === undefined || area.value !== undefined || bboxAreaKm2(box) > props.maxAreaKm2) return;
    if (props.studyArea !== undefined && !insideArea(bboxPolygon(box), props.studyArea)) return;
    area.value = box;
    emitValue();
});

function addEdit(edit: FeatureEdit): boolean {
    if (area.value === undefined) return false;
    if (changeSetSize(buildChangeSet(area.value, [...edits.value, edit])) > props.maxEdits) {
        notice.value = t("mapInput.edits.tooMany", { max: props.maxEdits });
        return false;
    }
    edits.value = [...edits.value, edit];
    emitValue();
    return true;
}

function undo(index: number): void {
    edits.value = edits.value.filter((_, position) => position !== index);
    emitValue();
}

function drawArea(): void {
    mode.value = "area";
    notice.value = "";
    tool.startDraw("rectangle", (feature) => {
        const box = bbox(feature as never) as Bbox;
        if (bboxAreaKm2(box) > props.maxAreaKm2) {
            notice.value = t("mapInput.edits.areaTooLarge", { max: props.maxAreaKm2 });
            return;
        }
        if (props.studyArea !== undefined && !insideArea(bboxPolygon(box), props.studyArea)) {
            notice.value = t("mapInput.edits.areaOutsideStudy");
            return;
        }
        area.value = box;
        edits.value = [];
        selected.value = undefined;
        tool.stop();
        emitValue();
    });
}

function stopTool(): void {
    tool.stop();
    connectFrom.value = undefined;
}

function startTool(next: Mode): void {
    mode.value = next;
    notice.value = "";
    connectFrom.value = undefined;
    selected.value = undefined;
    if (next === "connect") {
        Object.keys(newValues).forEach((name) => delete newValues[name]);
        Object.assign(newValues, initialParameterValues(attributeFields.value, defaultsOf(attributeSchema.value)));
    }
    tool.startClick(onClick);
}

function defaultsOf(schema: Record<string, unknown> | undefined): Record<string, unknown> {
    const properties = (schema?.properties ?? {}) as Record<string, { default?: unknown }>;
    return Object.fromEntries(Object.entries(properties).filter(([, property]) => property.default !== undefined).map(([name, property]) => [name, property.default]));
}

/** End points of the lines in view plus those of new lines (snap targets). */
function currentEnds(): Map<string | number, [Position, Position]> {
    const ends = lineEnds(referenceFeatures(mapStore.map, props.layer as MapReferenceLayer));
    (changeSet.value?.created ?? []).forEach((feature, index) => {
        const coordinates = feature.geometry.coordinates;
        ends.set(`new:${index}`, [coordinates[0], coordinates[coordinates.length - 1]]);
    });
    return ends;
}

function onClick(event: MapMouseEvent): void {
    if (props.layer === undefined || area.value === undefined || tooFar.value) return;
    notice.value = "";
    if (!bboxContains(area.value, [event.lngLat.lng, event.lngLat.lat])) {
        notice.value = t("mapInput.edits.outsideArea");
        return;
    }
    const project = (position: Position): { x: number; y: number } => mapStore.map.project(position);
    if (mode.value === "select") {
        const feature = referenceFeatures(mapStore.map, props.layer, event.point)[0];
        selected.value = feature;
        selectedErrors.value = {};
        Object.keys(selectedValues).forEach((name) => delete selectedValues[name]);
        if (feature !== undefined) Object.assign(selectedValues, initialParameterValues(attributeFields.value, feature.properties));
        return;
    }
    const ends = currentEnds();
    const node = nearestEnd(ends.values(), event.point, project);
    if (node === undefined || !bboxContains(area.value, node)) {
        notice.value = t("mapInput.edits.noNode");
        return;
    }
    if (mode.value === "removeNode") {
        const deleted = new Set(changeSet.value?.deleted ?? []);
        const ids = featuresEndingAt(ends, node).filter((id) => !String(id).startsWith("new:") && !deleted.has(id));
        if (ids.length > 0) addEdit({ kind: "delete", ids });
        return;
    }
    // connect
    if (connectFrom.value === undefined) {
        connectFrom.value = node;
        return;
    }
    if (node[0] === connectFrom.value[0] && node[1] === connectFrom.value[1]) return;
    const fields = attributeFields.value;
    const problems = validateParameterValues(fields, newValues);
    if (Object.keys(problems).length > 0) {
        newErrors.value = Object.fromEntries(Object.entries(problems).map(([name, problem]) => [name, problemText(problem)]));
        notice.value = t("mapInput.edits.fixAttributes");
        return;
    }
    if (addEdit({ kind: "create", feature: connectingLine(connectFrom.value, node, submittedParameters(newValues)) })) connectFrom.value = undefined;
}

function problemText(problem: { code: string; limit?: number }): string {
    return t(`geosimulations.newRun.problem.${problem.code}`, problem.limit === undefined ? {} : { limit: problem.limit.toLocaleString(locale.value) });
}

function applyAttributes(): void {
    if (selected.value === undefined) return;
    const original = initialParameterValues(attributeFields.value, selected.value.properties);
    const changed = Object.fromEntries(Object.entries(selectedValues).filter(([name, value]) => value !== original[name]));
    // Only changed attributes are sent and checked.
    const problems = validateParameterValues(attributeFields.value.filter((field) => field.name in changed).map((field) => ({ ...field, required: false })), changed);
    if (Object.keys(problems).length > 0) {
        selectedErrors.value = Object.fromEntries(Object.entries(problems).map(([name, problem]) => [name, problemText(problem)]));
        return;
    }
    if (Object.keys(changed).length > 0 && !addEdit({ kind: "update", id: selected.value.id, properties: changed })) return;
    selected.value = undefined;
}

function deleteSelected(): void {
    if (selected.value !== undefined && addEdit({ kind: "delete", ids: [selected.value.id] })) selected.value = undefined;
}

function describe(edit: FeatureEdit): string {
    if (edit.kind === "delete") return t("mapInput.edits.describe.delete", { ids: edit.ids.join(", ") });
    if (edit.kind === "update") return t("mapInput.edits.describe.update", { id: edit.id, attributes: Object.keys(edit.properties).join(", ") });
    return t("mapInput.edits.describe.create");
}
</script>

<style scoped>
.edit-panel {
    display: grid;
    gap: 0.6rem;
    padding: 0.6rem 0.75rem;
    border: 1px solid rgb(148 163 184 / 0.25);
    border-radius: 0.4rem;
}
</style>
