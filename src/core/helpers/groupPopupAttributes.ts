import type { CatalogLayerGroupManifest } from "../../store/geoserver";
import { toscaAttributes } from "./styleProfile";

/**
 * Load popup attribute metadata omitted by older group manifests.
 *
 * @remarks
 * Reads the top-level `tosca:attributes` metadata from each referenced MBStyle
 * document when `styles[styleId].attributes` is absent. Explicit manifest lists,
 * including empty arrays, take precedence. Requests for the same URL are shared
 * within this call; SLD styles are skipped. Missing or malformed metadata leaves
 * the style unchanged, and a failed request is logged without blocking the group.
 * Member-specific overrides are applied by `withPopupAttributes`.
 *
 * Style JSON metadata works for both standalone layers and groups without a
 * separate manifest attributes field. The catalog backend must persist and serve
 * the documents; this frontend consumes them and supplies no catalog editing UI
 * or database migration.
 *
 * @param styles - Styles indexed by their group manifest keys.
 * @param loadStyle - Loader for the original catalog style document.
 * @returns Style records enriched with their configured popup attributes.
 */
export async function resolveGroupPopupAttributes(
    styles: CatalogLayerGroupManifest["styles"],
    loadStyle: (href: string) => Promise<unknown>,
): Promise<CatalogLayerGroupManifest["styles"]> {
    const requests = new Map<string, Promise<unknown>>();
    const entries = await Promise.all(Object.entries(styles).map(async ([key, style]) => {
        if (style.attributes !== undefined || style.format !== "mbstyle") return [key, style] as const;
        try {
            let request = requests.get(style.href);
            if (request === undefined) {
                request = loadStyle(style.href);
                requests.set(style.href, request);
            }
            const attributes = toscaAttributes(await request);
            if (attributes === undefined) return [key, style] as const;
            return [key, { ...style, attributes }] as const;
        } catch (error) {
            console.warn(`Could not load popup attributes for group style ${style.name}`, error);
            return [key, style] as const;
        }
    }));
    return Object.fromEntries(entries);
}
