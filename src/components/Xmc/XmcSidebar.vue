<template>
    <BaseSlideoverSidebarComponent
        :id="sidebarID"
        side="left"
        :collapsed="route.meta.sidebar !== sidebarID"
        :unmount-on-hide="false"
        :width-class="showRecommendations ? 'w-[min(52rem,calc(100vw-5rem))]' : inRun ? 'w-[min(36rem,calc(100vw-5rem))]' : 'w-[min(30rem,calc(100vw-5rem))]'"
    >
        <template #header>
            <div class="flex min-w-0 items-center gap-2">
                <UIcon name="i-lucide-bike" class="size-4 shrink-0 text-primary" />
                <span class="truncate">{{ t("xmc.title") }}</span>
            </div>
        </template>

        <UAlert v-if="xmc.error" class="mb-3" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="t('xmc.unavailable')" />

        <div class="grid gap-4" :class="{ 'lg:grid-cols-[minmax(0,1fr)_17rem]': showRecommendations }">
            <!-- Beside the panel, so the use cases are in view without scrolling the indices. -->
            <aside v-if="showRecommendations" class="lg:sticky lg:top-0 lg:order-2 lg:self-start">
                <XmcRecommendations :row="xmc.row" />
            </aside>

            <div class="grid min-w-0 content-start gap-4">
                <div class="grid gap-1">
                    <template v-if="xmc.selection.length > 0">
                        <div class="flex items-center justify-between gap-2">
                            <p class="text-sm font-semibold text-highlighted">{{ t("xmc.selected", { count: xmc.selection.length }) }}</p>
                            <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-x" :label="t('xmc.clear')" @click="xmc.clearSelection()" />
                        </div>
                        <p class="text-xs text-muted">{{ t("xmc.stadtteile", { names: names("stadtteil") }) }} · {{ t("xmc.bezirke", { names: names("bezirk") }) }}</p>
                    </template>
                    <template v-else>
                        <p class="text-sm font-semibold text-highlighted">{{ t("xmc.city", { count: xmc.cityRows.length }) }}</p>
                        <p class="text-xs text-toned">{{ t("xmc.intro") }}</p>
                        <ul class="mt-1 flex flex-wrap gap-3 text-xs text-muted" :aria-label="t('xmc.bands')">
                            <li v-for="band in BANDS" :key="band" class="flex items-center gap-1.5">
                                <span class="size-2.5 rounded-full" :style="{ background: BAND_COLORS[band] }" aria-hidden="true" />
                                {{ t(`xmc.band.${band}`) }}
                            </li>
                        </ul>
                    </template>
                </div>

                <template v-if="xmc.useCase">
                    <div class="use-case-bar">
                        <div class="min-w-0">
                            <p class="text-xs text-muted">{{ t("xmc.useCase") }}</p>
                            <p class="truncate text-sm font-semibold text-highlighted">{{ xmc.useCase.title }}</p>
                        </div>
                        <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-arrow-left" :label="t('xmc.back')" @click="xmc.back()" />
                    </div>
                    <UStepper
                        :model-value="xmc.step - 1"
                        :items="steps"
                        :linear="false"
                        size="xs"
                        :aria-label="t('xmc.steps.label')"
                        @update:model-value="(index: string | number) => xmc.goTo(Number(index) + 1)"
                    />
                    <XmcPinnedKpis v-if="xmc.step < 6" :use-case="xmc.useCase" :row="xmc.row" />
                    <XmcUseCaseSetup v-if="xmc.step === 3" :use-case="xmc.useCase" />
                    <XmcBaseline v-else-if="xmc.step === 4" />
                    <XmcFix v-else-if="xmc.step === 5" />
                    <XmcCompare v-else-if="xmc.step === 6" />
                    <XmcIndex v-else-if="xmc.step === 7" />
                </template>

                <section v-if="!inRun" class="scorecard" :aria-label="t('xmc.scorecard')">
                    <div>
                        <p class="text-xs text-muted">{{ t("xmc.xmcScore") }}</p>
                        <p class="text-3xl font-semibold text-highlighted">{{ total ?? "—" }}</p>
                        <p class="text-xs text-muted">{{ t("xmc.checkedCount", { count: xmc.checked.length, total: xmc.indices.length }) }}</p>
                    </div>
                    <ul class="grid gap-1 text-sm">
                        <li v-for="index in checkedIndices" :key="index.id" class="flex items-center justify-between gap-6">
                            <span>{{ index.title }}</span>
                            <XmcScore :value="indexScore(index, xmc.row)" />
                        </li>
                    </ul>
                    <UButton
                        class="col-span-2 w-fit"
                        size="xs"
                        color="neutral"
                        :variant="xmc.column === 'xmc' ? 'solid' : 'outline'"
                        icon="i-lucide-palette"
                        :label="t('xmc.colorBy', { name: t('xmc.xmcScore') })"
                        @click="xmc.column = 'xmc'"
                    />
                </section>

                <section v-if="!inRun" class="grid gap-2">
                    <h3 class="text-sm font-semibold text-highlighted">{{ t("xmc.indices") }}</h3>
                    <XmcIndexCard v-for="index in xmc.indices" :key="index.id" :index="index" :row="xmc.row" />
                    <p class="text-xs text-muted">{{ t("xmc.pickHint") }}</p>
                </section>
            </div>
        </div>
    </BaseSlideoverSidebarComponent>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import BaseSlideoverSidebarComponent from "@components/Base/BaseSlideoverSidebarComponent.vue";
import XmcIndexCard from "./XmcIndexCard.vue";
import XmcRecommendations from "./XmcRecommendations.vue";
import XmcScore from "./XmcScore.vue";
import XmcUseCaseSetup from "./XmcUseCaseSetup.vue";
import XmcPinnedKpis from "./XmcPinnedKpis.vue";
import XmcBaseline from "./XmcBaseline.vue";
import XmcFix from "./XmcFix.vue";
import XmcCompare from "./XmcCompare.vue";
import XmcIndex from "./XmcIndex.vue";
import { useMapStore } from "@store/map";
import { useXmcStore } from "@store/xmc";
import { BAND_COLORS, type Band, indexScore, XMC_UNITS_LAYER, xmcScore } from "@helpers/xmc";
import { addXmcLayer, attachXmcPointer, colorXmcLayer, highlightXmcUnits, removeXmcHighlight } from "@helpers/xmcLayers";
import { fitToSimulationBounds, removeSimulationRunLayers, waitForMapStyle } from "@helpers/geosimulationLayers";
import { BASELINE_ROLES, CHANGE_SHOWN, editedIds, outlineStreets, showRunLayers } from "@helpers/xmcRunLayers";
import { parseShareQuery } from "@helpers/xmcRun";
import { reportDeveloperError } from "@helpers/userFacingError";

const sidebarID = "xmc";
const BANDS: Band[] = ["low", "moderate", "good"];
const STEP_KEYS = ["diagnose", "choose", "setup", "baseline", "fix", "compare", "index"];

const { t } = useI18n();
const route = useRoute();
const mapStore = useMapStore();
const xmc = useXmcStore();

const checkedIndices = computed(() => xmc.indices.filter((index) => xmc.checked.includes(index.id)));
const total = computed(() => xmcScore(xmc.row, xmc.checked, xmc.indices));
const showRecommendations = computed(() => xmc.selection.length > 0 && xmc.useCase === undefined);
const steps = computed(() => STEP_KEYS.map((key, position) => ({ title: t(`xmc.steps.${key}`), value: position, disabled: !xmc.reachable(position + 1) })));
/** From the baseline on, the panel shows the run steps instead of the scores of the overview. */
const inRun = computed(() => xmc.useCase !== undefined && xmc.step >= 4);
const selectedIds = computed(() => xmc.selection.map((unit) => String(unit.row.statgebiet)));

/** The distinct Stadtteil or Bezirk names of the selected units. */
function names(key: "stadtteil" | "bezirk"): string {
    return [...new Set(xmc.selection.map((unit) => String(unit.row[key])))].join(", ");
}

// The map: the statistical units layer, coloured by the score, the selected units outlined.
let layerId: string | undefined;
let detach: (() => void) | undefined;
let showing = 0;

async function removeLayer(): Promise<void> {
    detach?.();
    detach = undefined;
    const id = layerId;
    layerId = undefined;
    if (id === undefined) return;
    removeXmcHighlight(mapStore.map, id);
    await mapStore.deleteMapLayer(id).catch(() => undefined);
}

async function showLayer(): Promise<void> {
    const ticket = ++showing;
    await removeLayer();
    try {
        const id = await addXmcLayer(XMC_UNITS_LAYER);
        if (id === undefined) {
            xmc.error = true;
            return;
        }
        if (ticket !== showing) {
            await mapStore.deleteMapLayer(id).catch(() => undefined);
            return;
        }
        layerId = id;
        colorXmcLayer(mapStore.map, id, xmc.column, xmc.checked, xmc.indices);
        highlightXmcUnits(mapStore.map, id, selectedIds.value);
        detach = attachXmcPointer(
            mapStore.map,
            id,
            (row) => t("xmc.hoverUnit", { name: `${row.stadtteil} ${row.statgebiet}`, score: xmcScore(row, xmc.checked, xmc.indices) ?? "—" }),
            // While fixing streets a click on the map picks a street, not a unit.
            (row) => { if (!inRun.value) void xmc.toggleUnit(String(row.statgebiet)); },
        );
        // A run shown before this layer arrived (share link) would lie under it: add it again on top.
        if (shownRunId !== undefined) {
            await removeRunLayers();
            void syncRunLayers();
        }
    } catch (error) {
        xmc.error = true;
        reportDeveloperError("Showing the XmC layer", error);
    }
}

// `checked` is replaced whenever the use case changes, so this also follows the use case.
watch([() => xmc.column, () => xmc.checked], ([column, checked]) => {
    if (layerId !== undefined) colorXmcLayer(mapStore.map, layerId, column, checked, xmc.indices);
});
watch(selectedIds, (ids) => {
    if (layerId !== undefined) highlightXmcUnits(mapStore.map, layerId, ids);
});

// The run on the map: the baseline run in steps 4 and 5, the run with changes in steps 6 and 7; the layers are added once it has finished.
const visibleRun = computed(() => {
    if (xmc.useCase === undefined || xmc.step < 4) return undefined;
    const run = xmc.step >= 6 ? xmc.rerun : xmc.baseline;
    return run?.execution_state === "succeeded" ? run : undefined;
});
let shownRunId: string | undefined;
let syncing = 0;

async function removeRunLayers(): Promise<void> {
    const id = shownRunId;
    shownRunId = undefined;
    outlineStreets(mapStore.map, undefined, "", []);
    if (id !== undefined && mapStore.map !== undefined) await removeSimulationRunLayers(mapStore, id);
}

async function syncRunLayers(): Promise<void> {
    const run = visibleRun.value;
    const ticket = ++syncing;
    if (run?.id === shownRunId) return;
    await removeRunLayers();
    if (run === undefined) return;
    try {
        await waitForMapStyle(mapStore.map);
        if (ticket !== syncing) return;
        shownRunId = run.id;
        showRunLayers(mapStore, run, run.id === xmc.rerun?.id ? CHANGE_SHOWN : BASELINE_ROLES);
        fitToSimulationBounds(mapStore.map, xmc.bounds ?? run.bounds);
        syncOutline();
    } catch (error) {
        reportDeveloperError("Showing the XmC run layers", error);
    }
}

/** The streets of the pending changes (while fixing) or of the run's own edits (steps 6 and 7) are outlined. */
function syncOutline(): void {
    const run = visibleRun.value;
    if (run === undefined || run.id !== shownRunId) return;
    const compared = run.id === xmc.rerun?.id;
    const ids = (xmc.step === 5 || compared) && xmc.outline ? editedIds(xmc.pending, run, compared) : [];
    outlineStreets(mapStore.map, run, compared ? "avoided_streets_change" : "avoided_streets", ids);
}

watch(() => visibleRun.value?.id, () => { void syncRunLayers(); });
watch([() => xmc.pending, () => xmc.outline, () => xmc.step], syncOutline);

// A share link opens the run read-only at the Index step.
watch(() => route.query, (query) => {
    const shared = route.name === "xmc" ? parseShareQuery(query) : undefined;
    if (shared !== undefined) void xmc.openShared(shared);
}, { immediate: true });

onMounted(async () => {
    xmc.error = false;
    void xmc.loadCity();
    await waitForMapStyle(mapStore.map);
    await showLayer();
});

onBeforeUnmount(() => {
    showing++;
    syncing++;
    void removeRunLayers();
    void removeLayer();
});
</script>

<style scoped>
.scorecard {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.5rem 1.25rem;
    align-items: center;
    padding: 0.75rem 0.85rem;
    border: 1px solid rgb(148 163 184 / 0.25);
    border-radius: 0.5rem;
}

.use-case-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.5rem 0.75rem;
    border-left: 3px solid var(--ui-primary);
    background: rgb(148 163 184 / 0.1);
    border-radius: 0.25rem;
}
</style>
