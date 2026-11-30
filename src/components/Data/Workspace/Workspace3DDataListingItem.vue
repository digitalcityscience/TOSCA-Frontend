<template>
    <div class="workspace-detail space-y-3 pt-1">
        <Workspace3DLayerListingItem
            v-for="item in demoTilesets"
            :key="item.identifier"
            :identifier="item.identifier"
            :title="item.title"
            :description="item.description"
            :tileset-url="item.tilesetUrl"
            :attribution="item.attribution"
            :min-zoom="item.minZoom"
        />
    </div>
</template>

<script setup lang="ts">
// Mock "workspace" for 3D data: this deliberately bypasses the real catalog
// fetch (geoserver.getLayerList) that WorkspaceListingItem.vue uses, since
// there is no server-side 3D Tiles catalog entry yet. Once one exists, this
// component (and its accordion entry in WorkspaceListing.vue) can be removed
// in favor of the real catalog-driven flow.
import { useI18n } from "vue-i18n";
import { computed } from "vue";
import Workspace3DLayerListingItem from "@components/Data/Layer/Workspace3DLayerListingItem.vue";
import { BASEMAP_DE_ATTRIBUTION } from "../../../config/mapConfig";

const { t } = useI18n();
const demoTilesets = computed(() => [
    {
        identifier: "hamburg-lod3-untextured",
        title: t("workspace.demo3d.itemTitle"),
        description: t("workspace.demo3d.itemDescription"),
        tilesetUrl: "https://www.daten-hamburg.de/gdi3d/datasource-data/LoD3_untexturiert/tileset.json",
        attribution: undefined,
        minZoom: undefined,
    },
    // basemap.de 3D Gebäude, Germany-wide. Beta service: its license allows use for testing only.
    // The EPSG:4326 tilesets are standard 3D Tiles; the 3857 one needs basemap.de's own Three.js plugin.
    {
        identifier: "basemapde-lod2-height-zero",
        title: t("workspace.demo3d.lod2FlatTitle"),
        description: t("workspace.demo3d.lod2FlatDescription"),
        tilesetUrl: "https://sgx.geodatenzentrum.de/gdz_basemapde_3d_gebaeude/lod2_4326_null.json",
        attribution: BASEMAP_DE_ATTRIBUTION,
        // Germany-wide tileset: only load it at street level.
        minZoom: 14,
    },
    {
        identifier: "basemapde-lod2-dgm5",
        title: t("workspace.demo3d.lod2TerrainTitle"),
        description: t("workspace.demo3d.lod2TerrainDescription"),
        tilesetUrl: "https://sgx.geodatenzentrum.de/gdz_basemapde_3d_gebaeude/lod2_4326_dgm5.json",
        attribution: BASEMAP_DE_ATTRIBUTION,
        // Germany-wide tileset: only load it at street level.
        minZoom: 14,
    },
])
</script>
