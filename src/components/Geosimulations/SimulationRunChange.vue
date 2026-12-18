<template>
    <section class="grid gap-3" :aria-label="t('geosimulations.change.title')">
        <h3 class="text-sm font-semibold text-highlighted">{{ t("geosimulations.change.title") }}</h3>
        <UAlert v-if="failed" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="t('geosimulations.change.baselineFailed')" />
        <div v-else-if="!baseline || inProgress" class="flex items-center gap-2 text-sm text-muted" aria-live="polite">
            <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin text-primary" aria-hidden="true" />
            {{ t("geosimulations.change.waiting") }}
        </div>

        <template v-else>
            <div class="safety-card">
                <p class="text-xs font-medium uppercase tracking-wide text-muted">{{ t("geosimulations.change.safety") }}</p>
                <p v-if="stored !== undefined" class="text-sm">{{ t("geosimulations.change.stored", { score: stored }) }}</p>
                <template v-if="safety">
                    <p class="text-sm">{{ t("geosimulations.change.simulated", { baseline: safety.baseline, candidate: safety.candidate }) }}</p>
                    <p class="text-base font-semibold" :class="safety.direction === 'none' ? 'text-muted' : safety.direction === 'up' ? 'text-success' : 'text-error'">
                        {{ safety.direction === "none" ? t("geosimulations.change.noChange") : safety.delta }}
                    </p>
                </template>
                <p v-else class="text-xs text-muted">{{ t("geosimulations.change.noSafety") }}</p>
            </div>

            <div v-if="others.length > 0" class="overflow-x-auto">
                <table class="change-table">
                    <thead>
                        <tr>
                            <th>{{ t("geosimulations.comparison.metric") }}</th>
                            <th class="numeric">{{ t("geosimulations.comparison.baseline") }}</th>
                            <th class="numeric">{{ t("geosimulations.comparison.candidate") }}</th>
                            <th class="numeric">{{ t("geosimulations.comparison.change") }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="row in others" :key="row.key">
                            <th scope="row">{{ row.label }}<span v-if="row.unit" class="ml-1 font-normal text-muted">({{ row.unit }})</span></th>
                            <td class="numeric">{{ row.baseline }}</td>
                            <td class="numeric">{{ row.candidate }}</td>
                            <td class="numeric">{{ row.direction === "none" ? t("geosimulations.change.noChange") : row.delta }}<span v-if="row.percent" class="ml-1 text-muted">{{ row.percent }}</span></td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <SimulationMapLayerList :owner="baseline" :outputs="baselineLayers" :title="t('geosimulations.change.baselineLayers')" />
        </template>
    </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { buildRunDetailUrl, isRunInProgress, isVectorLayerOutput, type SimulationRunDetail } from "@store/geosimulation";
import { fetchBackendJson } from "@store/backend";
import { useMapStore } from "@store/map";
import { useXmcStore } from "@store/xmc";
import { removeSimulationRunLayers } from "@helpers/geosimulationLayers";
import { kpiChanges, simulationKpiChangeRows } from "@helpers/simulationFormat";
import { reportDeveloperError } from "@helpers/userFacingError";
import SimulationMapLayerList from "./SimulationMapLayerList.vue";

const SAFETY_KPI = "cycling_safety_score";
const POLL_MS = 5000;

/** The candidate run (shown by the run page) against the baseline run it was started with. The change is computed here from both runs' `kpis`. */
const props = defineProps<{ candidate: SimulationRunDetail; baselineId: string }>();
const { t, locale } = useI18n();
const mapStore = useMapStore();
const xmc = useXmcStore();

const baseline = ref<SimulationRunDetail>();
const failed = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;

const inProgress = computed(() => baseline.value === undefined || isRunInProgress(baseline.value.execution_state));
const rows = computed(() => baseline.value ? simulationKpiChangeRows(kpiChanges(baseline.value.kpis, props.candidate.kpis), locale.value) : []);
const safety = computed(() => rows.value.find((row) => row.key === SAFETY_KPI));
const others = computed(() => rows.value.filter((row) => row.key !== SAFETY_KPI));
const stored = computed(() => {
    const value = xmc.selection.length > 0 ? xmc.row.safety : undefined;
    return typeof value === "number" ? value : undefined;
});
const baselineLayers = computed(() => (baseline.value?.outputs ?? []).filter(isVectorLayerOutput).sort((a, b) => a.display_order - b.display_order));

async function load(id: string): Promise<void> {
    try {
        const run = await fetchBackendJson<SimulationRunDetail>(buildRunDetailUrl(id), "GeoSimulations");
        if (id !== props.baselineId) return;
        baseline.value = run;
        failed.value = run.execution_state === "failed";
        if (isRunInProgress(run.execution_state)) timer = setTimeout(() => { void load(id); }, POLL_MS);
    } catch (error) {
        reportDeveloperError(`Loading baseline run ${id}`, error);
        timer = setTimeout(() => { void load(id); }, POLL_MS * 2);
    }
}

watch(() => props.baselineId, (id) => {
    if (timer !== undefined) clearTimeout(timer);
    baseline.value = undefined;
    void load(id);
}, { immediate: true });

onBeforeUnmount(() => {
    if (timer !== undefined) clearTimeout(timer);
    if (baseline.value !== undefined && mapStore.map !== undefined) void removeSimulationRunLayers(mapStore, baseline.value.id);
});
</script>

<style scoped>
.safety-card {
    display: grid;
    gap: 0.2rem;
    padding: 0.75rem 0.85rem;
    border: 1px solid rgb(148 163 184 / 0.25);
    border-radius: 0.5rem;
}

.change-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.8rem;
}

.change-table th,
.change-table td {
    padding: 0.35rem 0.45rem;
    border-bottom: 1px solid rgb(148 163 184 / 0.2);
    text-align: left;
    white-space: nowrap;
}

.change-table thead th {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--ui-text-muted);
}

.change-table .numeric {
    text-align: right;
    font-variant-numeric: tabular-nums;
}
</style>
