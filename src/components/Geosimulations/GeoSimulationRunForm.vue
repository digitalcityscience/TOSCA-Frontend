<template>
    <div class="grid gap-4">
        <USkeleton v-if="loading" class="h-72 w-full rounded-lg" />
        <UAlert v-else-if="loadFailed" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="t('geosimulations.modelUnavailable')" />
        <UAlert
            v-else-if="model && !model.runnable"
            color="warning"
            variant="subtle"
            icon="i-lucide-circle-slash"
            :title="t('geosimulations.newRun.notRunnable')"
        />
        <UAlert
            v-else-if="model && runDenied"
            color="warning"
            variant="subtle"
            icon="i-lucide-lock"
            :title="runDenied"
        />

        <form v-else-if="model" class="grid gap-4" novalidate @submit.prevent="submit('run')">
            <UButton v-if="fromXmc && !embedded" class="w-fit" size="sm" color="neutral" variant="outline" icon="i-lucide-arrow-left" :label="t('xmc.backToXmc')" :to="{ name: 'xmc' }" />
            <div class="grid gap-1">
                <p class="text-xs font-medium uppercase tracking-wide text-muted">{{ model.title }}</p>
                <h2 class="text-xl font-semibold leading-tight text-highlighted">{{ t("geosimulations.newRun.title") }}</h2>
                <p class="text-sm text-toned">{{ t("geosimulations.newRun.intro") }}</p>
            </div>

            <SchemaFormFields :fields="fields" :values="values" :errors="fieldErrors" :layers="referenceLayers" :initial-area="xmc.bounds" @update="setValue" />

            <details class="advanced">
                <summary class="cursor-pointer text-sm font-semibold text-highlighted">{{ t("geosimulations.newRun.advanced") }}</summary>
                <div class="mt-3 grid gap-3">
                    <UFormField name="title" :label="t('geosimulations.newRun.runTitle')" :hint="t('geosimulations.newRun.optional')">
                        <UInput v-model="title" class="w-full" :maxlength="255" :placeholder="model.title" />
                    </UFormField>
                    <UFormField
                        name="seed"
                        :label="t('geosimulations.newRun.seed')"
                        :description="t('geosimulations.newRun.seedHelp')"
                        :hint="t('geosimulations.newRun.optional')"
                    >
                        <UInputNumber v-model="seed" class="w-full" :min="0" :step="1" />
                    </UFormField>
                </div>
            </details>

            <UAlert
                v-if="submitError"
                color="error"
                variant="subtle"
                icon="i-lucide-circle-alert"
                :title="submitError"
                :description="otherErrors.join(' ')"
            />

            <div class="flex flex-wrap items-center gap-3">
                <UButton
                    type="submit"
                    icon="i-lucide-play"
                    :loading="submitting === 'run'"
                    :disabled="submitting !== undefined"
                    :label="t('geosimulations.newRun.start')"
                />
                <UButton color="neutral" variant="ghost" :label="t('geosimulations.newRun.reset')" @click="reset" />
            </div>

            <section v-if="canCompareConstruction && !embedded" class="construction-compare">
                <div class="grid gap-0.5">
                    <h3 class="text-sm font-semibold text-highlighted">{{ t("geosimulations.newRun.constructionTitle") }}</h3>
                    <p class="text-xs text-muted">{{ t("geosimulations.newRun.constructionHelp") }}</p>
                </div>
                <UButton
                    class="w-fit"
                    icon="i-lucide-construction"
                    color="neutral"
                    variant="outline"
                    :loading="submitting === 'construction'"
                    :disabled="submitting !== undefined"
                    :label="t('geosimulations.newRun.constructionCompare')"
                    @click="submit('construction')"
                />
            </section>
            <section v-if="editsField" class="construction-compare">
                <div class="grid gap-0.5">
                    <h3 class="text-sm font-semibold text-highlighted">{{ t("geosimulations.newRun.editsTitle") }}</h3>
                    <p class="text-xs text-muted">{{ t("geosimulations.newRun.editsHelp", { seed: COMPARE_SEED }) }}</p>
                </div>
                <UButton
                    class="w-fit"
                    icon="i-lucide-git-compare"
                    color="neutral"
                    variant="outline"
                    :loading="submitting === 'edits'"
                    :disabled="submitting !== undefined || !hasEdits"
                    :label="t('geosimulations.newRun.editsCompare')"
                    @click="submit('edits')"
                />
            </section>
            <p class="text-xs text-muted">{{ t("geosimulations.newRun.anonymousNote") }}</p>
        </form>
    </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import {
    type SimulationModelDetail,
    StartRunError,
    useGeosimulationStore,
} from "@store/geosimulation";
import {
    initialParameterValues,
    type ParameterProblem,
    type ParameterValue,
    parameterFields,
    serverParameterErrors,
    submittedParameters,
    validateParameterValues,
} from "@helpers/simulationParameters";
import { rememberRun } from "@helpers/simulationMyRuns";
import { runAccessDenial } from "@helpers/simulationRunAccess";
import { useAuth } from "../../auth/session";
import { formatNumber } from "@helpers/simulationFormat";
import SchemaFormFields from "@components/Base/SchemaFormFields.vue";
import type { MapReferenceLayer } from "@components/Map/Input/useMapInputTool";
import { useMapStore } from "@store/map";
import { useXmcStore } from "@store/xmc";
import { changeSetSize } from "@helpers/featureEdits";
import {
    addReferenceLayer,
    buildSimulationSource,
    buildSimulationStyleLayers,
    hasReferenceData,
    msUntilRefresh,
    referenceLayersOwner,
    simulationSourceId,
    removeSimulationRunLayers,
    waitForMapStyle,
} from "@helpers/geosimulationLayers";
import { reportDeveloperError } from "@helpers/userFacingError";

/** `embedded`: shown inside the XmC stepper; its runs open with `?from=xmc` so their page leads back to it. */
const props = defineProps<{ modelId: string; embedded?: boolean }>();
const { t, locale } = useI18n();
const router = useRouter();
const route = useRoute();
const geosimulation = useGeosimulationStore();
const mapStore = useMapStore();
const xmc = useXmcStore();
/** Baseline and changed run share this seed unless the user sets one, so only the changes differ. */
const COMPARE_SEED = 42;

const model = ref<SimulationModelDetail>();
const auth = useAuth();
const runDenied = computed(() => {
    const reason = model.value ? runAccessDenial(model.value, auth.isAuthenticated.value) : undefined;
    return reason === undefined ? undefined : t(`geosimulations.newRun.denied.${reason}`, { organization: model.value?.organization.name ?? "" });
});
const loading = ref(false);
const loadFailed = ref(false);
const submitting = ref<"run" | "construction" | "edits">();
const submitError = ref("");
const otherErrors = ref<string[]>([]);
const serverErrors = ref<Record<string, string>>({});
const problems = ref<Record<string, ParameterProblem>>({});
const values = reactive<Record<string, ParameterValue>>({});
const title = ref("");
const seed = ref<number | null>(null);

/** Inside XmC the changes come from the Fix step, so the network edit input and the with/without runs are left out. */
const fields = computed(() => parameterFields(model.value?.parameter_schema).filter((field) => !(props.embedded && field.kind === "feature-edits")));
const fromXmc = computed(() => props.embedded || route.query.from === "xmc");
const origin = computed(() => fromXmc.value ? { from: "xmc" } : {});
/** The XmC selection as `study_area`, when the model takes one; models without the property never see it. */
const xmcStudyArea = computed(() => {
    const properties = model.value?.parameter_schema?.properties as Record<string, unknown> | undefined;
    return fromXmc.value && properties !== undefined && "study_area" in properties ? xmc.studyArea : undefined;
});
/** The model has a boolean `construction` parameter: offer the with/without comparison. */
const canCompareConstruction = computed(() =>
    fields.value.some((field) => field.name === "construction" && field.kind === "boolean")
);

/** The `feature-edits` input (the model's editable network), for the with/without-changes rerun. */
const editsField = computed(() => fields.value.find((field) => field.kind === "feature-edits"));
const hasEdits = computed(() => {
    const value = editsField.value === undefined ? null : values[editsField.value.name];
    return typeof value === "object" && value !== null && !Array.isArray(value) && changeSetSize(value as never) > 0;
});

function setValue(name: string, value: ParameterValue): void {
    values[name] = value;
    // A changed field drops its old error until the next submit.
    delete problems.value[name];
    delete serverErrors.value[name];
}

function reset(): void {
    Object.keys(values).forEach((name) => delete values[name]);
    Object.assign(values, initialParameterValues(fields.value, model.value?.default_parameters));
    if (xmcStudyArea.value !== undefined && fields.value.some((field) => field.name === "study_area")) values.study_area = xmcStudyArea.value as unknown as ParameterValue;
    title.value = "";
    seed.value = null;
    problems.value = {};
    serverErrors.value = {};
    submitError.value = "";
    otherErrors.value = [];
}

function fieldError(name: string): string | undefined {
    const problem = problems.value[name];
    if (problem !== undefined) {
        return t(`geosimulations.newRun.problem.${problem.code}`, "limit" in problem ? { limit: formatNumber(problem.limit, locale.value) } : {});
    }
    return serverErrors.value[name];
}
const fieldErrors = computed(() => Object.fromEntries(fields.value.map((field) => [field.name, fieldError(field.name)])));

/** Reference layers the form's `feature-select` / `feature-edits` inputs use, shown on the map while the form is open. */
const referenceLayers = ref<Record<string, MapReferenceLayer>>({});
const shownReferences = ref<string>();
let unmounted = false;

let referenceRefreshTimer: ReturnType<typeof setTimeout> | undefined;

/** The used reference layers that have data (the others show "not available" in their input). */
function drawableReferences(detail: SimulationModelDetail) {
    const used = new Set(fields.value.map((field) => field.layer).filter((id) => id !== undefined && id !== ""));
    return (detail.reference_layers ?? []).filter((layer) => used.has(layer.id)).filter(hasReferenceData);
}

/** Milliseconds until the first presigned tiles URL needs refreshing (see `msUntilRefresh`). */
function referenceRefreshDelay(detail: SimulationModelDetail): number | undefined {
    const delays = drawableReferences(detail).map((layer) => msUntilRefresh(layer.tiles_url_expires_at)).filter((ms) => ms !== undefined);
    return delays.length > 0 ? Math.min(...delays) : undefined;
}

/** Re-fetch the model before its tiles URLs expire and point the sources at the fresh ones. */
function scheduleReferenceRefresh(detail: SimulationModelDetail): void {
    if (referenceRefreshTimer !== undefined) clearTimeout(referenceRefreshTimer);
    const delay = referenceRefreshDelay(detail);
    if (delay === undefined) return;
    referenceRefreshTimer = setTimeout(() => {
        geosimulation.loadModel(detail.id).then((fresh) => {
            if (unmounted || shownReferences.value !== fresh.id) return;
            for (const layer of drawableReferences(fresh)) {
                mapStore.map?.getSource(simulationSourceId(referenceLayersOwner(fresh.id), layer.id))?.setUrl?.(buildSimulationSource({ url: layer.tiles_url }).url);
            }
            scheduleReferenceRefresh(fresh);
        }).catch((error: unknown) => reportDeveloperError("Refreshing simulation reference layer URLs", error));
    }, delay);
}

async function showReferenceLayers(detail: SimulationModelDetail): Promise<void> {
    if (drawableReferences(detail).length === 0 || mapStore.map === undefined) return;
    try {
        // An expired presigned URL (form opened from a stale model) is fetched again first.
        const fresh = referenceRefreshDelay(detail) === 0 ? await geosimulation.loadModel(detail.id) : detail;
        await waitForMapStyle(mapStore.map);
        if (unmounted || model.value?.id !== detail.id) return;
        shownReferences.value = detail.id;
        referenceLayers.value = Object.fromEntries(drawableReferences(fresh).map((layer) => {
            const sourceId = addReferenceLayer(mapStore, detail.id, layer);
            return [layer.id, {
                sourceId,
                sourceLayer: layer.source_layer,
                layerIds: buildSimulationStyleLayers({ style: layer.style, source_layer: layer.source_layer }, sourceId).map((style) => style.id),
                idProperty: layer.idProperty,
                geometryType: layer.geometryType,
                editable: layer.editable,
                bounds: layer.bounds,
            }];
        }));
        scheduleReferenceRefresh(fresh);
    } catch (error) {
        reportDeveloperError("Showing simulation reference layers", error);
    }
}

async function hideReferenceLayers(): Promise<void> {
    if (referenceRefreshTimer !== undefined) clearTimeout(referenceRefreshTimer);
    const modelId = shownReferences.value;
    referenceLayers.value = {};
    shownReferences.value = undefined;
    if (modelId !== undefined && mapStore.map !== undefined) await removeSimulationRunLayers(mapStore, referenceLayersOwner(modelId));
}

/** Start one run, or (``construction``) the same run without and with construction sites. */
async function submit(mode: "run" | "construction" | "edits"): Promise<void> {
    if (model.value === undefined) return;
    serverErrors.value = {};
    submitError.value = "";
    otherErrors.value = [];
    problems.value = validateParameterValues(fields.value, values, referenceLayers.value);
    if (Object.keys(problems.value).length > 0) return;
    submitting.value = mode;
    const parameters: Record<string, ParameterValue> = { ...(xmcStudyArea.value === undefined ? {} : { study_area: xmcStudyArea.value as unknown as ParameterValue }), ...submittedParameters(values) };
    const customTitle = title.value.trim();
    try {
        if (mode === "edits" && editsField.value !== undefined) {
            // No comparison endpoint for this model: two runs, same seed, the second with the changes.
            const { [editsField.value.name]: _edits, ...unchanged } = parameters;
            const runSeed = seed.value ?? COMPARE_SEED;
            const baseline = await geosimulation.startRun(model.value.id, { parameters: unchanged, seed: runSeed, ...(customTitle !== "" ? { title: `${customTitle} (${t("geosimulations.newRun.baseline")})` } : {}) });
            const candidate = await geosimulation.startRun(model.value.id, { parameters, seed: runSeed, ...(customTitle !== "" ? { title: customTitle } : {}) });
            [baseline, candidate].forEach((run) => rememberRun({ id: run.id, modelId: model.value!.id, title: run.title, startedAt: run.created_at, kind: "run" }));
            await router.push({ name: "geosimulation-run", params: { runId: candidate.id }, query: { baseline: baseline.id, ...origin.value } });
            return;
        }
        if (mode === "construction") {
            const comparison = await geosimulation.startComparison(model.value.id, {
                baseline: { parameters: { ...parameters, construction: false } },
                candidate: { parameters: { ...parameters, construction: true } },
                seed: seed.value,
                title: customTitle !== "" ? customTitle : t("geosimulations.newRun.constructionRunTitle", {
                    agents: formatNumber(Number(parameters.agents ?? 0), locale.value),
                }),
            });
            rememberRun({
                id: comparison.id,
                modelId: model.value.id,
                title: comparison.title,
                startedAt: comparison.created_at,
                kind: "comparison",
            });
            await router.push({
                name: "geosimulation-comparison",
                params: { comparisonId: comparison.id },
                query: { ...(comparison.reused ? { reused: "1" } : {}), ...origin.value },
            });
            return;
        }
        // Inside XmC the second run must use the first run's seed, so one is always set.
        const runSeed = props.embedded ? seed.value ?? COMPARE_SEED : seed.value;
        const run = await geosimulation.startRun(model.value.id, {
            parameters,
            seed: runSeed,
            ...(customTitle !== "" ? { title: customTitle } : {}),
        });
        rememberRun({ id: run.id, modelId: model.value.id, title: run.title, startedAt: run.created_at, kind: "run" });
        if (props.embedded) {
            xmc.beginBaseline(run.id, { modelId: model.value.id, parameters, seed: runSeed });
            return;
        }
        await router.push({
            name: "geosimulation-run",
            params: { runId: run.id },
            query: { ...(run.reused ? { reused: "1" } : {}), ...origin.value },
        });
    } catch (error) {
        if (!(error instanceof StartRunError)) throw error;
        const split = serverParameterErrors(error.parameterErrors, fields.value);
        serverErrors.value = split.byField;
        otherErrors.value = split.other;
        if (error.status === 429) {
            const minutes = Math.max(1, Math.ceil((error.retryAfterSeconds ?? 60) / 60));
            submitError.value = t("geosimulations.newRun.quota", { detail: error.message, minutes });
        } else if (error.status === 400) {
            submitError.value = t("geosimulations.newRun.invalid");
        } else {
            submitError.value = error.status === 0 ? error.message : t("geosimulations.newRun.failed", { detail: error.message });
        }
    } finally {
        submitting.value = undefined;
    }
}

watch(() => props.modelId, async (modelId) => {
    loading.value = true;
    loadFailed.value = false;
    try {
        await hideReferenceLayers();
        model.value = await geosimulation.loadModel(modelId);
        reset();
        // Back from a run to Set up shows what was submitted.
        if (props.embedded && xmc.setup?.modelId === modelId) {
            const names = new Set(fields.value.map((field) => field.name));
            Object.entries(xmc.setup.parameters).filter(([name]) => names.has(name)).forEach(([name, value]) => { values[name] = value as ParameterValue; });
            seed.value = xmc.setup.seed;
        }
        void showReferenceLayers(model.value);
    } catch {
        loadFailed.value = true;
    } finally {
        loading.value = false;
    }
}, { immediate: true });
onBeforeUnmount(() => {
    unmounted = true;
    void hideReferenceLayers();
});
</script>

<style scoped>
.construction-compare {
    display: grid;
    gap: 0.6rem;
    padding: 0.75rem 0.85rem;
    border: 1px dashed rgb(148 163 184 / 0.4);
    border-radius: 0.5rem;
}

.advanced {
    padding: 0.6rem 0.75rem;
    border: 1px solid rgb(148 163 184 / 0.2);
    border-radius: 0.4rem;
}
</style>
