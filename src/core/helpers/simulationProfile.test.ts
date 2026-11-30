import { describe, expect, test } from "vitest";
import profileModel from "@store/__fixtures__/geosimulation-profile-model-detail.json";
import type { SimulationModelDetail } from "@store/geosimulation";
import {
    changeSetProblem,
    fieldGroups,
    kindOf,
    type ParameterField,
    serverParameterErrors,
    parameterFields,
    submittedParameters,
    validateParameterValues,
} from "./simulationParameters";

// A model using every profile 1 widget, with `reference_layers` and `expected_outputs`.
const model = profileModel as unknown as SimulationModelDetail;
const fields = parameterFields(model.parameter_schema);
const field = (name: string): ParameterField => fields.find((item) => item.name === name) as ParameterField;
const network = model.reference_layers?.[0];
const layers = { network: { geometryType: "LineString", editable: network?.editable, bounds: network?.bounds } };

describe("widget resolution", () => {
    test("x-ui.widget, then format, then enum, then type", () => {
        expect(fields.map((item) => [item.name, item.kind])).toEqual([
            ["agents", "integer"],
            ["speed", "number"],
            ["start", "date-time"],
            ["modes", "list"],
            ["tags", "list"],
            ["counts", "list"],
            ["study_area", "geometry"],
            ["origins", "feature-collection"],
            ["extent", "bbox"],
            ["segments", "feature-select"],
            ["network_edits", "feature-edits"],
            ["mode_label", "enum"],
        ]);
        expect(kindOf({ enum: ["a"], format: "date" })).toBe("date");
        expect(kindOf({ type: "string", "x-ui": { widget: "unknown" } })).toBe("text");
        expect(kindOf({ type: "array", items: { type: "object" } })).toBeUndefined();
        expect(kindOf({ type: "object" })).toBeUndefined();
    });

    test("profile keys and defaults, only where they apply", () => {
        expect(field("speed")).toMatchObject({ group: "Demand", unit: "km/h" });
        expect(field("modes").options).toEqual(["bike", "ebike", "cargo"]);
        expect(field("counts").itemType).toBe("integer");
        expect(field("study_area").geometryTypes).toEqual(["Polygon", "MultiPolygon"]);
        expect(field("extent").geometryTypes).toBeUndefined();
        expect(field("segments")).toMatchObject({ layer: "network", maxItems: 3, minZoom: 15 });
        expect(field("network_edits")).toMatchObject({ layer: "network", maxEdits: 2, maxAreaKm2: 2, minZoom: 16 });
        const capped = parameterFields({ properties: { edits: { "x-ui": { widget: "feature-edits", maxEdits: 9000 } } } })[0];
        expect(capped).toMatchObject({ maxEdits: 500, maxAreaKm2: 4, minZoom: 15, layer: "" });
    });

    test("groups keep the order of their first field", () => {
        const groups = fieldGroups(fields);
        expect(groups.map((group) => [group.group, group.fields.length])).toEqual([["Demand", 2], ["", 10]]);
        expect(fieldGroups(parameterFields({ properties: { a: { type: "integer" }, b: { type: "boolean" } } }))).toEqual([
            { group: "", fields: parameterFields({ properties: { a: { type: "integer" }, b: { type: "boolean" } } }) },
        ]);
    });
});

describe("value checks", () => {
    const check = (name: string, value: unknown) => validateParameterValues([field(name)], { [name]: value as never }, layers)[name];

    test("date-time is RFC 3339", () => {
        expect(check("start", "2026-09-08T07:00:00Z")).toBeUndefined();
        expect(check("start", "2026-09-08T07:00:00.5+02:00")).toBeUndefined();
        expect(check("start", "2026-09-08 07:00")).toEqual({ code: "dateTime" });
        expect(check("start", "2026-13-40T07:00:00Z")).toEqual({ code: "dateTime" });
    });

    test("lists: options and item types", () => {
        expect(check("modes", ["bike", "cargo"])).toBeUndefined();
        expect(check("modes", ["car"])).toEqual({ code: "option" });
        expect(check("tags", ["a", "b"])).toBeUndefined();
        expect(check("counts", [1, 2])).toBeUndefined();
        expect(check("counts", [1, "x"])).toEqual({ code: "integer" });
        expect(check("counts", [])).toBeUndefined();
    });

    test("geometry and feature collections: shape and allowed types", () => {
        const polygon = { type: "Polygon", coordinates: [[[9.9, 53.5], [10, 53.5], [10, 53.6], [9.9, 53.5]]] };
        expect(check("study_area", polygon)).toBeUndefined();
        expect(check("study_area", { type: "Point", coordinates: [9.9, 53.5] })).toEqual({ code: "geometry" });
        expect(check("study_area", { type: "Polygon" })).toEqual({ code: "geometry" });
        const point = { type: "Feature", geometry: { type: "Point", coordinates: [9.9, 53.5] }, properties: {} };
        expect(check("origins", { type: "FeatureCollection", features: [point] })).toBeUndefined();
        expect(check("origins", { type: "FeatureCollection", features: [{ ...point, geometry: polygon }] })).toEqual({ code: "geometry" });
        expect(check("origins", [point])).toEqual({ code: "geometry" });
    });

    test("bbox is {bbox: [w, s, e, n]}", () => {
        expect(check("extent", { bbox: [9.9, 53.5, 10.1, 53.6] })).toBeUndefined();
        expect(check("extent", { bbox: [10.1, 53.5, 9.9, 53.6] })).toEqual({ code: "bbox" });
        expect(check("extent", [9.9, 53.5, 10.1, 53.6])).toEqual({ code: "bbox" });
        expect(check("extent", { bbox: [9.9, 53.5, 190, 53.6] })).toEqual({ code: "bbox" });
    });

    test("feature-select: at most maxItems ids", () => {
        expect(check("segments", ["a", "b", "c"])).toBeUndefined();
        expect(check("segments", ["a", "b", "c", "d"])).toEqual({ code: "maxItems", limit: 3 });
    });

    test("empty values: required only, and left out when sent", () => {
        expect(validateParameterValues(fields, { agents: null, tags: [], segments: [], network_edits: null }, layers)).toEqual({ agents: { code: "required" } });
        expect(submittedParameters({ agents: 5, tags: [], extent: null, modes: ["bike"] })).toEqual({ agents: 5, modes: ["bike"] });
    });
});

describe("change set checks (what TOSCA validates)", () => {
    const edits = field("network_edits");
    const area: [number, number, number, number] = [9.98, 53.54, 10.0, 53.55];
    const line = (coordinates: number[][], properties: Record<string, unknown> = { oberflaeche: "Asphalt" }) =>
        ({ type: "Feature", geometry: { type: "LineString", coordinates }, properties });
    const valid = { area, deleted: ["DEHH_123"], updated: [], created: [line([[9.99, 53.545], [9.991, 53.546]])] };
    const problem = (value: unknown, layer: Parameters<typeof changeSetProblem>[2] = layers.network) => changeSetProblem(edits, value, layer);

    test("accepts the spec's example", () => {
        expect(problem(valid)).toBeUndefined();
        expect(problem({ ...valid, created: [], updated: [{ id: "DEHH_789", properties: { oberflaeche: "Kopfsteinpflaster" } }] })).toBeUndefined();
    });

    test("shape", () => {
        expect(problem({ area })).toEqual({ code: "changeSet" });
        expect(problem({ ...valid, deleted: [{}] })).toEqual({ code: "changeSet" });
        expect(problem({ ...valid, updated: [{ id: "x" }] })).toEqual({ code: "changeSet" });
        expect(problem({ ...valid, created: [{ geometry: {} }] })).toEqual({ code: "changeSet" });
        expect(problem({ ...valid, area: [10, 53.54, 9.98, 53.55] })).toEqual({ code: "bbox" });
    });

    test("area size and bounds", () => {
        expect(problem({ ...valid, area: [9.9, 53.5, 10.1, 53.6] })).toEqual({ code: "areaTooLarge", limit: 2 });
        expect(problem({ ...valid, area: [10.09, 53.59, 10.11, 53.6], created: [] })).toEqual({ code: "outsideBounds" });
        expect(problem({ ...valid, area: [10.09, 53.59, 10.11, 53.6], created: [] }, { geometryType: "LineString" })).toBeUndefined();
    });

    test("edit count", () => {
        expect(problem({ ...valid, deleted: ["a", "b"] })).toEqual({ code: "maxEdits", limit: 2 });
    });

    test("properties against editable.properties", () => {
        expect(problem({ ...valid, updated: [{ id: "a", properties: { oberflaeche: "Gold" } }], created: [] })).toEqual({ code: "editProperties" });
        expect(problem({ ...valid, updated: [{ id: "a", properties: { unknown: 1 } }], created: [] })).toEqual({ code: "editProperties" });
        expect(problem({ ...valid, updated: [{ id: "a", properties: { breite: 3 } }], created: [] })).toBeUndefined();
        // `required` applies to created features
        expect(problem({ ...valid, created: [line([[9.99, 53.545], [9.991, 53.546]], { breite: 3 })] })).toEqual({ code: "editProperties" });
        expect(problem({ ...valid, updated: [{ id: "a", properties: { breite: 3 } }], created: [] }, { geometryType: "LineString" })).toEqual({ code: "editProperties" });
    });

    test("created geometry: the layer's type, inside the area", () => {
        expect(problem({ ...valid, created: [{ ...line([]), geometry: { type: "Point", coordinates: [9.99, 53.545] } }] })).toEqual({ code: "geometryType" });
        expect(problem({ ...valid, created: [line([[9.99, 53.545], [10.01, 53.546]])] })).toEqual({ code: "outsideArea" });
    });

    test("runs through the form validation", () => {
        expect(validateParameterValues([edits], { network_edits: { ...valid, deleted: ["a", "b"] } }, layers)).toEqual({
            network_edits: { code: "maxEdits", limit: 2 },
        });
    });
});

describe("fixture model API fields", () => {
    test("expected outputs and reference layers have the assumed shape", () => {
        expect(model.expected_outputs?.map((output) => output.kind)).toEqual(["vector_layer", "table", "image"]);
        expect(network).toMatchObject({ id: "network", idProperty: "gml_id", geometryType: "LineString", source_layer: "network" });
    });
});

describe("server errors of profile inputs", () => {
    test("nested paths land on their field and keep the part below it", () => {
        const split = serverParameterErrors([
            "network_edits.area: larger than 4 km².",
            "network_edits.updated.0.properties.oberflaeche: 'Lava' is not one of [...]",
            "network_edits: at most 500 edits per run.",
            "segments: too many",
        ], fields);
        expect(split).toEqual({
            byField: {
                network_edits: "area: larger than 4 km². updated.0.properties.oberflaeche: 'Lava' is not one of [...] at most 500 edits per run.",
                segments: "too many",
            },
            other: [],
        });
    });
});
