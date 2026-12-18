import { describe, expect, test } from "vitest";
import { avoidedByReason, reasonColors, editArea, figureRows, movedKpis, networkEdits, notComparable, parseShareQuery, rowWithRun, scoreMoves, shareQuery, solutionColumns, type PendingChange, type SolutionRun } from "./xmcRun";
import { indicesFor, XMC_DEFINITIONS, type XmcIndex, type XmcRow } from "./xmc";

// Figures of a finished run with changes (test run 01a25b59).
const kpis = {
    protected_share: 0.6637, protected_share_baseline: 0.6717, avoided_km: 54.58, avoided_km_baseline: 54.72,
    avoided_km_too_narrow: 5.42, avoided_km_mixed_traffic: 35.9, avoided_km_surface: 11.84, avoided_km_obstacle: 0,
    avoided_km_too_narrow_baseline: 5.55, unreachable_trips: 0, unreachable_trips_baseline: 10,
    mean_detour_factor: 1.0576, mean_detour_factor_baseline: 1.0574, reach_5min_share: 0.04, reach_5min_share_baseline: 0.03,
    xmc_safety_lane_width: 61.667, xmc_safety_lane_width_baseline: 16.04, xmc_safety_classification: 49.6, xmc_safety_classification_baseline: 49.6,
    xmc_proximity_pois_5min: 4, xmc_proximity_pois_5min_baseline: 3,
};
const cycling = indicesFor(XMC_DEFINITIONS.use_cases.find((useCase) => useCase.id === "cycling"));
const unit = { statgebiet: "43015", safety_lane_width: 30, safety_classification: 50, proximity_pois_5min: 10, safety_flooding: 70 };

describe("xmc run helpers", () => {
    test("before/after/change rows: percent for shares, verdict by direction, rounded-away changes are the same", () => {
        const rows = Object.fromEntries(figureRows(kpis).map((row) => [row.key, row]));
        expect(rows.protected_share.before).toBeCloseTo(67.17);
        expect(rows.protected_share.verdict).toBe("worse");
        expect(rows.avoided_km.verdict).toBe("better");
        expect(rows.unreachable_trips).toMatchObject({ delta: -10, verdict: "better" });
        expect(rows.reach_5min_share.verdict).toBe("better");
        expect(rows.mean_detour_factor.verdict).toBe("same");
        expect(rows.avoided_km_too_narrow.verdict).toBe("better");
        expect(rows.avoided_km_surface).toBeUndefined();
        expect(figureRows({ avoided_km: 1 })).toEqual([]);
    });

    test("avoided kilometres per reason, largest first, none left out", () => {
        expect(avoidedByReason(kpis).map((item) => item.reason)).toEqual(["mixed_traffic", "surface", "too_narrow"]);
    });

    test("reason colours come from the avoided streets legend", () => {
        const outputs = [{ kind: "vector_layer", role: "avoided_streets", legend: { items: [{ value: "surface", color: "#f28e2b", label: "Bad surface" }, { label: "no value" }] } }] as never;
        expect(reasonColors(outputs)).toEqual({ surface: "#f28e2b" });
        expect(reasonColors([])).toEqual({});
    });

    test("run figures replace the matching columns, before from _baseline; others stay", () => {
        const before = rowWithRun(unit, kpis, true);
        const after = rowWithRun(unit, kpis, false);
        expect(before).toMatchObject({ safety_lane_width: 16, safety_classification: 50, proximity_pois_5min: 3, safety_flooding: 70 });
        expect(after).toMatchObject({ safety_lane_width: 62, safety_classification: 50, proximity_pois_5min: 4, safety_flooding: 70 });
        expect(rowWithRun(unit, { xmc_safety_lane_width: 80 }, true)).toEqual(unit);
    });

    test("moved KPIs list only changed ones; scores move with them", () => {
        const before = rowWithRun(unit, kpis, true);
        const after = rowWithRun(unit, kpis, false);
        const moved = movedKpis(before, after, cycling);
        expect(moved.map((move) => move.column)).toEqual(["safety_lane_width", "proximity_pois_5min"]);
        expect(moved[0]).toMatchObject({ before: 16, after: 62, bandBefore: "low", bandAfter: "moderate" });
        const [total, safety] = scoreMoves(before, after, cycling, ["safety", "proximity"], "XmC");
        expect(total.id).toBe("xmc");
        expect(safety.id).toBe("proximity");
        expect(safety.after).toBeGreaterThan(safety.before!);
    });

    test("edit area is the padded box of the streets; over 4 km2 is too large", () => {
        const change = (bbox: PendingChange["bbox"], id = "a"): PendingChange => ({ id, name: "", reason: "surface", tripsLost: 1, bbox, properties: { breite: 2.5 } });
        expect(editArea([[9.93, 53.58, 9.94, 53.59], [9.92, 53.57, 9.935, 53.585]])).toEqual([9.919, 53.569, 9.941, 53.591].map((value) => expect.closeTo(value, 6)));
        const small = networkEdits([change([9.93, 53.58, 9.931, 53.581])]);
        expect(small.tooLarge).toBe(false);
        expect(small.changeSet).toMatchObject({ updated: [{ id: "a", properties: { breite: 2.5 } }], deleted: [], created: [] });
        const far = networkEdits([change([9.9, 53.55, 9.901, 53.551]), change([9.95, 53.6, 9.951, 53.601], "b")]);
        expect(far.tooLarge).toBe(true);
        expect(far.areaKm2).toBeGreaterThan(4);
    });

    const [A, B] = ["01a25b59-d6d7-71f9-9e89-ca6b63b758a4", "01a25b59-d6d7-71f9-9e89-ca6b63b758a5"];

    test("share link builds and parses both forms; anything else is not a link", () => {
        const one = shareQuery([{ runId: A, unitIds: ["43015", "43016"] }]);
        expect(one).toEqual({ run: A, units: "43015,43016" });
        expect(parseShareQuery(one)).toEqual([{ runId: A, unitIds: ["43015", "43016"] }]);
        const many = shareQuery([{ runId: A, unitIds: ["43015", "43016"] }, { runId: B, unitIds: ["43017"] }]);
        expect(many).toEqual({ runs: `${A}@43015.43016,${B}@43017` });
        expect(parseShareQuery(many)).toEqual([{ runId: A, unitIds: ["43015", "43016"] }, { runId: B, unitIds: ["43017"] }]);
        expect(parseShareQuery({ runs: `../x,${B}@1` })).toEqual([{ runId: B, unitIds: ["1"] }]);
        expect(parseShareQuery({ runs: "../x" })).toBeUndefined();
        expect(parseShareQuery({ run: A })?.[0]?.unitIds).toEqual([]);
        expect(parseShareQuery({})).toBeUndefined();
        expect(parseShareQuery({ run: "../x" })).toBeUndefined();
        expect(parseShareQuery({ run: ["a"] })).toBeUndefined();
    });

    const indices: XmcIndex[] = [{ id: "safety", title: "Safety", kpis: [{ id: "lane", title: "Lane", parameter: "p", weight: 1 }] } as unknown as XmcIndex];
    const cityRows: XmcRow[] = [{ statgebiet: "1", xmc: 40, safety: 40, safety_lane: 40 }, { statgebiet: "2", xmc: 60, safety: 60, safety_lane: 60 }, { statgebiet: "3", xmc: 90, safety: 90, safety_lane: 90 }];
    const run = (title: string, seed: number | null, parameters: Record<string, unknown> = {}, after = 80): SolutionRun => ({ title, seed, parameters, kpis: { xmc_safety_lane: after, xmc_safety_lane_baseline: 50, protected_share: 0.5, protected_share_baseline: 0.4 } });

    test("solution columns average the rows of their own units", () => {
        const columns = solutionColumns([{ runId: "a", unitIds: ["1", "2"] }, { runId: "b", unitIds: ["3"] }, { runId: "gone", unitIds: ["3"] }], { a: run("One", 1), b: run("Two", 1) }, cityRows, indices, ["safety"], "XmC");
        expect(columns.map((column) => column.title)).toEqual(["One", "Two"]);
        expect(columns[0]?.scores.map((score) => [score.id, score.before, score.after])).toEqual([["xmc", 50, 80], ["safety", 50, 80]]);
        expect(columns[0]?.figures[0]).toMatchObject({ key: "protected_share", before: 40, after: 50 });
    });

    test("solutions for the same units with another set-up are not comparable", () => {
        const [a, b] = [{ runId: "a", unitIds: ["1", "2"] }, { runId: "b", unitIds: ["2", "1"] }];
        const edits = { network_edits: { x: 1 } };
        expect(notComparable([a, b], { a: run("A", 1, { agents: 5, ...edits }), b: run("B", 1, { agents: 5, network_edits: { x: 2 } }) })).toBe(false);
        expect(notComparable([a, b], { a: run("A", 1, { agents: 5 }), b: run("B", 2, { agents: 5 }) })).toBe(true);
        expect(notComparable([a, b], { a: run("A", 1, { agents: 5 }), b: run("B", 1, { agents: 9 }) })).toBe(true);
        expect(notComparable([a, { runId: "c", unitIds: ["3"] }], { a: run("A", 1), c: run("C", 2) })).toBe(false);
    });
});
