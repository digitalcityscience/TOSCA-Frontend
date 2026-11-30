import { mount } from "@vue/test-utils";
import { describe, expect, test, vi } from "vitest";
import fixture from "@store/__fixtures__/geosimulation-parameter-schema.json";
import profileModel from "@store/__fixtures__/geosimulation-profile-model-detail.json";
import studyModel from "@store/__fixtures__/geosimulation-study-area-model-detail.json";
import { initialParameterValues, parameterFields } from "@helpers/simulationParameters";
import SchemaFormFields from "./SchemaFormFields.vue";

vi.mock("vue-i18n", async (importOriginal) => ({
    ...(await importOriginal<typeof import("vue-i18n")>()),
    useI18n: () => ({ t: (key: string, values?: Record<string, unknown>) => `${key}${values ? JSON.stringify(values) : ""}`, locale: { value: "en" } }),
}));

const FormField = { name: "FormField", props: ["name", "label", "hint", "error", "required", "description"], template: "<div><slot /></div>" };

// Nuxt UI components are auto-registered under their own names (`InputNumber`, …).
const STUBBED = ["InputNumber", "Select", "Switch", "Input", "SelectMenu", "InputTags", "GeometryInput", "FeatureSelectInput", "FeatureEditsInput"];

function widgets(schema: Record<string, unknown>, defaults: Record<string, unknown> = {}) {
    const fields = parameterFields(schema);
    const wrapper = mount(SchemaFormFields, {
        props: { fields, values: initialParameterValues(fields, defaults) },
        global: { stubs: { FormField, ...Object.fromEntries(STUBBED.map((name) => [name, true])) } },
    });
    return { wrapper, fields };
}

describe("generated form fields", () => {
    test("a schema without x-ui renders the widgets it always had, in one ungrouped block", () => {
        const { wrapper } = widgets(fixture.parameter_schema as Record<string, unknown>, fixture.default_parameters);
        const rendered = wrapper.findAllComponents({ name: "FormField" }).map((field) => [field.props("name"), field.element.firstElementChild?.tagName.toLowerCase().replace("div", field.element.firstElementChild?.firstElementChild?.tagName.toLowerCase() ?? "")]);
        expect(rendered).toEqual([
            ["agents", "input-number-stub"],
            ["origin_method", "select-stub"],
            ["departure_window_minutes", "input-number-stub"],
            ["simulation_date", "input-stub"],
            ["simulation_start_hour", "input-number-stub"],
            ["signal_mode", "select-stub"],
            ["signal_queues", "switch-stub"],
            ["turn_aware_signals", "switch-stub"],
            ["surface_speeds", "switch-stub"],
            ["construction", "switch-stub"],
        ]);
        expect(wrapper.find("fieldset").exists()).toBe(false);
        expect(wrapper.findAllComponents({ name: "FormField" })[0].props("hint")).toBe("geosimulations.newRun.range{\"min\":\"1\",\"max\":\"5,000\"}");
    });

    test("profile widgets, groups and units", () => {
        const { wrapper } = widgets(profileModel.parameter_schema as Record<string, unknown>);
        expect(wrapper.find("fieldset legend").text()).toBe("Demand");
        const byName = Object.fromEntries(wrapper.findAllComponents({ name: "FormField" }).map((field) => [field.props("name"), field]));
        expect(byName.speed.props("hint")).toBe("km/h");
        expect(byName.start.find("input-stub").attributes("type")).toBe("datetime-local");
        expect(byName.modes.find("select-menu-stub").exists()).toBe(true);
        expect(byName.tags.find("input-tags-stub").exists()).toBe(true);
        expect(byName.study_area.find("geometry-input-stub").exists()).toBe(true);
        expect(byName.extent.find("geometry-input-stub").attributes("kind")).toBe("bbox");
        expect(byName.segments.find("feature-select-input-stub").exists()).toBe(true);
        expect(byName.network_edits.findComponent({ name: "FeatureEditsInput" }).props()).toMatchObject({ maxEdits: 2, maxAreaKm2: 2, minZoom: 16 });
    });

    test("a study area comes first, limits its own size, and is handed to the feature inputs", () => {
        const { wrapper } = widgets(studyModel.parameter_schema as Record<string, unknown>, { study_area_box: { bbox: [9.95, 53.53, 10.0, 53.56] } });
        const formFields = wrapper.findAllComponents({ name: "FormField" });
        expect(formFields[0].props("name")).toBe("study_area_box");
        expect(formFields[0].findComponent({ name: "GeometryInput" }).props()).toMatchObject({ kind: "bbox", maxAreaKm2: 25 });
        const area = { type: "Polygon", coordinates: [[[9.95, 53.53], [10.0, 53.53], [10.0, 53.56], [9.95, 53.56], [9.95, 53.53]]] };
        expect(wrapper.findComponent({ name: "FeatureEditsInput" }).props("studyArea")).toEqual(area);
        expect(wrapper.findComponent({ name: "FeatureSelectInput" }).props("studyArea")).toEqual(area);
    });

    test("without a study-area input (e.g. after the backend dropped data-link inputs) nothing is limited", () => {
        const { wrapper } = widgets(profileModel.parameter_schema as Record<string, unknown>);
        expect(wrapper.findAllComponents({ name: "FormField" })[0].props("name")).toBe("agents");
        expect(wrapper.findComponent({ name: "FeatureEditsInput" }).props("studyArea")).toBeUndefined();
        expect(wrapper.findAllComponents({ name: "GeometryInput" }).every((input) => input.props("maxAreaKm2") === undefined)).toBe(true);
    });
});
