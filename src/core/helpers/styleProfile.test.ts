import { describe, expect, test } from "vitest";
import {
    type ToscaStyle,
    toscaAttributes,
    toscaLegendLabel,
    toscaMemberId,
    toscaRole,
    toscaStyleId,
} from "./styleProfile";

// The example of the backend's style profile page; the annotation is the type check.
const example: ToscaStyle = {
    version: 8,
    metadata: {
        "tosca:attributes": [
            { name: "name", labels: { en: "Name", de: "Name" } },
            {
                name: "noise_db",
                labels: { en: "Noise level (dB)", de: "Lärmpegel (dB)" },
                nullLabel: { en: "Not measured", de: "Nicht gemessen" },
            },
        ],
    },
    layers: [
        {
            id: "noise-fill",
            type: "fill",
            metadata: { "tosca:legend-label": "Road noise" },
            paint: { "fill-color": "#d95f0e" },
        },
    ],
};

describe("style profile readers", () => {
    test("read the example document", () => {
        expect(toscaAttributes(example)?.map((attribute) => attribute.name)).toEqual(["name", "noise_db"]);
        expect(toscaLegendLabel(example.layers[0])).toBe("Road noise");
    });

    test.each([
        ["member id", toscaMemberId, "tosca:member-id"],
        ["style id", toscaStyleId, "tosca:style-id"],
    ])("%s: valid, missing, malformed", (_name, read, key) => {
        expect(read({ metadata: { [key]: "abc" } })).toBe("abc");
        expect(read({ metadata: {} })).toBeUndefined();
        expect(read({})).toBeUndefined();
        expect(read(undefined)).toBeUndefined();
        expect(read({ metadata: { [key]: 7 } })).toBeUndefined();
        expect(read({ metadata: "tosca" })).toBeUndefined();
        expect(read({ metadata: [] })).toBeUndefined();
    });

    test("role: valid, missing, malformed", () => {
        expect(toscaRole({ metadata: { "tosca:role": "highlight" } })).toBe("highlight");
        expect(toscaRole({ metadata: {} })).toBeUndefined();
        expect(toscaRole({ metadata: { "tosca:role": "other" } })).toBeUndefined();
        expect(toscaRole({ metadata: { "tosca:role": true } })).toBeUndefined();
    });

    test("legend label: order, missing, malformed", () => {
        expect(toscaLegendLabel({ metadata: { "tosca:legend-label": " A ", "legend-label": "B", title: "C" } })).toBe("A");
        expect(toscaLegendLabel({ metadata: { "tosca:legend-label": "  ", "legend-label": "B", title: "C" } })).toBe("B");
        expect(toscaLegendLabel({ metadata: { "tosca:legend-label": 3, title: "C" } })).toBe("C");
        expect(toscaLegendLabel({ metadata: {} })).toBeUndefined();
        expect(toscaLegendLabel({ metadata: null })).toBeUndefined();
    });

    test("attributes: valid, missing, malformed", () => {
        expect(toscaAttributes({ metadata: { "tosca:attributes": [] } })).toEqual([]);
        expect(toscaAttributes({ metadata: { "tosca:attributes": [{ name: "a" }] } })).toEqual([{ name: "a" }]);
        expect(toscaAttributes({ metadata: {} })).toBeUndefined();
        expect(toscaAttributes({})).toBeUndefined();
        expect(toscaAttributes(null)).toBeUndefined();
        expect(toscaAttributes({ metadata: { "tosca:attributes": "name" } })).toBeUndefined();
        expect(toscaAttributes({ metadata: { "tosca:attributes": [{ label: "no name" }] } })).toBeUndefined();
        expect(toscaAttributes({ metadata: { "tosca:attributes": [{ name: "a", labels: { en: 1 } }] } })).toBeUndefined();
    });
});
