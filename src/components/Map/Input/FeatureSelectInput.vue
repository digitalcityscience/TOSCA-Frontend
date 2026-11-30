<template>
    <div class="grid gap-2">
        <UAlert v-if="!layer" color="warning" variant="subtle" icon="i-lucide-layers" :title="t('mapInput.layerUnavailable')" />
        <template v-else>
            <div class="flex flex-wrap items-center gap-2">
                <UButton
                    size="sm"
                    color="neutral"
                    :variant="tool.active.value ? 'solid' : 'outline'"
                    icon="i-lucide-mouse-pointer-click"
                    :label="tool.active.value ? t('mapInput.done') : t('mapInput.select.start')"
                    :aria-pressed="tool.active.value"
                    :disabled="!tool.active.value && tooFar"
                    @click="tool.active.value ? tool.stop() : start()"
                />
                <span class="text-xs text-muted" aria-live="polite">{{ t("mapInput.select.count", { count: ids.length, max: maxItems }) }}</span>
            </div>
            <p v-if="tooFar" class="text-xs text-muted">{{ t("mapInput.zoomIn", { zoom: minZoom }) }}</p>
            <p v-if="notice" class="text-xs text-warning" role="status">{{ notice }}</p>
            <ul v-if="ids.length > 0" class="flex flex-wrap gap-1" :aria-label="t('mapInput.select.selected')">
                <li v-for="id in ids" :key="id">
                    <UBadge color="neutral" variant="subtle" class="gap-1">
                        {{ id }}
                        <UButton size="xs" color="neutral" variant="link" icon="i-lucide-x" :aria-label="t('mapInput.select.remove', { id })" @click="toggle(id)" />
                    </UBadge>
                </li>
            </ul>
        </template>
    </div>
</template>

<script setup lang="ts">
/** Pick features of a reference layer on the map; the value is their ids (`idProperty`). */
import { computed, ref, toRef } from "vue";
import { useI18n } from "vue-i18n";
import type { MapMouseEvent } from "maplibre-gl";
import { useMapStore } from "@store/map";
import type { ParameterValue } from "@helpers/simulationParameters";
import { type AreaGeometry, insideArea } from "@helpers/featureEdits";
import { type MapReferenceLayer, referenceFeatures, useMapInputTool, useReferenceHighlight } from "./useMapInputTool";

const props = withDefaults(defineProps<{
    modelValue: ParameterValue;
    layer?: MapReferenceLayer;
    maxItems?: number;
    minZoom?: number;
    /** Only features inside it can be picked. */
    studyArea?: AreaGeometry;
}>(), { layer: undefined, maxItems: 100, minZoom: 15, studyArea: undefined });
const emit = defineEmits<{ "update:modelValue": [value: ParameterValue] }>();
const { t } = useI18n();
const mapStore = useMapStore();
const tool = useMapInputTool();
const notice = ref("");

const ids = computed(() => (Array.isArray(props.modelValue) ? props.modelValue : []));
const tooFar = computed(() => tool.zoom.value < props.minZoom);
useReferenceHighlight(toRef(props, "layer"), ids, "selected");

function toggle(id: string | number): void {
    if (ids.value.includes(id)) emit("update:modelValue", ids.value.filter((item) => item !== id));
    else if (ids.value.length < props.maxItems) emit("update:modelValue", [...ids.value, id]);
}

function start(): void {
    tool.startClick((event: MapMouseEvent) => {
        if (props.layer === undefined || tooFar.value) return;
        notice.value = "";
        const feature = referenceFeatures(mapStore.map, props.layer, event.point)[0];
        if (feature === undefined) return;
        // Adding needs the click inside the study area; removing does not.
        if (!ids.value.includes(feature.id) && props.studyArea !== undefined
            && !insideArea({ type: "Point", coordinates: [event.lngLat.lng, event.lngLat.lat] }, props.studyArea)) {
            notice.value = t("mapInput.outsideStudyArea");
            return;
        }
        toggle(feature.id);
    });
}
</script>
