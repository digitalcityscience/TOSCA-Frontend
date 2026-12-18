import { acceptHMRUpdate, defineStore } from "pinia";
import { computed, ref } from "vue";
import bbox from "@turf/bbox";
import { getConfig } from "../core/config";
import { authFetch } from "../auth/authFetch";
import { indicesFor, kpiColumn, meanRow, unitsGeometry, XMC_DEFINITIONS, XMC_UNITS_LAYER, XMC_WORKSPACE, type XmcRow, type XmcUseCase } from "@helpers/xmc";
import { reportDeveloperError } from "@helpers/userFacingError";
import { isNotFoundError } from "./backend";
import { isRunInProgress, StartRunError, useGeosimulationStore, type SimulationRunDetail } from "./geosimulation";
import { networkEdits, type PendingChange, type SolutionRun, type XmcSolution } from "@helpers/xmcRun";
import { rememberRun } from "@helpers/simulationMyRuns";

export type XmcBbox = [number, number, number, number];

/** A selected statistical unit: its scores and its area. */
export interface XmcUnit {
    row: XmcRow;
    geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
}

interface WfsCollection { features: Array<{ properties: XmcRow; geometry: XmcUnit["geometry"] }> }

/** Read a layer of the `xmc` workspace from GeoServer (WFS, GeoJSON), without login. */
async function wfs(layer: string, params: Record<string, string>): Promise<WfsCollection> {
    const query = new URLSearchParams({
        service: "WFS", version: "2.0.0", request: "GetFeature", outputFormat: "application/json", srsName: "EPSG:4326",
        typeNames: `${XMC_WORKSPACE}:${layer}`, ...params,
    });
    const response = await authFetch(`${String(getConfig("VITE_GEOSERVER_BASE_URL") ?? "").replace(/\/+$/, "")}/ows?${query.toString()}`);
    if (!response.ok) throw new Error(`GeoServer WFS answered ${response.status}`);
    return await response.json() as WfsCollection;
}

/** Every score column of the definitions, so the city request carries no geometry. */
const SCORE_COLUMNS = ["xmc", ...XMC_DEFINITIONS.indices.flatMap((index) => [index.id, ...index.kpis.map((kpi) => kpiColumn(index, kpi))])];

const unitId = (unit: XmcUnit): string => String(unit.row.statgebiet);

const POLL_MS = 5000;

/** What the user submitted in Set up: the second run repeats it with the street changes added. */
export interface XmcSetup { modelId: string; parameters: Record<string, unknown>; seed: number | null }

export const useXmcStore = defineStore("xmc", () => {
    /** Scores of all statistical units, for the city mean. */
    const cityRows = ref<XmcRow[]>([]);
    /** The selected units, in click order. */
    const selection = ref<XmcUnit[]>([]);
    const error = ref(false);
    /** The opened use case; none is the overview over all indices and KPIs. */
    const useCase = ref<XmcUseCase>();
    /** Step of the use case stepper: 1 Diagnose and 2 Choose are the overview, 3 Set up is the first step inside a use case. */
    const step = ref(1);
    /** The indices and KPIs of the current view. */
    const indices = computed(() => indicesFor(useCase.value));
    /** Indices that count into the XmC score. */
    const checked = ref(XMC_DEFINITIONS.indices.map((index) => index.id));
    /** Column that colours the map: `xmc`, an index or a KPI column. */
    const column = ref("xmc");

    /** Mean scores of the selected units; of the whole city when none is selected. */
    const row = computed(() => meanRow(selection.value.length > 0 ? selection.value.map((unit) => unit.row) : cityRows.value));
    /** The selected units' area, for the run parameter `study_area`. */
    const studyArea = computed(() => unitsGeometry(selection.value.map((unit) => unit.geometry)));
    const bounds = computed(() => selection.value.length === 0 ? undefined : bbox({ type: "GeometryCollection", geometries: selection.value.map((unit) => unit.geometry) }) as XmcBbox);

    const geosimulation = useGeosimulationStore();
    /** Step 3 input, kept so Set up shows it again after Back. */
    const setup = ref<XmcSetup>();
    /** The run on the unchanged network (step 4) and the run with the street changes (steps 6 and 7); each holds before and after. */
    const baseline = ref<SimulationRunDetail>();
    const rerun = ref<SimulationRunDetail>();
    const baselineId = ref<string>();
    const rerunId = ref<string>();
    const pending = ref<PendingChange[]>([]);
    /**
     * The proposed solutions: each finished run with changes and the units selected when it was started. `rerun` is the one shown now.
     * shortcut: the list lives in memory, upgrade to a saved proposal on the backend
     */
    const solutions = ref<XmcSolution[]>([]);
    /** The runs of `solutions` by id, for the collection table. */
    const solutionRuns = ref<Record<string, SolutionRun>>({});
    /** A run could not be read (`unreadable`) or has no before and after (`noChanges`); set for a share link. */
    const runProblem = ref<"unreadable" | "noChanges">();
    /** Why the second run did not start. */
    const startError = ref("");
    const starting = ref(false);
    /** Outline the edited streets on the map (step 6). */
    const outline = ref(true);
    /** Opened from a share link: steps 6 and 7 only, no edits. */
    const readOnly = ref(false);
    let ticket = 0;

    /** Steps that can be shown now: a step needs the run before it. */
    function reachable(next: number): boolean {
        if (next < 3) return true;
        if (readOnly.value) return next >= 6 && rerun.value?.execution_state === "succeeded";
        if (next === 3) return true;
        if (next === 4) return baselineId.value !== undefined;
        if (next === 5) return baseline.value?.execution_state === "succeeded";
        return rerun.value?.execution_state === "succeeded";
    }

    /** Follow a run until it finishes; the finished rerun opens Compare. */
    async function follow(id: string, target: "baseline" | "rerun", unitIds: string[] = []): Promise<void> {
        const mine = ++ticket;
        for (;;) {
            try {
                const run = await geosimulation.loadRun(id);
                if (mine !== ticket) return;
                (target === "baseline" ? baseline : rerun).value = run;
                if (!isRunInProgress(run.execution_state)) {
                    if (target === "rerun" && run.execution_state === "succeeded") addSolution(run, unitIds);
                    if (target === "rerun" && run.execution_state === "succeeded" && !readOnly.value) step.value = 6;
                    return;
                }
            } catch (err) {
                if (mine !== ticket) return;
                // A run the visitor may not read answers like a missing one: no use waiting.
                if (isNotFoundError(err)) {
                    runProblem.value = "unreadable";
                    return;
                }
            }
            await new Promise((resolve) => setTimeout(resolve, POLL_MS));
            if (mine !== ticket) return;
        }
    }

    /** Add a finished run with changes to the solutions; one run is added once. */
    function addSolution(run: SimulationRunDetail, unitIds: string[]): void {
        solutionRuns.value = { ...solutionRuns.value, [run.id]: run };
        if (!solutions.value.some((solution) => solution.runId === run.id)) solutions.value = [...solutions.value, { runId: run.id, unitIds }];
    }

    function removeSolution(runId: string): void {
        solutions.value = solutions.value.filter((solution) => solution.runId !== runId);
        solutionRuns.value = Object.fromEntries(Object.entries(solutionRuns.value).filter(([id]) => id !== runId));
    }

    /** Show a solution: select its units and make its run the one shown, so the map and the index follow. */
    async function showSolution(runId: string): Promise<void> {
        const solution = solutions.value.find((item) => item.runId === runId);
        const run = solutionRuns.value[runId] as SimulationRunDetail | undefined;
        if (solution === undefined || run === undefined || rerunId.value === runId) return;
        rerunId.value = runId;
        rerun.value = run;
        selection.value = [];
        await Promise.all(solution.unitIds.map((id) => toggleUnit(id)));
    }

    // `resetRuns` leaves `solutions` alone: they outlive a new baseline, another use case and other units.
    function resetRuns(): void {
        ticket++;
        baseline.value = rerun.value = undefined;
        baselineId.value = rerunId.value = runProblem.value = setup.value = undefined;
        pending.value = [];
        startError.value = "";
        readOnly.value = false;
    }

    /** The run form started the first run: show its progress (step 4). */
    function beginBaseline(id: string, submitted: XmcSetup): void {
        resetRuns();
        setup.value = submitted;
        baselineId.value = id;
        step.value = 4;
        void follow(id, "baseline");
    }

    function addChange(change: PendingChange): void {
        pending.value = [...pending.value.filter((item) => item.id !== change.id), change];
    }

    function removeChange(id: string): void {
        pending.value = pending.value.filter((item) => item.id !== id);
    }

    /** Start the second run: same parameters and seed, plus the pending changes as `network_edits`. */
    async function startRerun(): Promise<void> {
        if (setup.value === undefined || pending.value.length === 0) return;
        const unitIds = selection.value.map(unitId);
        startError.value = "";
        const { changeSet, tooLarge } = networkEdits(pending.value);
        if (tooLarge) {
            startError.value = "tooLarge";
            return;
        }
        starting.value = true;
        try {
            const run = await geosimulation.startRun(setup.value.modelId, { parameters: { ...setup.value.parameters, network_edits: changeSet }, seed: setup.value.seed });
            rememberRun({ id: run.id, modelId: setup.value.modelId, title: run.title, startedAt: run.created_at, kind: "run" });
            rerun.value = undefined;
            rerunId.value = run.id;
            void follow(run.id, "rerun", unitIds);
        } catch (err) {
            if (!(err instanceof StartRunError)) throw err;
            startError.value = [err.message, ...err.parameterErrors].join(" ");
        } finally {
            starting.value = false;
        }
    }

    /** Open a share link: load the runs with changes, show the first with its units on Index (step 7) read-only. A run that cannot be read is left out. */
    async function openShared(shared: XmcSolution[]): Promise<void> {
        selection.value = [];
        const loaded = await Promise.all(shared.map(async (item) => {
            try {
                return await geosimulation.loadRun(item.runId);
            } catch (err) {
                if (!isNotFoundError(err)) reportDeveloperError(`Opening shared run ${item.runId}`, err);
                return undefined;
            }
        }));
        const readable = shared.flatMap((item, position) => loaded[position] === undefined ? [] : [{ ...item, run: loaded[position] as SimulationRunDetail }]);
        const withChanges = readable.filter(({ run }) => run.execution_state !== "succeeded" || Object.keys(run.kpis).some((key) => key.endsWith("_baseline")));
        const first = withChanges[0] ?? readable[0];
        const problem = first === undefined ? "unreadable" : withChanges.length === 0 ? "noChanges" : undefined;
        await Promise.all((first ?? shared[0])?.unitIds.map((id) => toggleUnit(id)) ?? []);
        openUseCase(XMC_DEFINITIONS.use_cases.find((candidate) => candidate.simulation_model === first?.run.model.key) ?? XMC_DEFINITIONS.use_cases.find((candidate) => candidate.available));
        readOnly.value = true;
        solutions.value = [];
        solutionRuns.value = {};
        withChanges.filter(({ run }) => run.execution_state === "succeeded").forEach(({ run, unitIds }) => addSolution(run, unitIds));
        rerunId.value = first?.runId;
        rerun.value = first?.run;
        runProblem.value = problem;
        step.value = 7;
        if (first !== undefined && isRunInProgress(first.run.execution_state)) void follow(first.runId, "rerun", first.unitIds);
    }

    async function loadCity(): Promise<void> {
        if (cityRows.value.length > 0) return;
        try {
            // No geometry: the rows are small. The map draws the shapes from tiles.
            cityRows.value = (await wfs(XMC_UNITS_LAYER, { propertyName: ["statgebiet", "stadtteil_nr", "stadtteil", "bezirk", ...SCORE_COLUMNS].join(",") })).features.map((feature) => feature.properties);
        } catch (err) {
            error.value = true;
            reportDeveloperError("Loading XmC unit scores", err);
        }
    }

    /** Add the unit to the selection, or remove it when it is selected already. */
    async function toggleUnit(statgebiet: string | number): Promise<void> {
        const id = String(statgebiet);
        if (selection.value.some((unit) => unitId(unit) === id)) {
            selection.value = selection.value.filter((unit) => unitId(unit) !== id);
            return;
        }
        try {
            const [feature] = (await wfs(XMC_UNITS_LAYER, { cql_filter: `statgebiet='${id.replaceAll("'", "''")}'` })).features;
            if (feature === undefined || selection.value.some((unit) => unitId(unit) === id)) return;
            selection.value = [...selection.value, { row: feature.properties, geometry: feature.geometry }];
        } catch (err) {
            error.value = true;
            reportDeveloperError("Loading a statistical unit", err);
        }
    }

    /** Open a use case (step 3), or return to the overview with `undefined`; the selection stays. */
    function openUseCase(next?: XmcUseCase): void {
        resetRuns();
        useCase.value = next;
        step.value = next === undefined ? 1 : 3;
        checked.value = indicesFor(next).map((index) => index.id);
        column.value = "xmc";
    }

    /** Back to the previous step that can be shown; from the first step of a use case to the overview. */
    function back(): void {
        let previous = step.value - 1;
        while (previous >= 3 && !reachable(previous)) previous--;
        if (previous < 3) openUseCase(undefined);
        else step.value = previous;
    }

    /** Jump to a step that can be shown; steps 1 and 2 are the overview. */
    function goTo(next: number): void {
        if (next < 3) openUseCase(undefined);
        else if (reachable(next)) step.value = next;
    }

    function clearSelection(): void {
        selection.value = [];
        openUseCase(undefined);
    }

    return { setup, baseline, rerun, baselineId, rerunId, pending, solutions, solutionRuns, removeSolution, showSolution, runProblem, startError, starting, outline, readOnly, reachable, beginBaseline, addChange, removeChange, startRerun, openShared, cityRows, selection, error, useCase, step, indices, checked, column, row, studyArea, bounds, loadCity, toggleUnit, openUseCase, back, goTo, clearSelection };
});

if (import.meta.hot) {
    import.meta.hot.accept(acceptHMRUpdate(useXmcStore, import.meta.hot));
}
