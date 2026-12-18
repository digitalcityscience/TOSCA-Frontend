<template>
    <div class="grid gap-4">
        <template v-if="run?.execution_state === 'succeeded'">
            <section class="grid gap-1.5" :aria-label="t('xmc.baseline.avoided')">
                <h3 class="text-sm font-semibold text-highlighted">{{ t("xmc.baseline.avoided") }}</h3>
                <p v-if="reasons.length === 0" class="text-sm text-muted">{{ t("xmc.baseline.noAvoided") }}</p>
                <ul v-else class="grid gap-1">
                    <li v-for="item in reasons" :key="item.reason" class="flex items-center gap-2 text-sm">
                        <span class="size-2.5 shrink-0 rounded-full" :style="{ background: colors[item.reason] ?? '#9ca3af' }" aria-hidden="true" />
                        <span>{{ t(`xmc.reason.${item.reason}`) }}</span>
                        <span class="ml-auto tabular-nums">{{ formatNumber(item.km, locale) }} km</span>
                    </li>
                </ul>
                <p class="text-sm"><span class="text-muted">{{ t("xmc.baseline.noRoute") }}:</span> <span class="font-semibold tabular-nums">{{ formatNumber(run.kpis.unreachable_trips ?? 0, locale) }}</span></p>
            </section>

            <section class="grid gap-1.5" :aria-label="t('xmc.baseline.figures')">
                <h3 class="text-sm font-semibold text-highlighted">{{ t("xmc.baseline.figures") }}</h3>
                <dl class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-sm">
                    <template v-for="figure in figures" :key="figure.key">
                        <dt class="text-muted">{{ t(`xmc.figure.${figure.key}`) }}</dt>
                        <dd class="text-right tabular-nums">{{ formatNumber(figure.value, locale) }} {{ figure.unit }}</dd>
                    </template>
                </dl>
            </section>

            <SimulationMapLayerList :owner="run" :outputs="layers" :title="t('xmc.baseline.layers')" />

            <UButton class="w-fit" icon="i-lucide-pencil-ruler" :label="t('xmc.baseline.toFix')" @click="xmc.goTo(5)" />
        </template>
        <template v-else>
            <XmcRunProgress :run="run" />
            <UButton v-if="run?.execution_state === 'failed'" class="w-fit" size="sm" color="neutral" variant="outline" icon="i-lucide-arrow-left" :label="t('xmc.run.backToSetup')" @click="xmc.goTo(3)" />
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
import { avoidedByReason, figureValues, reasonColors } from "@helpers/xmcRun";
import { BASELINE_ROLES, outputOf } from "@helpers/xmcRunLayers";

/** Step 4: progress of the baseline run, then what it shows: avoided kilometres per reason, cyclists with no route, key figures, map layers. */
const { t, locale } = useI18n();
const xmc = useXmcStore();
const run = computed(() => xmc.baseline);

const reasons = computed(() => avoidedByReason(run.value?.kpis ?? {}));
const colors = computed(() => reasonColors(run.value?.outputs ?? []));
const figures = computed(() => figureValues(run.value?.kpis ?? {}).filter((figure) => figure.key !== "unreachable_trips"));
const layers = computed(() => BASELINE_ROLES.flatMap((role) => (run.value === undefined ? undefined : outputOf(run.value, role)) ?? []));
</script>
