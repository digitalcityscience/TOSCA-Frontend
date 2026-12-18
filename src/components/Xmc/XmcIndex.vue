<template>
    <div class="grid gap-4">
        <UAlert v-if="xmc.runProblem" color="warning" variant="subtle" icon="i-lucide-circle-alert" :title="t(`xmc.index.${xmc.runProblem}`)" />
        <XmcRunProgress v-else-if="run?.execution_state !== 'succeeded'" :run="run" />
        <template v-else>
            <p v-if="xmc.readOnly" class="text-xs text-muted">{{ t("xmc.index.readOnly") }} {{ t("xmc.index.sharedNote") }}</p>
            <UAlert v-if="xmc.selection.length === 0" color="warning" variant="subtle" icon="i-lucide-circle-alert" :title="t('xmc.index.noUnits')" />

            <section class="grid gap-1.5" :aria-label="t('xmc.index.title')">
                <h3 class="text-sm font-semibold text-highlighted">{{ t("xmc.index.title") }}</h3>
                <ul class="grid gap-1.5">
                    <li v-for="score in scores" :key="score.id" class="move" :class="{ 'font-semibold': score.id === 'xmc' }">
                        <span class="min-w-0 truncate">{{ score.title }}</span>
                        <span class="flex items-center gap-1.5">
                            <XmcScore :value="score.before" />
                            <UIcon name="i-lucide-arrow-right" class="size-3.5 text-muted" aria-hidden="true" />
                            <XmcScore :value="score.after" />
                        </span>
                    </li>
                </ul>
            </section>

            <section class="grid gap-1.5" :aria-label="t('xmc.index.kpis')">
                <h3 class="text-sm font-semibold text-highlighted">{{ t("xmc.index.kpis") }}</h3>
                <p v-if="moved.length === 0" class="text-sm text-muted">{{ t("xmc.index.noMove") }}</p>
                <ul v-else class="grid gap-1.5">
                    <li v-for="kpi in moved" :key="kpi.column" class="move text-sm">
                        <span class="min-w-0">{{ kpi.title }}</span>
                        <span class="flex items-center gap-1.5">
                            <XmcScore :value="kpi.before" />
                            <UIcon name="i-lucide-arrow-right" class="size-3.5 text-muted" aria-hidden="true" />
                            <XmcScore :value="kpi.after" />
                        </span>
                    </li>
                </ul>
            </section>

            <XmcSolutions />
        </template>

        <div class="flex flex-wrap gap-2">
            <UButton v-if="!xmc.readOnly && run?.execution_state === 'succeeded'" icon="i-lucide-pencil-ruler" :label="t('xmc.index.tryAnother')" @click="xmc.goTo(5)" />
            <UButton v-if="run?.execution_state === 'succeeded' && !xmc.runProblem" color="neutral" variant="outline" icon="i-lucide-git-compare" :label="t('xmc.index.compare')" @click="xmc.goTo(6)" />
            <UButton v-if="run?.execution_state === 'succeeded' && !xmc.runProblem" color="neutral" variant="outline" icon="i-lucide-link" :label="t('xmc.index.copyLink')" @click="copyLink" />
            <UButton color="neutral" variant="outline" icon="i-lucide-check" :label="t('xmc.index.finish')" @click="xmc.openUseCase(undefined)" />
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import XmcRunProgress from "./XmcRunProgress.vue";
import XmcScore from "./XmcScore.vue";
import XmcSolutions from "./XmcSolutions.vue";
import { useXmcStore } from "@store/xmc";
import { useToast } from "@helpers/toast";
import { movedKpis, rowWithRun, scoreMoves, shareQuery } from "@helpers/xmcRun";

/** Step 7: index and XmC score of the selected units before and after: the run's XmC key figures replace the matching KPI columns, all other KPIs stay. */
const { t } = useI18n();
const router = useRouter();
const toast = useToast();
const xmc = useXmcStore();
const run = computed(() => xmc.rerun);

const before = computed(() => rowWithRun(xmc.row, run.value?.kpis ?? {}, true));
const after = computed(() => rowWithRun(xmc.row, run.value?.kpis ?? {}, false));
const scores = computed(() => scoreMoves(before.value, after.value, xmc.indices, xmc.checked, t("xmc.xmcScore")));
const moved = computed(() => movedKpis(before.value, after.value, xmc.indices));

async function copyLink(): Promise<void> {
    if (run.value === undefined) return;
    // The whole collection; a list without the shown run (it was removed) falls back to that run alone.
    const shown = { runId: run.value.id, unitIds: xmc.selection.map((unit) => String(unit.row.statgebiet)) };
    const href = router.resolve({ name: "xmc", query: shareQuery(xmc.solutions.length > 0 ? xmc.solutions : [shown]) }).href;
    await navigator.clipboard.writeText(new URL(href, window.location.origin).toString());
    toast.add({ severity: "success", summary: t("xmc.index.copied"), detail: t("xmc.index.copiedDetail"), life: 4000 });
}
</script>

<style scoped>
.move {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
}
</style>
