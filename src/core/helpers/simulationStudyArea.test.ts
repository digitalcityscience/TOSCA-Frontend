import { describe, expect, test } from "vitest";
import studyModel from "@store/__fixtures__/geosimulation-study-area-model-detail.json";
import profileModel from "@store/__fixtures__/geosimulation-profile-model-detail.json";
import { areaKm2, bboxAreaKm2, bboxPolygon, insideArea } from "./featureEdits";
import {
    type ParameterField,
    parameterFields,
    serverParameterErrors,
    studyAreaOf,
    validateParameterValues,
} from "./simulationParameters";

// The profile fixture plus a `study_area_box` input (`x-ui.role: "study-area"`, at most 25 km²), listed last.
const fields = parameterFields(studyModel.parameter_schema as Record<string, unknown>);
const field = (name: string): ParameterField => fields.find((item) => item.name === name) as ParameterField;
const network = studyModel.reference_layers[0];
const layers = { network: { geometryType: "LineString", editable: network.editable, bounds: network.bounds as [number, number, number, number] } };
const study = { bbox: [9.95, 53.53, 10.0, 53.56] };
const edits = { area: [9.98, 53.54, 9.99, 53.55], deleted: ["DEHH_123"], updated: [], created: [] };

describe("study area input", () => {
    test("is marked by x-ui.role, shown first, and keeps its area limit", () => {
        expect(fields[0]).toMatchObject({ name: "study_area_box", kind: "bbox", role: "study-area", maxAreaKm2: 25, required: true });
        expect(fields.filter((item) => item.role === "study-area")).toHaveLength(1);
        // `study_area` of the fixture is a geometry input without the role: not a study area.
        expect(field("study_area").role).toBeUndefined();
    });

    test("a polygon geometry may be the study area; unknown roles and other kinds are ignored", () => {
        const [polygon, other, select] = parameterFields({
            "x-order": ["area", "other", "select"],
            properties: {
                area: { type: "object", format: "geojson-geometry", "x-ui": { role: "study-area" } },
                other: { type: "object", format: "ogc-bbox", "x-ui": { role: "something-else" } },
                select: { type: "string", enum: ["a"], "x-ui": { role: "study-area" } },
            },
        });
        expect(polygon).toMatchObject({ role: "study-area", geometryTypes: ["Polygon", "MultiPolygon"] });
        expect(polygon.maxAreaKm2).toBeUndefined();
        expect(other.role).toBeUndefined();
        expect(select.role).toBeUndefined();
    });

    test("a model without a study area keeps its fields as they were", () => {
        const plain = parameterFields(profileModel.parameter_schema as Record<string, unknown>);
        expect(plain[0].name).toBe("agents");
        expect(plain.some((item) => item.role !== undefined)).toBe(false);
    });

    test("its value as a polygon", () => {
        expect(studyAreaOf(fields, { study_area_box: study })).toEqual(bboxPolygon([9.95, 53.53, 10.0, 53.56]));
        expect(studyAreaOf(fields, { study_area_box: null })).toBeUndefined();
        expect(studyAreaOf(fields, { study_area_box: { bbox: [1, 2] } })).toBeUndefined();
        const polygonFields = parameterFields({ properties: { area: { format: "geojson-geometry", "x-ui": { role: "study-area" } } } });
        const polygon = { type: "Polygon", coordinates: [[[9.9, 53.5], [10, 53.5], [10, 53.6], [9.9, 53.5]]] };
        expect(studyAreaOf(polygonFields, { area: polygon })).toEqual(polygon);
        expect(studyAreaOf(parameterFields(profileModel.parameter_schema as Record<string, unknown>), { study_area: polygon })).toBeUndefined();
    });
});

describe("study area checks", () => {
    const check = (values: Record<string, unknown>) => validateParameterValues(fields, { agents: 10, ...values } as never, layers);

    test("required and at most maxAreaKm2", () => {
        expect(check({})).toEqual({ study_area_box: { code: "required" } });
        expect(check({ study_area_box: study })).toEqual({});
        expect(check({ study_area_box: { bbox: [9.9, 53.5, 10.1, 53.6] } })).toEqual({ study_area_box: { code: "areaTooLarge", limit: 25 } });
        expect(check({ study_area_box: { bbox: [10.1, 53.5, 9.9, 53.6] } })).toEqual({ study_area_box: { code: "bbox" } });
    });

    test("the edit area lies inside the study area", () => {
        expect(check({ study_area_box: study, network_edits: edits })).toEqual({});
        expect(check({ study_area_box: { bbox: [9.95, 53.53, 9.985, 53.56] }, network_edits: edits })).toEqual({
            network_edits: { code: "outsideStudyArea" },
        });
        // Without a (valid) study area there is nothing to be inside.
        expect(validateParameterValues(fields.map((item) => ({ ...item, required: false })), { network_edits: edits } as never, layers)).toEqual({});
    });

    test("server errors land on their fields", () => {
        expect(serverParameterErrors(["study_area_box: larger than 25 km².", "network_edits.area: outside the study area."], fields)).toEqual({
            byField: { study_area_box: "larger than 25 km².", network_edits: "area: outside the study area." },
            other: [],
        });
    });
});

describe("area geometry", () => {
    test("polygon area matches the box area and subtracts holes", () => {
        const box = bboxPolygon([9.95, 53.53, 10.0, 53.56]);
        expect(areaKm2(box)).toBeCloseTo(bboxAreaKm2([9.95, 53.53, 10.0, 53.56]), 3);
        const holed = { type: "Polygon" as const, coordinates: [box.coordinates[0] as [number, number][], bboxPolygon([9.96, 53.54, 9.97, 53.55]).coordinates[0] as [number, number][]] };
        expect(areaKm2(holed)).toBeCloseTo(bboxAreaKm2([9.95, 53.53, 10.0, 53.56]) - bboxAreaKm2([9.96, 53.54, 9.97, 53.55]), 3);
    });

    test("points and boxes inside an area", () => {
        const box = bboxPolygon([9.95, 53.53, 10.0, 53.56]);
        expect(insideArea({ type: "Point", coordinates: [9.97, 53.54] }, box)).toBe(true);
        expect(insideArea({ type: "Point", coordinates: [10.01, 53.54] }, box)).toBe(false);
        expect(insideArea(bboxPolygon([9.96, 53.54, 9.99, 53.55]), box)).toBe(true);
        expect(insideArea(bboxPolygon([9.96, 53.54, 10.01, 53.55]), box)).toBe(false);
        // Touching the study area's edge from inside counts as inside (like PostGIS ST_Within).
        expect(insideArea(bboxPolygon([9.98, 53.54, 10.0, 53.55]), box)).toBe(true);
    });
});
