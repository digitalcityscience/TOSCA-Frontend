<template>
    <div class="grid gap-4">
        <UAlert v-if="failed" color="warning" variant="subtle" icon="i-lucide-circle-alert" :title="t('xmc.simulationUnavailable')" />
        <section v-else-if="model" class="grid gap-2" :aria-label="t('xmc.setupTitle')">
            <h3 class="text-sm font-semibold text-highlighted">{{ t("xmc.setupTitle") }}</h3>
            <GeoSimulationRunForm :model-id="model.id" embedded />
        </section>
        <USkeleton v-else class="h-40 w-full rounded-lg" />
    </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import GeoSimulationRunForm from "@components/Geosimulations/GeoSimulationRunForm.vue";
import { useGeosimulationStore } from "@store/geosimulation";
import type { XmcUseCase } from "@helpers/xmc";

/** Step 3: the run form of the use case's simulation model. */
const props = defineProps<{ useCase: XmcUseCase }>();
const { t } = useI18n();
const geosimulation = useGeosimulationStore();
const failed = ref(false);

const model = computed(() => geosimulation.models.find((candidate) => candidate.key === props.useCase.simulation_model));

onMounted(async () => {
    try {
        // shortcut: looks the model up in the first page of the list, upgrade when there are more models than one page.
        if (model.value === undefined) await geosimulation.loadModels();
    } catch {
        failed.value = true;
    }
    if (model.value === undefined) failed.value = true;
});
</script>
