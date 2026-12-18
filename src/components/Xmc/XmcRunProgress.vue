<template>
    <UAlert
        v-if="run?.execution_state === 'failed'"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="title ?? t('xmc.run.failed')"
        :description="run.execution?.error || t('xmc.run.failedUnknown')"
    />
    <div v-else class="progress" aria-live="polite">
        <UIcon name="i-lucide-loader-circle" class="mt-0.5 size-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
        <p class="text-sm">{{ run?.execution?.message || t("xmc.run.running") }}</p>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type { SimulationRunDetail } from "@store/geosimulation";

/** A run that is queued, running or failed (the run page's progress, inside the stepper). The run is not loaded yet before its first poll. */
defineProps<{ run?: SimulationRunDetail; title?: string }>();
const { t } = useI18n();
</script>

<style scoped>
.progress {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    padding: 0.75rem 0.85rem;
    border: 1px solid rgb(148 163 184 / 0.25);
    border-radius: 0.5rem;
}
</style>
