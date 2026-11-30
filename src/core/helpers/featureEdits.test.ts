import { describe, expect, test } from "vitest";
import {
    bboxAreaKm2,
    buildChangeSet,
    changeSetSize,
    connectingLine,
    featuresEndingAt,
    isValidBbox,
    lineEnds,
    nearestEnd,
    type Position,
} from "./featureEdits";

describe("change set builder", () => {
    const area: [number, number, number, number] = [9.98, 53.54, 10.0, 53.55];

    test("builds the spec's shape from an edit list", () => {
        const created = connectingLine([9.99, 53.545], [9.991, 53.546], { oberflaeche: "Asphalt" });
        const changeSet = buildChangeSet(area, [
            { kind: "delete", ids: ["DEHH_123"] },
            { kind: "update", id: "DEHH_789", properties: { oberflaeche: "Kopfsteinpflaster" } },
            { kind: "create", feature: created },
        ]);
        expect(changeSet).toEqual({
            area,
            deleted: ["DEHH_123"],
            updated: [{ id: "DEHH_789", properties: { oberflaeche: "Kopfsteinpflaster" } }],
            created: [{ type: "Feature", geometry: { type: "LineString", coordinates: [[9.99, 53.545], [9.991, 53.546]] }, properties: { oberflaeche: "Asphalt" } }],
        });
        expect(changeSetSize(changeSet)).toBe(3);
    });

    test("merges updates of one feature, drops updates of deleted ones and repeated deletes", () => {
        const changeSet = buildChangeSet(area, [
            { kind: "update", id: "a", properties: { x: 1 } },
            { kind: "update", id: "a", properties: { y: 2 } },
            { kind: "update", id: "b", properties: { x: 1 } },
            { kind: "delete", ids: ["b", "c"] },
            { kind: "delete", ids: ["c"] },
        ]);
        expect(changeSet.updated).toEqual([{ id: "a", properties: { x: 1, y: 2 } }]);
        expect(changeSet.deleted).toEqual(["b", "c"]);
        expect(buildChangeSet(area, [])).toEqual({ area, deleted: [], updated: [], created: [] });
    });
});

describe("edit area", () => {
    test("valid boxes and their size", () => {
        expect(isValidBbox([9.98, 53.54, 10.0, 53.55])).toBe(true);
        expect(isValidBbox([10, 53.54, 9.98, 53.55])).toBe(false);
        expect(isValidBbox([9.98, 53.54, 10.0])).toBe(false);
        // 1° × 1° at the equator is about 111.2 km × 110.6 km
        expect(bboxAreaKm2([0, 0, 1, 1])).toBeCloseTo(12364, -1);
        expect(bboxAreaKm2([9.98, 53.54, 10.0, 53.55])).toBeCloseTo(1.465, 2);
    });
});

describe("graph tools", () => {
    test("line ends, with pieces clipped at tile edges joined", () => {
        const ends = lineEnds([
            { id: "a", geometry: { type: "LineString", coordinates: [[0, 0], [1, 0]] } },
            { id: "b", geometry: { type: "LineString", coordinates: [[1, 0], [1.5, 0], [2.1, 0]] } },
            { id: "b", geometry: { type: "LineString", coordinates: [[1.9, 0], [3, 0]] } },
            { id: "c", geometry: { type: "MultiLineString", coordinates: [[[1, 0], [1, 1]]] } },
            { id: "p", geometry: { type: "Point", coordinates: [5, 5] } },
        ]);
        expect([...ends]).toEqual([
            ["a", [[0, 0], [1, 0]]],
            ["b", [[1, 0], [3, 0]]],
            ["c", [[1, 0], [1, 1]]],
        ]);
        expect(featuresEndingAt(ends, [1, 0])).toEqual(["a", "b", "c"]);
        expect(featuresEndingAt(ends, [3, 0])).toEqual(["b"]);
    });

    test("snaps to the nearest end within the pixel tolerance", () => {
        const project = ([x, y]: Position) => ({ x: x * 100, y: y * 100 });
        const ends: Array<[Position, Position]> = [[[0, 0], [1, 0]], [[1, 0], [1, 1]]];
        expect(nearestEnd(ends, { x: 95, y: 3 }, project)).toEqual([1, 0]);
        expect(nearestEnd(ends, { x: 50, y: 50 }, project)).toBeUndefined();
    });
});
