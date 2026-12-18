<template>
    <section class="grid gap-1.5" :aria-label="t('xmc.pinned')">
        <h3 class="text-sm font-semibold text-highlighted">{{ t("xmc.pinned") }}</h3>
        <ul class="grid gap-1">
            <li v-for="kpi in kpis" :key="kpi.column" class="pinned" :class="{ weak: kpi.band !== 'good' }" :style="{ borderColor: kpi.band && kpi.band !== 'good' ? BAND_COLORS[kpi.band] : 'transparent' }">
                <button type="button" class="pick text-sm" :aria-pressed="xmc.column === kpi.column" @click="xmc.column = kpi.column">{{ kpi.title }}</button>
                <XmcScore class="ml-auto shrink-0" :value="kpi.score" />
            </li>
        </ul>
    </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useXmcStore } from "@store/xmc";
import { BAND_COLORS, triggerKpis, type XmcRow, type XmcUseCase } from "@helpers/xmc";
import XmcScore from "./XmcScore.vue";

/** The KPIs that triggered the use case stay on top of its steps, weak ones highlighted. */
const props = defineProps<{ useCase: XmcUseCase; row: XmcRow }>();
const { t } = useI18n();
const xmc = useXmcStore();
const kpis = computed(() => triggerKpis(props.useCase, props.row));
</script>

<style scoped>
.pinned {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.2rem 0.5rem;
    border-left: 3px solid transparent;
    border-radius: 0.25rem;
}

.pinned.weak {
    background: rgb(148 163 184 / 0.12);
}

.pick {
    text-align: left;
}

.pick:hover,
.pick[aria-pressed="true"] {
    color: var(--ui-primary);
    text-decoration: underline;
}
</style>
