<template>
    <span v-if="value === undefined" class="text-muted">—</span>
    <span v-else class="chip" :style="{ background: BAND_COLORS[band], color: band === 'moderate' ? '#1f2937' : '#fff' }" :title="t(`xmc.band.${band}`)">{{ value }}</span>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { BAND_COLORS, bandOf } from "@helpers/xmc";

/** A score as a chip in the colour of its band, so the band shows without reading the number. */
const props = defineProps<{ value?: number }>();
const { t } = useI18n();
const band = computed(() => bandOf(props.value ?? 0));
</script>

<style scoped>
.chip {
    min-width: 2rem;
    padding: 0.05rem 0.45rem;
    border-radius: 999px;
    font-size: 0.8rem;
    font-weight: 600;
    text-align: center;
    font-variant-numeric: tabular-nums;
}
</style>
