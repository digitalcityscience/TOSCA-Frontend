import definitions from "../../config/xmc/definitions.json";

/** Catalog provider and workspace of the XmC mock layers. */
export const XMC_PROVIDER_ID = "019f4c95-d874-7336-bd30-1d051360813a";
export const XMC_WORKSPACE = "xmc";
export const XMC_UNITS_LAYER = "xmc_statistical_units";

export type Band = "low" | "moderate" | "good";

export interface XmcKpi { id: string; title: string; weight: number; modes: string[]; parameter: { id: string; title: string } }
export interface XmcIndex { id: string; title: string; kpis: XmcKpi[] }
/** A use case looks at `indices`, and of those at the KPIs of its transport `mode`. */
export interface XmcUseCase { id: string; title: string; available: boolean; mode: string; indices: string[]; triggered_by: string[]; simulation_model: string | null }
export interface XmcDefinitions { bands: Array<{ id: Band; below: number }>; indices: XmcIndex[]; use_cases: XmcUseCase[] }

/** One row of a layer: text columns and the integer scores (0 to 100) the contract names. */
export type XmcRow = Record<string, string | number | null>;

export const XMC_DEFINITIONS = definitions as XmcDefinitions;

/**
 * The indices a view works with: all of them for the overview (no use case), and for a use case
 * its indices with only the KPIs of its transport mode.
 */
export function indicesFor(useCase?: XmcUseCase): XmcIndex[] {
    if (useCase === undefined) return XMC_DEFINITIONS.indices;
    return XMC_DEFINITIONS.indices
        .filter((index) => useCase.indices.includes(index.id))
        .map((index) => ({ ...index, kpis: index.kpis.filter((kpi) => kpi.modes.includes(useCase.mode)) }));
}

/** Same colors as the catalog band styles. */
export const BAND_COLORS: Record<Band, string> = { low: "#d73027", moderate: "#fee08b", good: "#1a9850" };

export function kpiColumn(index: XmcIndex, kpi: XmcKpi): string {
    return `${index.id}_${kpi.id}`;
}

export function bandOf(score: number, bands = XMC_DEFINITIONS.bands): Band {
    return (bands.find((band) => score < band.below) ?? bands[bands.length - 1]).id;
}

function score(row: XmcRow, column: string): number | undefined {
    const value = row[column];
    return typeof value === "number" ? value : undefined;
}

/** Weighted mean of the index's KPI columns (weights renormalised over the KPIs the row has). */
export function indexScore(index: XmcIndex, row: XmcRow): number | undefined {
    const known = index.kpis.flatMap((kpi) => {
        const value = score(row, kpiColumn(index, kpi));
        return value === undefined ? [] : [{ value, weight: kpi.weight }];
    });
    const total = known.reduce((sum, item) => sum + item.weight, 0);
    if (total === 0) return undefined;
    return Math.round(known.reduce((sum, item) => sum + item.value * item.weight, 0) / total);
}

/** Mean of the scores of the checked indices. */
export function xmcScore(row: XmcRow, checked: string[], indices = XMC_DEFINITIONS.indices): number | undefined {
    const scores = indices
        .filter((index) => checked.includes(index.id))
        .flatMap((index) => indexScore(index, row) ?? []);
    return scores.length === 0 ? undefined : Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length);
}

export interface UnderperformingKpi { column: string; title: string; score: number; band: Band }
export interface UnderperformingGroup { index: XmcIndex; kpis: UnderperformingKpi[] }

/** KPIs in the low or moderate band, grouped by index, the group with the lowest KPI first. */
export function underperformingKpis(row: XmcRow, indices = XMC_DEFINITIONS.indices): UnderperformingGroup[] {
    return indices
        .map((index) => ({
            index,
            kpis: index.kpis.flatMap((kpi): UnderperformingKpi[] => {
                const column = kpiColumn(index, kpi);
                const value = score(row, column);
                const band = value === undefined ? "good" : bandOf(value);
                return value === undefined || band === "good" ? [] : [{ column, title: kpi.title, score: value, band }];
            }).sort((a, b) => a.score - b.score),
        }))
        .filter((group) => group.kpis.length > 0)
        .sort((a, b) => a.kpis[0].score - b.kpis[0].score);
}

/** Mean of every numeric column over the rows, rounded to integers like the stored scores; text columns are left out. */
export function meanRow(rows: XmcRow[]): XmcRow {
    const columns = new Set(rows.flatMap((row) => Object.keys(row).filter((column) => typeof row[column] === "number")));
    return Object.fromEntries([...columns].map((column) => {
        const values = rows.flatMap((row) => score(row, column) ?? []);
        return [column, Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)];
    }));
}

export interface KpiLine { column: string; title: string; score?: number; band?: Band }
export interface ParameterGroup { parameter: { id: string; title: string }; kpis: KpiLine[] }

function kpiLine(index: XmcIndex, kpi: XmcKpi, row: XmcRow): KpiLine {
    const column = kpiColumn(index, kpi);
    const value = score(row, column);
    return value === undefined ? { column, title: kpi.title } : { column, title: kpi.title, score: value, band: bandOf(value) };
}

const weakestFirst = (a: KpiLine, b: KpiLine): number => (a.score ?? Infinity) - (b.score ?? Infinity);

/** How many of the index's KPIs are in each band. */
export function bandCounts(index: XmcIndex, row: XmcRow): Record<Band, number> {
    const counts: Record<Band, number> = { low: 0, moderate: 0, good: 0 };
    index.kpis.forEach((kpi) => {
        const { band } = kpiLine(index, kpi, row);
        if (band !== undefined) counts[band]++;
    });
    return counts;
}

/** The index's KPIs grouped by parameter, weakest KPI first within a group and weakest group first. */
export function parameterGroups(index: XmcIndex, row: XmcRow): ParameterGroup[] {
    const groups = new Map<string, ParameterGroup>();
    index.kpis.forEach((kpi) => {
        const group = groups.get(kpi.parameter.id) ?? { parameter: kpi.parameter, kpis: [] };
        group.kpis.push(kpiLine(index, kpi, row));
        groups.set(kpi.parameter.id, group);
    });
    return [...groups.values()]
        .map((group) => ({ ...group, kpis: group.kpis.sort(weakestFirst) }))
        .sort((a, b) => weakestFirst(a.kpis[0], b.kpis[0]));
}

/** The KPIs that trigger the use case, with the row's score and band, weakest first; columns the definitions do not have are left out. */
export function triggerKpis(useCase: XmcUseCase, row: XmcRow): KpiLine[] {
    return useCase.triggered_by
        .flatMap((column) => XMC_DEFINITIONS.indices.flatMap((index) => index.kpis.filter((kpi) => kpiColumn(index, kpi) === column).map((kpi) => kpiLine(index, kpi, row))))
        .sort(weakestFirst);
}

/**
 * The union of the units' areas as one GeoJSON geometry.
 * shortcut: neighbouring units become the parts of a MultiPolygon, shared edges are not dissolved; upgrade with a union library if a consumer needs one ring.
 */
export function unitsGeometry(geometries: Array<GeoJSON.Polygon | GeoJSON.MultiPolygon>): GeoJSON.Polygon | GeoJSON.MultiPolygon | undefined {
    if (geometries.length <= 1) return geometries[0];
    return { type: "MultiPolygon", coordinates: geometries.flatMap((geometry) => geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates) };
}

/** Use cases triggered by an underperforming KPI of the row, judged on all KPIs. */
export function recommendedUseCases(row: XmcRow): XmcUseCase[] {
    const columns = new Set(underperformingKpis(row).flatMap((group) => group.kpis.map((kpi) => kpi.column)));
    return XMC_DEFINITIONS.use_cases.filter((useCase) => useCase.triggered_by.some((column) => columns.has(column)));
}

/**
 * MapLibre expression for the score the map colours by: a KPI column as stored, an index or `xmc`
 * computed from the KPI columns exactly as `indexScore` and `xmcScore` do, so map and panel agree.
 * With no index checked, `xmc` counts all of them.
 */
export function scoreExpression(column: string, checked: string[] = [], scope = XMC_DEFINITIONS.indices): unknown[] {
    const ofIndex = (index: XmcIndex): unknown[] => {
        const total = index.kpis.reduce((sum, kpi) => sum + kpi.weight, 0);
        return ["round", ["/", ["+", ...index.kpis.map((kpi) => ["*", kpi.weight, ["get", kpiColumn(index, kpi)]])], total]];
    };
    const index = scope.find((candidate) => candidate.id === column);
    if (index !== undefined) return ofIndex(index);
    if (column !== "xmc") return ["get", column];
    const counted = scope.filter((candidate) => checked.includes(candidate.id));
    const indices = counted.length > 0 ? counted : scope;
    return ["round", ["/", ["+", ...indices.map(ofIndex)], indices.length]];
}

/** Filters for the three band fill layers of a catalog style (low, moderate, good), on `column`. Same three bands as the catalog styles. */
export function bandFilters(column: string, checked?: string[], scope?: XmcIndex[]): unknown[] {
    const value = scoreExpression(column, checked, scope);
    const [low, moderate] = XMC_DEFINITIONS.bands;
    return [
        ["<", value, low.below],
        ["all", [">=", value, low.below], ["<", value, moderate.below]],
        [">=", value, moderate.below],
    ];
}
