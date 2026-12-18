<template>
    <div class="index">
        <div class="flex items-center gap-2">
            <UCheckbox
                :model-value="xmc.checked.includes(index.id)"
                :aria-label="t('xmc.includeIndex', { name: index.title })"
                @update:model-value="toggle"
            />
            <button type="button" class="pick min-w-0 flex-1 font-semibold" :aria-pressed="xmc.column === index.id" @click="xmc.column = index.id">
                {{ index.title }}
            </button>
            <XmcScore :value="indexScore(index, row)" />
            <UButton
                square
                size="xs"
                color="neutral"
                variant="ghost"
                :icon="open ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
                :aria-expanded="open"
                :aria-label="t(open ? 'xmc.collapse' : 'xmc.expand', { name: index.title })"
                @click="open = !open"
            />
        </div>
        <ul class="mt-1 flex flex-wrap gap-x-3 pl-7 text-xs text-muted">
            <li v-for="band in BANDS" :key="band" class="flex items-center gap-1">
                <span class="size-2 rounded-full" :style="{ background: BAND_COLORS[band] }" aria-hidden="true" />
                {{ t(`xmc.bandCount.${band}`, { count: counts[band] }) }}
            </li>
        </ul>
        <div v-if="open" class="mt-2 grid gap-2 pl-7">
            <section v-for="group in groups" :key="group.parameter.id" class="grid gap-0.5">
                <h4 class="text-xs font-medium text-muted"><span class="uppercase tracking-wide">{{ group.parameter.id }}</span> · {{ group.parameter.title }}</h4>
                <ul class="grid gap-0.5">
                    <li v-for="kpi in group.kpis" :key="kpi.column" class="kpi" :style="{ borderColor: kpi.band && kpi.band !== 'good' ? BAND_COLORS[kpi.band] : 'transparent' }">
                        <button type="button" class="pick text-sm" :aria-pressed="xmc.column === kpi.column" @click="xmc.column = kpi.column">{{ kpi.title }}</button>
                        <XmcScore class="ml-auto shrink-0" :value="kpi.score" />
                    </li>
                </ul>
            </section>
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useXmcStore } from "@store/xmc";
import { BAND_COLORS, bandCounts, type Band, indexScore, parameterGroups, type XmcIndex, type XmcRow } from "@helpers/xmc";
import XmcScore from "./XmcScore.vue";

/** One index: score, how many KPIs are in each band, and (opened) its KPIs by parameter, weakest first. */
const props = defineProps<{ index: XmcIndex; row: XmcRow }>();
const BANDS: Band[] = ["low", "moderate", "good"];
const { t } = useI18n();
const xmc = useXmcStore();
const open = ref(false);
const counts = computed(() => bandCounts(props.index, props.row));
const groups = computed(() => parameterGroups(props.index, props.row));

function toggle(): void {
    xmc.checked = xmc.checked.includes(props.index.id) ? xmc.checked.filter((other) => other !== props.index.id) : [...xmc.checked, props.index.id];
}
</script>

<style scoped>
.index {
    padding: 0.5rem 0.65rem;
    border: 1px solid rgb(148 163 184 / 0.2);
    border-radius: 0.4rem;
}

.kpi {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding-left: 0.4rem;
    border-left: 3px solid transparent;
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
