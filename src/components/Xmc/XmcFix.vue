<template>
    <div class="grid gap-4">
        <p class="text-sm text-toned">{{ t("xmc.fix.hint") }} {{ t("xmc.fix.attributesOnly") }}</p>

        <section v-if="street" ref="editorBox" class="editor" :aria-label="t('xmc.fix.editing', { name: streetName(street) })">
            <h3 class="text-sm font-semibold text-highlighted">{{ t("xmc.fix.editing", { name: streetName(street) }) }}</h3>
            <p class="flex items-center gap-2 text-xs text-muted">
                <span class="size-2.5 rounded-full" :style="{ background: colors[street.reason] ?? '#9ca3af' }" aria-hidden="true" />
                {{ t(`xmc.reason.${street.reason}`, street.reason) }} · {{ t("xmc.fix.tripsLost", { count: street.tripsLost }) }}
            </p>
            <SchemaFormFields :fields="editFields" :values="editor" :errors="errors" @update="(name: string, value: ParameterValue) => { editor[name] = value }" />
            <div class="flex gap-2">
                <UButton size="sm" icon="i-lucide-plus" :label="t('xmc.fix.add')" :disabled="!canAdd" @click="add" />
                <UButton size="sm" color="neutral" variant="ghost" :label="t('common.cancel')" @click="street = undefined" />
            </div>
        </section>

        <section v-if="xmc.pending.length > 0" class="grid gap-1.5" :aria-label="t('xmc.fix.changes')">
            <h3 class="text-sm font-semibold text-highlighted">{{ t("xmc.fix.changes") }}</h3>
            <ul class="grid gap-1">
                <li v-for="change in xmc.pending" :key="change.id" class="flex items-center gap-2 text-sm">
                    <span class="min-w-0 flex-1 truncate">{{ streetName(change) }}<span class="ml-1 text-xs text-muted">{{ describe(change) }}</span></span>
                    <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('xmc.fix.remove', { name: streetName(change) })" @click="xmc.removeChange(change.id)" />
                </li>
            </ul>
            <UAlert v-if="edits.tooLarge" color="warning" variant="subtle" icon="i-lucide-circle-alert" :title="t('xmc.fix.tooLarge', { area: formatNumber(edits.areaKm2, locale), limit: PROFILE_LIMITS.maxAreaKm2 })" />
        </section>
        <p v-else class="text-sm text-muted">{{ t("xmc.fix.none") }}</p>

        <UAlert v-if="xmc.startError && xmc.startError !== 'tooLarge'" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="xmc.startError" />
        <XmcRunProgress v-if="xmc.rerunId !== undefined && xmc.rerun?.execution_state !== 'succeeded'" :run="xmc.rerun" :title="t('xmc.fix.failed')" />
        <UButton
            class="w-fit"
            icon="i-lucide-play"
            :label="t('xmc.fix.rerun')"
            :loading="xmc.starting"
            :disabled="xmc.pending.length === 0 || edits.tooLarge || xmc.starting || running"
            @click="xmc.startRerun()"
        />

        <section class="grid gap-1.5" :aria-label="t('xmc.fix.list')">
            <h3 class="text-sm font-semibold text-highlighted">{{ t("xmc.fix.list") }}</h3>
            <p v-if="streets.length === 0" class="text-sm text-muted">{{ t("xmc.fix.listEmpty") }}</p>
            <ul v-else class="grid gap-0.5">
                <li v-for="item in streets" :key="item.id">
                    <button type="button" class="street" :aria-pressed="street?.id === item.id" @click="pick(item)">
                        <span class="size-2.5 shrink-0 rounded-full" :style="{ background: colors[item.reason] ?? '#9ca3af' }" aria-hidden="true" />
                        <span class="min-w-0 flex-1 truncate text-left">{{ streetName(item) }}</span>
                        <span v-if="item.breite !== null" class="text-xs text-muted tabular-nums">{{ item.breite }} m</span>
                        <span class="text-xs text-muted tabular-nums">{{ t("xmc.fix.tripsLost", { count: item.tripsLost }) }}</span>
                    </button>
                </li>
            </ul>
        </section>
    </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import SchemaFormFields from "@components/Base/SchemaFormFields.vue";
import XmcRunProgress from "./XmcRunProgress.vue";
import { useGeosimulationStore } from "@store/geosimulation";
import { useMapStore } from "@store/map";
import { useXmcStore } from "@store/xmc";
import { formatNumber } from "@helpers/simulationFormat";
import { parameterFields, PROFILE_LIMITS, validateParameterValues, type ParameterValue } from "@helpers/simulationParameters";
import { networkEdits, reasonColors, type PendingChange } from "@helpers/xmcRun";
import { attachStreetPick, listStreets, streetLayer, type AvoidedStreet } from "@helpers/xmcRunLayers";

/**
 * Step 5: pick an avoided street (on the map or from the list), set its surface and width, queue the change, rerun with all queued changes.
 * The editable attributes and their limits are the model's reference layer schema (`editable.properties`).
 */
const { t, locale } = useI18n();
const xmc = useXmcStore();
const mapStore = useMapStore();
const geosimulation = useGeosimulationStore();

const street = ref<AvoidedStreet>();
const streets = ref<AvoidedStreet[]>([]);
const editFields = ref<ReturnType<typeof parameterFields>>([]);
const editor = reactive<Record<string, ParameterValue>>({});
const colors = computed(() => reasonColors(xmc.baseline?.outputs ?? []));
const edits = computed(() => xmc.pending.length === 0 ? { areaKm2: 0, tooLarge: false } : networkEdits(xmc.pending));
const running = computed(() => xmc.rerunId !== undefined && xmc.rerun?.execution_state !== "succeeded" && xmc.rerun?.execution_state !== "failed");

const problems = computed(() => validateParameterValues(editFields.value, editor));
const errors = computed(() => Object.fromEntries(Object.entries(problems.value).map(([name, problem]) => [name, t(`geosimulations.newRun.problem.${problem.code}`, "limit" in problem ? { limit: formatNumber(problem.limit, locale.value) } : {})])));
/** Only attributes that differ from the street's current values are sent. */
const changed = computed(() => {
    const current: Record<string, unknown> = { oberflaeche: street.value?.oberflaeche, breite: street.value?.breite, infrastructure_type: street.value?.infrastructure_type };
    return street.value === undefined ? {} : Object.fromEntries(Object.entries(editor).filter(([name, value]) => value !== null && value !== current[name]));
});
const canAdd = computed(() => Object.keys(changed.value).length > 0 && Object.keys(problems.value).length === 0);

const streetName = (item: { name: string }): string => item.name || t("xmc.fix.unnamed");
const describe = (change: PendingChange): string => Object.entries(change.properties).map(([name, value]) => name === "breite" ? `${String(value)} m` : String(value)).join(", ");

const editorBox = ref<HTMLElement>();

function pick(item: AvoidedStreet): void {
    street.value = item;
    // The editor is above the list; a pick from the list must not leave it out of view.
    void nextTick(() => editorBox.value?.scrollIntoView({ block: "nearest" }));
    Object.keys(editor).forEach((name) => delete editor[name]);
    editor.oberflaeche = xmc.pending.find((change) => change.id === item.id)?.properties.oberflaeche as string ?? item.oberflaeche;
    editor.breite = xmc.pending.find((change) => change.id === item.id)?.properties.breite as number ?? item.breite;
    editor.infrastructure_type = xmc.pending.find((change) => change.id === item.id)?.properties.infrastructure_type as string ?? item.infrastructure_type;
}

function add(): void {
    if (street.value === undefined) return;
    const { id, name, reason, tripsLost, bbox } = street.value;
    xmc.addChange({ id, name, reason, tripsLost, bbox, properties: changed.value });
    street.value = undefined;
}

const layer = computed(() => xmc.baseline === undefined ? undefined : streetLayer(xmc.baseline, "avoided_streets"));
const refresh = (): void => {
    if (layer.value !== undefined && mapStore.map !== undefined) streets.value = listStreets(mapStore.map, layer.value);
};
let detach: (() => void) | undefined;

onMounted(async () => {
    if (layer.value !== undefined && mapStore.map !== undefined) {
        detach = attachStreetPick(mapStore.map, layer.value.layerId, pick);
        mapStore.map.on("idle", refresh);
        refresh();
    }
    if (xmc.setup === undefined) return;
    try {
        const model = await geosimulation.loadModel(xmc.setup.modelId);
        const field = parameterFields(model.parameter_schema).find((item) => item.kind === "feature-edits");
        const properties = model.reference_layers?.find((item) => item.id === field?.layer)?.editable?.properties;
        editFields.value = parameterFields(properties);
    } catch {
        // The editor stays empty; the street list still works.
    }
});

onBeforeUnmount(() => {
    detach?.();
    mapStore.map?.off("idle", refresh);
});
</script>

<style scoped>
.editor {
    display: grid;
    gap: 0.6rem;
    padding: 0.75rem 0.85rem;
    border: 1px solid rgb(148 163 184 / 0.35);
    border-left: 3px solid var(--ui-primary);
    border-radius: 0.4rem;
}

.street {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.25rem 0.4rem;
    border-radius: 0.25rem;
}

.street:hover,
.street[aria-pressed="true"] {
    background: rgb(148 163 184 / 0.15);
}
</style>
