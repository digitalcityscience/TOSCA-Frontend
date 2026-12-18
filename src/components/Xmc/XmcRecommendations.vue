<template>
    <section class="grid gap-2" :aria-label="t('xmc.recommended')">
        <h3 class="text-sm font-semibold text-highlighted">{{ t("xmc.recommended") }}</h3>
        <p v-if="cards.length === 0" class="text-sm text-muted">{{ t("xmc.allGood") }}</p>
        <div v-for="card in cards" :key="card.useCase.id" class="use-case">
            <p class="text-sm font-semibold text-highlighted">{{ card.useCase.title }}</p>
            <p class="text-xs text-muted">{{ t("xmc.triggeredBy") }}</p>
            <ul class="grid gap-1">
                <li v-for="kpi in card.kpis" :key="kpi.column" class="flex items-center gap-2 text-sm">
                    <span class="min-w-0">{{ kpi.title }}</span>
                    <XmcScore class="ml-auto shrink-0" :value="kpi.score" />
                </li>
            </ul>
            <UButton class="w-fit" size="sm" icon="i-lucide-arrow-right" :label="t('xmc.startUseCase')" @click="start(card.useCase)" />
        </div>
    </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useXmcStore } from "@store/xmc";
import { useToast } from "@helpers/toast";
import { recommendedUseCases, triggerKpis, type XmcRow, type XmcUseCase } from "@helpers/xmc";
import XmcScore from "./XmcScore.vue";

/** The use cases the selection's weak KPIs point to, each with those KPIs, always beside the panel. */
const props = defineProps<{ row: XmcRow }>();
const { t } = useI18n();
const xmc = useXmcStore();
const toast = useToast();

const cards = computed(() => recommendedUseCases(props.row).map((useCase) => ({
    useCase,
    kpis: triggerKpis(useCase, props.row).filter((kpi) => kpi.band !== undefined && kpi.band !== "good"),
})));

/** Open the use case, or say that it is not built yet. */
function start(useCase: XmcUseCase): void {
    if (!useCase.available) {
        toast.add({ severity: "info", summary: t("xmc.comingSoon"), detail: t("xmc.comingSoonDetail", { name: useCase.title }), life: 5000 });
        return;
    }
    xmc.openUseCase(useCase);
}
</script>

<style scoped>
.use-case {
    display: grid;
    gap: 0.4rem;
    padding: 0.6rem 0.75rem;
    border: 1px solid rgb(148 163 184 / 0.25);
    border-radius: 0.4rem;
}
</style>
