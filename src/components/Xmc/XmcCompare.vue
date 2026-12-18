<template>
    <div class="grid gap-4">
        <XmcRunProgress v-if="run?.execution_state !== 'succeeded'" :run="run" :title="t('xmc.fix.failed')" />
        <template v-else>
            <section class="grid gap-2" :aria-label="t('xmc.compare.title')">
                <h3 class="text-sm font-semibold text-highlighted">{{ t("xmc.compare.title") }}</h3>
                <p v-if="rows.length === 0" class="text-sm text-muted">{{ t("xmc.compare.none") }}</p>
                <div v-else class="overflow-x-auto">
                    <table class="compare">
                        <thead>
                            <tr>
                                <th>{{ t("xmc.compare.metric") }}</th>
                                <th class="numeric">{{ t("xmc.compare.before") }}</th>
                                <th class="numeric">{{ t("xmc.compare.after") }}</th>
                                <th class="numeric">{{ t("xmc.compare.change") }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="row in rows" :key="row.key">
                                <th scope="row">{{ label(row.key) }}</th>
                                <td class="numeric">{{ formatNumber(row.before, locale) }}</td>
                                <td class="numeric">{{ formatNumber(row.after, locale) }}</td>
                                <td class="numeric" :class="`verdict-${row.verdict}`">
                                    <span class="inline-flex items-center gap-1">
                                        <UIcon v-if="row.verdict !== 'same'" :name="row.verdict === 'better' ? 'i-lucide-trending-up' : 'i-lucide-trending-down'" class="size-3.5" aria-hidden="true" />
                                        {{ row.verdict === "same" ? "—" : `${row.delta > 0 ? "+" : "−"}${formatNumber(Math.abs(row.delta), locale)} ${row.unit === "%" ? "pp" : row.unit}` }}
                                        <span class="sr-only">{{ t(`xmc.compare.${row.verdict}`) }}</span>
                                    </span>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </section>

            <SimulationMapLayerList :owner="run" :outputs="layers" :title="t('xmc.compare.layers')" />
            <USwitch v-if="editedCount > 0" v-model="xmc.outline" :label="t('xmc.compare.outline')" />

            <UButton class="w-fit" icon="i-lucide-gauge" :label="t('xmc.compare.toIndex')" @click="xmc.goTo(7)" />
        </template>
    </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import SimulationMapLayerList from "@components/Geosimulations/SimulationMapLayerList.vue";
import XmcRunProgress from "./XmcRunProgress.vue";
import { useXmcStore } from "@store/xmc";
import { formatNumber } from "@helpers/simulationFormat";
import { figureRows } from "@helpers/xmcRun";
import { CHANGE_ROLES, editedIds, outputOf } from "@helpers/xmcRunLayers";

/** Step 6: before, after and change of the key figures of the run with changes; its change layers and the outline of the edited streets. */
const { t, locale } = useI18n();
const xmc = useXmcStore();
const run = computed(() => xmc.rerun);

const rows = computed(() => figureRows(run.value?.kpis ?? {}));
const layers = computed(() => CHANGE_ROLES.flatMap((role) => (run.value === undefined ? undefined : outputOf(run.value, role)) ?? []));
const editedCount = computed(() => editedIds([], run.value, true).length);

function label(key: string): string {
    const reason = key.startsWith("avoided_km_") ? key.slice("avoided_km_".length) : undefined;
    return reason === undefined ? t(`xmc.figure.${key}`) : t("xmc.figure.avoidedKmReason", { reason: t(`xmc.reason.${reason}`) });
}
</script>

<style scoped>
.compare {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.8rem;
}

.compare th,
.compare td {
    padding: 0.35rem 0.45rem;
    border-bottom: 1px solid rgb(148 163 184 / 0.2);
    text-align: left;
}

.compare thead th {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--ui-text-muted);
}

.compare .numeric {
    text-align: right;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
}

.verdict-better {
    color: var(--ui-success);
    font-weight: 600;
}

.verdict-worse {
    color: var(--ui-error);
    font-weight: 600;
}

.verdict-same {
    color: var(--ui-text-muted);
}
</style>
