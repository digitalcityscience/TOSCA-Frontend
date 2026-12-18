import type { SimulationOutput, SimulationRunDetail } from "@store/geosimulation";
import { bboxAreaKm2, buildChangeSet, type Bbox, type ChangeSet } from "./featureEdits";
import { PROFILE_LIMITS } from "./simulationParameters";
import { bandOf, indexScore, kpiColumn, meanRow, xmcScore, type Band, type XmcIndex, type XmcRow } from "./xmc";

/** Key figures of a run (`kpis`); a run with changes repeats each one with the suffix `_baseline`. */
export type RunKpis = Record<string, number>;

export const REASONS = ["too_narrow", "surface", "mixed_traffic", "crossing", "obstacle", "construction"] as const;

/** Key figures shown in the comparison. `scale` 100 turns a fraction into percent; `better` is the direction that helps cyclists. */
const FIGURES: Array<{ key: string; unit: "%" | "km" | "min" | ""; scale: number; better: "up" | "down" }> = [
    { key: "protected_share", unit: "%", scale: 100, better: "up" },
    { key: "smooth_share", unit: "%", scale: 100, better: "up" },
    { key: "reach_5min_share", unit: "%", scale: 100, better: "up" },
    { key: "reach_15min_share", unit: "%", scale: 100, better: "up" },
    { key: "avoided_km", unit: "km", scale: 1, better: "down" },
    ...REASONS.map((reason) => ({ key: `avoided_km_${reason}`, unit: "km" as const, scale: 1, better: "down" as const })),
    { key: "mean_detour_factor", unit: "", scale: 1, better: "down" },
    { key: "mean_ride_minutes", unit: "min", scale: 1, better: "down" },
    { key: "unreachable_trips", unit: "", scale: 1, better: "down" },
    { key: "cycling_safety_score", unit: "", scale: 1, better: "up" },
];

export interface FigureRow { key: string; unit: "%" | "km" | "min" | ""; before: number; after: number; delta: number; verdict: "better" | "worse" | "same" }

/** Before, after and change of every key figure the run reports with its `_baseline`. Changes below display precision count as the same. */
export function figureRows(kpis: RunKpis): FigureRow[] {
    return FIGURES.flatMap(({ key, unit, scale, better }): FigureRow[] => {
        const base = kpis[`${key}_baseline`];
        if (kpis[key] === undefined || base === undefined) return [];
        const [before, after] = [base * scale, kpis[key] * scale];
        const delta = after - before;
        const verdict = Math.abs(delta) < 0.005 ? "same" : (delta > 0) === (better === "up") ? "better" : "worse";
        return [{ key, unit, before, after, delta, verdict }];
    });
}

/** The figures of one run, without the comparison (percent for shares). */
export function figureValues(kpis: RunKpis): Array<{ key: string; unit: FigureRow["unit"]; value: number }> {
    return FIGURES.filter(({ key }) => !key.startsWith("avoided_km_") && kpis[key] !== undefined)
        .map(({ key, unit, scale }) => ({ key, unit, value: kpis[key] * scale }));
}

/** Avoided kilometres per reason, largest first; reasons with none are left out. */
export function avoidedByReason(kpis: RunKpis): Array<{ reason: string; km: number }> {
    return REASONS.map((reason) => ({ reason, km: kpis[`avoided_km_${reason}`] ?? 0 })).filter((item) => item.km > 0).sort((a, b) => b.km - a.km);
}

/**
 * The row with the run's XmC scores in place of the matching columns: `xmc_safety_lane_width` replaces `safety_lane_width`.
 * With `baseline` the `_baseline` figures are used (the unchanged network); columns the run does not report keep their value.
 */
export function rowWithRun(row: XmcRow, kpis: RunKpis, baseline: boolean): XmcRow {
    const replaced = Object.keys(kpis)
        .filter((key) => key.startsWith("xmc_") && !key.endsWith("_baseline"))
        .flatMap((key) => {
            const value = kpis[baseline ? `${key}_baseline` : key];
            return value === undefined ? [] : [[key.slice("xmc_".length), Math.round(value)] as const];
        });
    return { ...row, ...Object.fromEntries(replaced) };
}

export interface KpiMove { column: string; title: string; before: number; after: number; bandBefore: Band; bandAfter: Band }

/** The KPIs of the indices whose score differs between the two rows, biggest change first. */
export function movedKpis(before: XmcRow, after: XmcRow, indices: XmcIndex[]): KpiMove[] {
    return indices.flatMap((index) => index.kpis.flatMap((kpi): KpiMove[] => {
        const column = kpiColumn(index, kpi);
        const [a, b] = [before[column], after[column]];
        return typeof a === "number" && typeof b === "number" && a !== b
            ? [{ column, title: kpi.title, before: a, after: b, bandBefore: bandOf(a), bandAfter: bandOf(b) }]
            : [];
    })).sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before));
}

export interface ScoreMove { id: string; title: string; before?: number; after?: number }

/** Each index's score and the XmC score (`id` `xmc`, counting only the `checked` indices) on both rows. */
export function scoreMoves(before: XmcRow, after: XmcRow, indices: XmcIndex[], checked: string[], xmcTitle: string): ScoreMove[] {
    return [
        { id: "xmc", title: xmcTitle, before: xmcScore(before, checked, indices), after: xmcScore(after, checked, indices) },
        ...indices.map((index) => ({ id: index.id, title: index.title, before: indexScore(index, before), after: indexScore(index, after) })),
    ];
}

/** An edit the user queued from an avoided street: its new surface and width. */
export interface PendingChange {
    id: string;
    name: string;
    reason: string;
    tripsLost: number;
    /** Extent of the street piece the user clicked, for the edit area. */
    bbox: Bbox;
    properties: Record<string, unknown>;
}

/** Box around the streets, padded (about 100 m) so the streets lie inside. */
export function editArea(boxes: Bbox[], pad = 0.001): Bbox {
    return [
        Math.min(...boxes.map((box) => box[0])) - pad, Math.min(...boxes.map((box) => box[1])) - pad,
        Math.max(...boxes.map((box) => box[2])) + pad, Math.max(...boxes.map((box) => box[3])) + pad,
    ];
}

/** `network_edits` of the pending changes, and whether the edit area is over the limit (4 km², `PROFILE_LIMITS`). */
export function networkEdits(changes: PendingChange[]): { changeSet: ChangeSet; areaKm2: number; tooLarge: boolean } {
    const area = editArea(changes.map((change) => change.bbox));
    const areaKm2 = bboxAreaKm2(area);
    return {
        changeSet: buildChangeSet(area, changes.map((change) => ({ kind: "update", id: change.id, properties: change.properties }))),
        areaKm2,
        tooLarge: areaKm2 > PROFILE_LIMITS.maxAreaKm2,
    };
}

/** A proposed solution: the run with changes and the statistical units selected when it was started. */
export interface XmcSolution { runId: string; unitIds: string[] }

const RUN_ID = /^[0-9a-f-]{8,}$/i;

/** Share link query: one solution is `?run=<run id>&units=<unit ids>`, several are `?runs=<run id>@<unit>.<unit>,<run id>@<unit>`. */
export function shareQuery(solutions: XmcSolution[]): Record<string, string> {
    const [only] = solutions;
    return solutions.length === 1 && only !== undefined
        ? { run: only.runId, units: only.unitIds.join(",") }
        : { runs: solutions.map((solution) => `${solution.runId}@${solution.unitIds.join(".")}`).join(",") };
}

/** The solutions of a share link (either form); `undefined` when the query is not one. */
export function parseShareQuery(query: Record<string, unknown>): XmcSolution[] | undefined {
    const { run, runs, units } = query;
    if (typeof runs === "string") {
        const list = runs.split(",").flatMap((part): XmcSolution[] => {
            const [runId = "", unitIds = ""] = part.split("@");
            return RUN_ID.test(runId.trim()) ? [{ runId: runId.trim(), unitIds: unitIds.split(".").map((id) => id.trim()).filter((id) => id !== "") }] : [];
        });
        return list.length > 0 ? list : undefined;
    }
    if (typeof run !== "string" || !RUN_ID.test(run)) return undefined;
    return [{ runId: run, unitIds: typeof units === "string" ? units.split(",").map((id) => id.trim()).filter((id) => id !== "") : [] }];
}

/** What the collection table needs of a run. */
export type SolutionRun = Pick<SimulationRunDetail, "title" | "kpis" | "parameters" | "seed">;

export interface SolutionColumn { runId: string; title: string; unitIds: string[]; scores: ScoreMove[]; figures: FigureRow[] }

/** One column per solution: XmC and index scores of ITS units (mean of their rows) before and after, and the key figures. Solutions whose run is not loaded are left out. */
export function solutionColumns(solutions: XmcSolution[], runs: Record<string, SolutionRun>, cityRows: XmcRow[], indices: XmcIndex[], checked: string[], xmcTitle: string): SolutionColumn[] {
    return solutions.flatMap(({ runId, unitIds }): SolutionColumn[] => {
        const run = runs[runId];
        if (run === undefined) return [];
        const row = meanRow(cityRows.filter((unit) => unitIds.includes(String(unit.statgebiet))));
        return [{ runId, title: run.title, unitIds, scores: scoreMoves(rowWithRun(row, run.kpis, true), rowWithRun(row, run.kpis, false), indices, checked, xmcTitle), figures: figureRows(run.kpis) }];
    });
}

/** True when two solutions for the same units differ in their set-up (parameters without `network_edits`, or seed), so their figures are not directly comparable. */
export function notComparable(solutions: XmcSolution[], runs: Record<string, SolutionRun>): boolean {
    const setups = solutions.flatMap(({ runId, unitIds }) => {
        const run = runs[runId];
        if (run === undefined) return [];
        const { network_edits: _edits, ...parameters } = run.parameters;
        return [{ units: [...unitIds].sort().join("."), setup: JSON.stringify({ parameters, seed: run.seed }) }];
    });
    return setups.some((a, i) => setups.some((b, j) => j > i && a.units === b.units && a.setup !== b.setup));
}

/** Colour of each avoided-street reason, as the run's own layer legend draws it. */
export function reasonColors(outputs: SimulationOutput[]): Record<string, string> {
    const legend = outputs.find((output) => output.kind === "vector_layer" && output.role === "avoided_streets");
    const items = legend?.kind === "vector_layer" ? legend.legend?.items ?? [] : [];
    return Object.fromEntries(items.flatMap((item) => item.color !== undefined && item.value !== undefined && item.value !== null ? [[String(item.value), item.color]] : []));
}
