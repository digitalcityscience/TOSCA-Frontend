<template>
    <section v-if="columns.length >= 2" class="grid gap-1.5" :aria-label="t('xmc.solutions.title')">
        <h3 class="text-sm font-semibold text-highlighted">{{ t("xmc.solutions.title") }}</h3>
        <p v-if="differs" class="text-xs text-warning">{{ t("xmc.solutions.notComparable") }}</p>
        <div class="overflow-x-auto">
            <table class="solutions">
                <thead>
                    <tr>
                        <th class="sticky-first" />
                        <th v-for="(column, position) in columns" :key="column.runId" :class="{ shown: column.runId === xmc.rerunId }" :aria-current="column.runId === xmc.rerunId ? 'true' : undefined">
                            <div class="flex items-start justify-between gap-1">
                                <button type="button" class="min-w-0 text-left" :title="column.title || t('xmc.solutions.show')" @click="void xmc.showSolution(column.runId)">
                                    <span class="block truncate font-semibold text-highlighted">{{ name(column, position) }}</span>
                                    <span class="block text-xs font-normal text-muted">{{ t("xmc.solutions.places", { ids: column.unitIds.join(", ") }, column.unitIds.length) }} · {{ t("xmc.solutions.streets", { count: streets(column) }, streets(column)) }}</span>
                                    <span v-if="column.runId === xmc.rerunId" class="block text-xs font-normal text-primary">{{ t("xmc.solutions.shown") }}</span>
                                </button>
                                <UButton v-if="!xmc.readOnly" size="xs" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="t('xmc.solutions.remove', { name: name(column, position) })" @click="xmc.removeSolution(column.runId)" />
                            </div>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(score, position) in columns[0]?.scores ?? []" :key="score.id" :class="{ 'font-semibold': score.id === 'xmc' }">
                        <th scope="row" class="sticky-first">{{ score.title }}</th>
                        <td v-for="column in columns" :key="column.runId">
                            <span class="inline-flex items-center gap-1">
                                <XmcScore :value="column.scores[position]?.before" />
                                <UIcon name="i-lucide-arrow-right" class="size-3.5 text-muted" aria-hidden="true" />
                                <XmcScore :value="column.scores[position]?.after" />
                            </span>
                        </td>
                    </tr>
                    <tr v-for="key in figureKeys" :key="key">
                        <th scope="row" class="sticky-first">{{ label(key) }}</th>
                        <td v-for="column in columns" :key="column.runId" class="numeric">
                            <template v-if="figureOf(column, key)">
                                {{ formatNumber(figureOf(column, key)!.after, locale) }}
                                <span :class="`verdict-${figureOf(column, key)!.verdict}`">{{ change(figureOf(column, key)!) }}</span>
                                <span class="sr-only">{{ t(`xmc.compare.${figureOf(column, key)!.verdict}`) }}</span>
                            </template>
                            <template v-else>—</template>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
    </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import XmcScore from "./XmcScore.vue";
import { useXmcStore } from "@store/xmc";
import { formatNumber } from "@helpers/simulationFormat";
import { notComparable, solutionColumns, type FigureRow, type SolutionColumn } from "@helpers/xmcRun";

/** Collection of solutions (two or more): one column per solution, XmC and index scores before and after, then the key figures after and their change. */
const { t, locale } = useI18n();
const xmc = useXmcStore();

const columns = computed(() => solutionColumns(xmc.solutions, xmc.solutionRuns, xmc.cityRows, xmc.indices, xmc.checked, t("xmc.xmcScore")));
const figureKeys = computed(() => [...new Set(columns.value.flatMap((column) => column.figures.map((figure) => figure.key)))]);
const differs = computed(() => notComparable(xmc.solutions, xmc.solutionRuns));

const figureOf = (column: SolutionColumn, key: string): FigureRow | undefined => column.figures.find((figure) => figure.key === key);
const change = (figure: FigureRow): string => figure.verdict === "same" ? "—" : `${figure.delta > 0 ? "+" : "−"}${formatNumber(Math.abs(figure.delta), locale.value)} ${figure.unit === "%" ? "pp" : figure.unit}`;

// Runs of one session share a title, so the number tells solutions apart.
const name = (_column: SolutionColumn, position: number): string => t("xmc.solutions.solution", { n: position + 1 });
const streets = (column: SolutionColumn): number => ((xmc.solutionRuns[column.runId]?.parameters.network_edits as { updated?: unknown[] } | undefined)?.updated ?? []).length;

function label(key: string): string {
    const reason = key.startsWith("avoided_km_") ? key.slice("avoided_km_".length) : undefined;
    return reason === undefined ? t(`xmc.figure.${key}`) : t("xmc.figure.avoidedKmReason", { reason: t(`xmc.reason.${reason}`) });
}
</script>

<style scoped>
.solutions {
    border-collapse: separate;
    border-spacing: 0;
    font-size: 0.8rem;
}

.solutions th,
.solutions td {
    min-width: 9rem;
    padding: 0.35rem 0.45rem;
    border-bottom: 1px solid rgb(148 163 184 / 0.2);
    text-align: left;
    vertical-align: top;
    white-space: nowrap;
}

.solutions .sticky-first {
    position: sticky;
    left: 0;
    z-index: 1;
    min-width: 8rem;
    max-width: 10rem;
    background: var(--ui-bg);
    white-space: normal;
}

.solutions .shown {
    border-bottom: 2px solid var(--ui-primary);
    background: rgb(148 163 184 / 0.1);
}

.solutions .numeric {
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
