<template>
    <div class="grid gap-3">
        <component
            :is="section.group === '' ? 'div' : 'fieldset'"
            v-for="section in sections"
            :key="section.group"
            class="grid gap-3"
            :class="{ 'field-group': section.group !== '' }"
        >
            <legend v-if="section.group !== ''" class="px-1 text-sm font-semibold text-highlighted">{{ section.group }}</legend>
            <UFormField
                v-for="field in section.fields"
                :key="field.name"
                :name="field.name"
                :label="field.title"
                :description="field.description"
                :hint="hint(field)"
                :error="errors[field.name]"
                :required="field.required"
            >
                <UInputNumber
                    v-if="field.kind === 'integer' || field.kind === 'number'"
                    :model-value="typeof values[field.name] === 'number' ? (values[field.name] as number) : undefined"
                    class="w-full"
                    :min="field.minimum"
                    :max="field.maximum"
                    :step="field.kind === 'integer' ? 1 : 0.5"
                    :format-options="{ maximumFractionDigits: field.kind === 'integer' ? 0 : 2 }"
                    @update:model-value="(value: number | null | undefined) => set(field.name, value ?? null)"
                />
                <USelect
                    v-else-if="field.kind === 'enum'"
                    :model-value="values[field.name] as string"
                    class="w-full"
                    :items="optionItems(field)"
                    value-key="value"
                    @update:model-value="(value: unknown) => set(field.name, value as ParameterValue)"
                />
                <USwitch
                    v-else-if="field.kind === 'boolean'"
                    :model-value="values[field.name] === true"
                    @update:model-value="(value: boolean) => set(field.name, value)"
                />
                <div v-else-if="field.kind === 'number-map'" class="grid gap-2">
                    <USwitch
                        :model-value="isRecord(values[field.name])"
                        :label="t('geosimulations.newRun.setPerType')"
                        @update:model-value="(on: boolean) => set(field.name, on ? { ...field.default } : null)"
                    />
                    <div v-if="isRecord(values[field.name])" class="grid grid-cols-2 gap-2">
                        <UFormField v-for="entry in field.entries" :key="entry.key" :label="entry.title" size="sm">
                            <UInputNumber
                                :model-value="(values[field.name] as Record<string, number>)[entry.key] ?? 0"
                                class="w-full"
                                :min="entry.minimum ?? 0"
                                @update:model-value="(value: number | null | undefined) => set(field.name, { ...(values[field.name] as Record<string, number>), [entry.key]: value ?? 0 })"
                            />
                        </UFormField>
                    </div>
                </div>
                <UInput
                    v-else-if="field.kind === 'date-time'"
                    :model-value="localDateTime(values[field.name])"
                    class="w-full"
                    type="datetime-local"
                    @update:model-value="(value: string | number) => set(field.name, value === '' ? null : new Date(String(value)).toISOString())"
                />
                <USelectMenu
                    v-else-if="field.kind === 'list' && field.options"
                    :model-value="listOf(field.name)"
                    class="w-full"
                    multiple
                    :items="optionItems(field)"
                    value-key="value"
                    @update:model-value="(value: unknown) => set(field.name, value as ParameterValue)"
                />
                <UInputTags
                    v-else-if="field.kind === 'list'"
                    :model-value="listOf(field.name).map(String)"
                    class="w-full"
                    @update:model-value="(value: unknown) => set(field.name, listItems(field, value as string[]))"
                />
                <div v-else-if="field.kind === 'geometry' || field.kind === 'feature-collection' || field.kind === 'bbox'" role="group" :aria-label="field.title">
                    <GeometryInput
                        :model-value="values[field.name]"
                        :kind="field.kind"
                        :geometry-types="field.geometryTypes"
                        :max-area-km2="field.role === 'study-area' ? field.maxAreaKm2 : undefined"
                        @update:model-value="(value: ParameterValue) => set(field.name, value)"
                    />
                </div>
                <div v-else-if="field.kind === 'feature-select'" role="group" :aria-label="field.title">
                    <FeatureSelectInput
                        :model-value="values[field.name]"
                        :layer="layers[field.layer ?? '']"
                        :max-items="field.maxItems"
                        :min-zoom="field.minZoom"
                        :study-area="studyArea"
                        @update:model-value="(value: ParameterValue) => set(field.name, value)"
                    />
                </div>
                <div v-else-if="field.kind === 'feature-edits'" role="group" :aria-label="field.title">
                    <FeatureEditsInput
                        :model-value="values[field.name]"
                        :layer="layers[field.layer ?? '']"
                        :max-edits="field.maxEdits"
                        :max-area-km2="field.maxAreaKm2"
                        :min-zoom="field.minZoom"
                        :study-area="studyArea"
                        :initial-area="initialArea"
                        @update:model-value="(value: ParameterValue) => set(field.name, value)"
                    />
                </div>
                <UInput
                    v-else
                    :model-value="(values[field.name] as string | null) ?? ''"
                    class="w-full"
                    :type="field.kind === 'date' ? 'date' : 'text'"
                    @update:model-value="(value: string | number) => set(field.name, String(value))"
                />
            </UFormField>
        </component>
    </div>
</template>

<script setup lang="ts">
/**
 * Form fields generated from a JSON Schema (see `parameterFields`): one widget
 * per field kind, grouped by `x-ui.group`. Value in (`values`), value out
 * (`update`); checks and error texts belong to the caller.
 */
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { fieldGroups, type ParameterField, type ParameterValue, studyAreaOf } from "@helpers/simulationParameters";
import { formatNumber } from "@helpers/simulationFormat";
import GeometryInput from "@components/Map/Input/GeometryInput.vue";
import FeatureSelectInput from "@components/Map/Input/FeatureSelectInput.vue";
import FeatureEditsInput from "@components/Map/Input/FeatureEditsInput.vue";
import type { MapReferenceLayer } from "@components/Map/Input/useMapInputTool";

const props = withDefaults(defineProps<{
    fields: ParameterField[];
    values: Record<string, ParameterValue>;
    errors?: Record<string, string | undefined>;
    /** Reference layers on the map by id, for `feature-select` / `feature-edits`. */
    layers?: Record<string, MapReferenceLayer>;
    /** Start edit area of a `feature-edits` input. */
    initialArea?: [number, number, number, number];
}>(), { errors: () => ({}), layers: () => ({}), initialArea: undefined });
const emit = defineEmits<{ update: [name: string, value: ParameterValue] }>();
const { t, locale } = useI18n();

const sections = computed(() => fieldGroups(props.fields));
/** Edit areas and selectable features must lie inside the form's study area, when it has one. */
const studyArea = computed(() => studyAreaOf(props.fields, props.values));

function isRecord(value: unknown): boolean {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function set(name: string, value: ParameterValue): void {
    emit("update", name, value);
}

function optionItems(field: ParameterField): Array<{ label: string; value: string | number | boolean }> {
    return (field.options ?? []).map((option) => ({ label: String(option).replaceAll("_", " "), value: option }));
}

function listOf(name: string): Array<string | number> {
    const value = props.values[name];
    return Array.isArray(value) ? value : [];
}

/** Free-text list items as the schema's item type (numbers stay text when not numeric, so validation can flag them). */
function listItems(field: ParameterField, items: string[]): Array<string | number> {
    if (field.itemType !== "integer" && field.itemType !== "number") return items;
    return items.map((item) => (item.trim() !== "" && Number.isFinite(Number(item)) ? Number(item) : item));
}

/** RFC 3339 → the `datetime-local` input's local time. */
function localDateTime(value: ParameterValue): string {
    if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return "";
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function hint(field: ParameterField): string | undefined {
    const range = field.minimum !== undefined && field.maximum !== undefined
        ? t("geosimulations.newRun.range", { min: formatNumber(field.minimum, locale.value), max: formatNumber(field.maximum, locale.value) })
        : undefined;
    return [range, field.unit].filter(Boolean).join(" ") || undefined;
}
</script>

<style scoped>
.field-group {
    padding: 0.6rem 0.75rem 0.75rem;
    border: 1px solid rgb(148 163 184 / 0.2);
    border-radius: 0.4rem;
}
</style>
