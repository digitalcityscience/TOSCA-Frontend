import { describe, expect, test } from "vitest";
import { bandCounts, bandFilters, bandOf, indexScore, indicesFor, meanRow, parameterGroups, recommendedUseCases, scoreExpression, triggerKpis, underperformingKpis, unitsGeometry, xmcScore, XMC_DEFINITIONS } from "./xmc";

const cycling = XMC_DEFINITIONS.use_cases.find((useCase) => useCase.id === "cycling")!;

const indexById = (id: string) => XMC_DEFINITIONS.indices.find((index) => index.id === id)!;
const proximity = indexById("proximity");
const safety = indexById("safety");
// Weights are renormalised over the KPIs of the use case.
const laneWidthWeight = safety.kpis.find((kpi) => kpi.id === "lane_width")!.weight / safety.kpis.reduce((sum, kpi) => sum + kpi.weight, 0);
const good = Object.fromEntries(XMC_DEFINITIONS.indices.flatMap((index) => index.kpis.map((kpi) => [`${index.id}_${kpi.id}`, 80])));

describe("xmc helpers", () => {
    test("a use case sees its indices and only the KPIs of its mode; the overview sees everything", () => {
        expect(indicesFor()).toBe(XMC_DEFINITIONS.indices);
        const scoped = indicesFor(cycling);
        expect(scoped.map((index) => index.id).sort()).toEqual([...cycling.indices].sort());
        scoped.forEach((index) => {
            expect(index.kpis.length).toBeGreaterThan(0);
            expect(index.kpis.every((kpi) => kpi.modes.includes(cycling.mode))).toBe(true);
        });
        expect(safety.kpis.map((kpi) => kpi.id)).toContain("pedestrian_wind_safety");
        expect(scoped.find((index) => index.id === "safety")!.kpis.map((kpi) => kpi.id)).not.toContain("pedestrian_wind_safety");
        expect(XMC_DEFINITIONS.use_cases.filter((useCase) => useCase.available).map((useCase) => useCase.id)).toEqual(["cycling"]);
    });

    test("bands: below 40 low, below 65 moderate, else good", () => {
        expect([39, 40, 64, 65, 100].map((value) => bandOf(value))).toEqual(["low", "moderate", "moderate", "good", "good"]);
    });

    test("index score is the weighted mean, the XmC score the mean of the checked indices", () => {
        const row = { ...good, safety_lane_width: 30 };
        const safetyScore = 80 * (1 - laneWidthWeight) + 30 * laneWidthWeight;
        expect(indexScore(safety, row)).toBe(Math.round(safetyScore));
        expect(xmcScore(row, ["proximity", "safety"])).toBe(Math.round((80 + Math.round(safetyScore)) / 2));
        expect(xmcScore(row, ["proximity"])).toBe(80);
        expect(xmcScore(row, [])).toBeUndefined();
        expect(indexScore(proximity, { stadtteil: "x" })).toBeUndefined();
    });

    test("underperforming KPIs are grouped by index, lowest first", () => {
        const row = { ...good, safety_lane_width: 30, safety_dark_gap: 50, proximity_pois_5min: 60 };
        const groups = underperformingKpis(row);
        expect(groups.map((group) => group.index.id)).toEqual(["safety", "proximity"]);
        expect(groups[0].kpis.map((kpi) => kpi.column)).toEqual(["safety_lane_width", "safety_dark_gap"]);
    });

    test("recommends the cycling use case for a low cycling safety, nothing when all KPIs are good", () => {
        expect(recommendedUseCases({ ...good, safety_lane_width: 30 }).map((useCase) => useCase.title)).toEqual(["Enhancing Cycling Infrastructure"]);
        expect(recommendedUseCases(good)).toEqual([]);
        expect(XMC_DEFINITIONS.use_cases[0].simulation_model).toBe("hamburg-bike-abm");
    });

    test("band filters read the column", () => {
        expect(bandFilters("safety_lane_width")[0]).toEqual(["<", ["get", "safety_lane_width"], 40]);
        expect(bandFilters("safety_lane_width")[2]).toEqual([">=", ["get", "safety_lane_width"], 65]);
    });

    test("band counts: how many KPIs of an index are low, moderate and good", () => {
        const row = { ...good, safety_lane_width: 10, safety_dark_gap: 39, safety_classification: 40, safety_directionality: 64 };
        expect(bandCounts(safety, row)).toEqual({ low: 2, moderate: 2, good: safety.kpis.length - 4 });
        expect(bandCounts(safety, {})).toEqual({ low: 0, moderate: 0, good: 0 });
    });

    test("the mean of several units is rounded per column and leaves text out", () => {
        const mean = meanRow([{ stadtteil: "a", safety_lane_width: 30, proximity_pois_5min: 80 }, { stadtteil: "b", safety_lane_width: 41, proximity_pois_5min: 80 }]);
        expect(mean).toEqual({ safety_lane_width: 36, proximity_pois_5min: 80 });
        expect(meanRow([])).toEqual({});
    });

    test("KPIs are grouped by parameter, weakest first, groups ordered by their weakest KPI", () => {
        const first = safety.kpis[0];
        const sameParameter = safety.kpis.filter((kpi) => kpi.parameter.id === first.parameter.id);
        expect(sameParameter.length).toBeGreaterThan(1);
        const row = { ...good, [`safety_${sameParameter[1].id}`]: 20 };
        const groups = parameterGroups(safety, row);
        expect(groups.flatMap((group) => group.kpis)).toHaveLength(safety.kpis.length);
        expect(groups[0].parameter.id).toBe(first.parameter.id);
        expect(groups[0].kpis.map((kpi) => kpi.score)).toEqual([20, ...Array(sameParameter.length - 1).fill(80)]);
        expect(groups[0].kpis[0].band).toBe("low");
    });

    test("the triggering KPIs of a use case carry the score and band of the row, weakest first", () => {
        const kpis = triggerKpis(cycling, { ...good, safety_lane_width: 30, safety_classification: 50 });
        expect(kpis.map((kpi) => kpi.column).slice(0, 2)).toEqual(["safety_lane_width", "safety_classification"]);
        expect(kpis.map((kpi) => kpi.band).slice(0, 2)).toEqual(["low", "moderate"]);
        expect(kpis).toHaveLength(cycling.triggered_by.length);
        expect(triggerKpis(cycling, {}).every((kpi) => kpi.score === undefined)).toBe(true);
    });

    test("the area of several units is one geometry", () => {
        const square = (x: number): GeoJSON.Polygon => ({ type: "Polygon", coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 0]]] });
        expect(unitsGeometry([])).toBeUndefined();
        expect(unitsGeometry([square(0)])).toEqual(square(0));
        const union = unitsGeometry([square(0), { type: "MultiPolygon", coordinates: [square(5).coordinates, square(7).coordinates] }]);
        expect(union?.type).toBe("MultiPolygon");
        expect(union?.coordinates).toHaveLength(3);
    });

    test("the map computes index and XmC scores from the KPI columns, like the panel", () => {
        const [round, [divide, [plus, ...terms], total]] = scoreExpression("safety") as [string, [string, unknown[], number]];
        expect([round, divide, plus]).toEqual(["round", "/", "+"]);
        expect(terms).toHaveLength(safety.kpis.length);
        expect(total).toBeCloseTo(safety.kpis.reduce((sum, kpi) => sum + kpi.weight, 0));
        expect((scoreExpression("xmc", ["safety"]) as [string, [string, unknown[], number]])[1][2]).toBe(1);
        expect((scoreExpression("xmc", []) as [string, [string, unknown[], number]])[1][2]).toBe(XMC_DEFINITIONS.indices.length);
        expect((scoreExpression("xmc", [], indicesFor(cycling)) as [string, [string, unknown[], number]])[1][2]).toBe(2);
    });
});
