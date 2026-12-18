import { beforeEach, describe, expect, test, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useXmcStore } from "./xmc";
import { XMC_DEFINITIONS } from "@helpers/xmc";

const square = (west: number, south: number, east: number, north: number): GeoJSON.Polygon => ({
    type: "Polygon",
    coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]],
});
const units: Record<string, { properties: Record<string, unknown>; geometry: GeoJSON.Polygon }> = {
    "2001": { properties: { statgebiet: "2001", stadtteil: "HafenCity", bezirk: "Mitte", safety_lane_width: 30 }, geometry: square(9.9, 53.4, 10, 53.5) },
    "2002": { properties: { statgebiet: "2002", stadtteil: "Altona", bezirk: "Altona", safety_lane_width: 50 }, geometry: square(10, 53.5, 10.1, 53.6) },
};
const cycling = XMC_DEFINITIONS.use_cases.find((useCase) => useCase.id === "cycling");

describe("xmc store", () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.stubGlobal("fetch", vi.fn(async (url: string) => {
            const filter = new URL(String(url)).searchParams.get("cql_filter");
            const features = filter === null ? Object.values(units).map(({ properties }) => ({ properties })) : [units[filter.match(/'(\d+)'/)![1]]];
            return { ok: true, json: async () => ({ features }) };
        }));
    });

    test("clicking units adds them, clicking again removes them; the panel shows the mean", async () => {
        const store = useXmcStore();
        await store.loadCity();
        expect(store.row.safety_lane_width).toBe(40);
        await store.toggleUnit("2001");
        expect(store.row.safety_lane_width).toBe(30);
        await store.toggleUnit("2002");
        expect(store.selection.map((unit) => unit.row.statgebiet)).toEqual(["2001", "2002"]);
        expect(store.row.safety_lane_width).toBe(40);
        expect(store.bounds).toEqual([9.9, 53.4, 10.1, 53.6]);
        expect(store.studyArea?.type).toBe("MultiPolygon");
        await store.toggleUnit("2001");
        expect(store.selection.map((unit) => unit.row.statgebiet)).toEqual(["2002"]);
        expect(store.studyArea).toEqual(units["2002"].geometry);
        store.clearSelection();
        expect(store.selection).toEqual([]);
        expect(store.studyArea).toBeUndefined();
    });

    test("opening a use case narrows the indices, the overview has all of them", () => {
        const store = useXmcStore();
        const all = store.indices.length;
        store.openUseCase(cycling);
        expect(store.step).toBe(3);
        expect(store.indices.map((index) => index.id).sort()).toEqual(["proximity", "safety"]);
        expect([...store.checked].sort()).toEqual(["proximity", "safety"]);
        store.openUseCase(undefined);
        expect(store.useCase).toBeUndefined();
        expect(store.checked).toHaveLength(all);
    });

    test("Back leaves the use case and keeps the selection; later steps go one step back", async () => {
        const store = useXmcStore();
        await store.toggleUnit("2001");
        store.openUseCase(cycling);
        store.back();
        expect(store.useCase).toBeUndefined();
        expect(store.step).toBe(1);
        expect(store.selection).toHaveLength(1);
        store.openUseCase(cycling);
        store.goTo(4);
        expect(store.step).toBe(3);
        store.beginBaseline("run-1", { modelId: "m", parameters: {}, seed: null });
        expect(store.step).toBe(4);
        store.back();
        expect(store.step).toBe(3);
        store.goTo(4);
        expect(store.step).toBe(4);
        store.goTo(5);
        expect(store.step).toBe(4);
        store.goTo(3);
        expect(store.step).toBe(3);
        store.goTo(1);
        expect(store.useCase).toBeUndefined();
        expect(store.selection).toHaveLength(1);
    });

    test("with a finished run with changes Back skips what has no run; leaving the use case forgets the runs", () => {
        const store = useXmcStore();
        store.openUseCase(cycling);
        store.rerun = { execution_state: "succeeded", kpis: {} } as never;
        store.baselineId = "run-1";
        store.baseline = { execution_state: "succeeded", kpis: {} } as never;
        store.goTo(7);
        expect(store.step).toBe(7);
        store.back();
        expect(store.step).toBe(6);
        store.back();
        expect(store.step).toBe(5);
        store.addChange({ id: "a", name: "", reason: "surface", tripsLost: 1, bbox: [0, 0, 1, 1], properties: {} });
        store.addChange({ id: "a", name: "", reason: "surface", tripsLost: 1, bbox: [0, 0, 1, 1], properties: { breite: 3 } });
        expect(store.pending).toHaveLength(1);
        store.removeChange("a");
        expect(store.pending).toEqual([]);
        store.openUseCase(undefined);
        expect(store.baseline).toBeUndefined();
        expect(store.rerun).toBeUndefined();
    });

    test("a share link selects the units and opens Index read-only; an unreadable run says so", async () => {
        const run = { id: "01a25b59-d6d7", execution_state: "succeeded", model: { key: "hamburg-bike-abm" }, kpis: { xmc_safety_lane_width: 60, xmc_safety_lane_width_baseline: 16 } };
        const load = vi.fn(async (_url: string): Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }> => ({ ok: true, status: 200, json: async () => run }));
        vi.stubGlobal("fetch", vi.fn(async (url: string) => String(url).includes("/runs/") ? load(url) : ({ ok: true, json: async () => ({ features: [units["2001"]] }) })));
        const store = useXmcStore();
        await store.openShared([{ runId: "01a25b59-d6d7", unitIds: ["2001"] }]);
        expect(store.selection).toHaveLength(1);
        expect(store.useCase?.id).toBe("cycling");
        expect([store.step, store.readOnly, store.runProblem]).toEqual([7, true, undefined]);
        expect(store.reachable(5)).toBe(false);
        expect(store.reachable(6)).toBe(true);
        store.back();
        expect(store.step).toBe(6);
        store.back();
        expect(store.useCase).toBeUndefined();

        load.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) });
        await store.openShared([{ runId: "01a25b59-d6d7", unitIds: ["2001"] }]);
        expect(store.runProblem).toBe("unreadable");
        expect(store.step).toBe(7);
    });

    test("a share link with several runs fills the list, skips unreadable runs; the list survives resets and a solution can be shown or removed", async () => {
        const run = (id: string) => ({ id, execution_state: "succeeded", model: { key: "hamburg-bike-abm" }, title: id, kpis: { xmc_safety_lane_width: 60, xmc_safety_lane_width_baseline: 16 } });
        vi.stubGlobal("fetch", vi.fn(async (url: string) => {
            const text = String(url);
            if (text.includes("/runs/")) return text.includes("gone") ? { ok: false, status: 404, json: async () => ({}) } : { ok: true, status: 200, json: async () => run(text.includes("run-bbbbbbbb") ? "run-bbbbbbbb" : "run-aaaaaaaa") };
            const id = new URL(text).searchParams.get("cql_filter")!.match(/'(\d+)'/)![1];
            return { ok: true, json: async () => ({ features: [units[id]] }) };
        }));
        const store = useXmcStore();
        await store.openShared([{ runId: "run-gone", unitIds: ["2001"] }, { runId: "run-aaaaaaaa", unitIds: ["2001"] }, { runId: "run-bbbbbbbb", unitIds: ["2002"] }]);
        expect(store.solutions.map((solution) => solution.runId)).toEqual(["run-aaaaaaaa", "run-bbbbbbbb"]);
        expect([store.rerunId, store.runProblem]).toEqual(["run-aaaaaaaa", undefined]);
        await store.showSolution("run-bbbbbbbb");
        expect([store.rerunId, store.selection.map((unit) => unit.row.statgebiet)]).toEqual(["run-bbbbbbbb", ["2002"]]);
        store.openUseCase(undefined);
        store.clearSelection();
        expect(store.solutions).toHaveLength(2);
        store.removeSolution("run-aaaaaaaa");
        expect(store.solutions.map((solution) => solution.runId)).toEqual(["run-bbbbbbbb"]);
        await store.openShared([{ runId: "run-gone", unitIds: ["2001"] }]);
        expect([store.runProblem, store.solutions]).toEqual(["unreadable", []]);
    });
});
