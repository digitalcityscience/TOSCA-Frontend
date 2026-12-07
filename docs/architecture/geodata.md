# Geodata

The web app reads the TOSCA backend catalog, lets users add layers from it to the map, styles, filters and queries them, and loads data from external OGC API Features and SensorThings services listed by the external catalog.

## Building blocks

The code and the catalog URLs call an engine a provider; this page uses "provider" where it names code. Paths are relative to `src/`.

| Module | Responsibility |
| --- | --- |
| `store/backend.ts` | Backend root URL, `fetchBackendJson`, `BackendRequestError`. Catalog calls go through it. |
| `store/geoserver.ts` | Pinia store `useGeoserverStore`: providers, workspaces, layers, groups, layer detail, style list, WMS capabilities, URL builders, legend URL helpers, raster feature info, style reference helpers. |
| `store/map.ts` | Pinia store `useMapStore`: the MapLibre map, `layersOnMap`, sources, layers, groups, sprites, ordering, removal, the deck.gl overlay, 3D tilesets and deck.gl picking. |
| `store/filter.ts` | Attribute and geometry filters per layer, converted to MapLibre filter expressions. |
| `store/externalDataSources.ts` | External catalog requests, OGC API and SensorThings requests, paging, caches. |
| `store/ogcLayers.ts` | Load modes, queries and full loads of OGC API layers. |
| `store/sensorThingsLayers.ts` | Adds SensorThings layers to the map. |
| `store/sensorThingsLive.ts` | MQTT subscriptions for SensorThings layers on the map. |
| `config/externalDataSources.ts` | Types of an external service and its capabilities. |
| `core/helpers/catalogLayerLoader.ts` | Loads the styles of a catalog layer and adds vector and raster layers to the map. |
| `core/helpers/mapStyleLegend.ts` | Turns style layers into legend entries. |
| `core/helpers/mapStyleEditing.ts` | Decides which colors of a style the user may edit. |
| `core/helpers/maplibreExpressions.ts` | Combines a style filter with the user's filter. |
| `core/helpers/popupAttributes.ts`, `groupPopupAttributes.ts` | Which attributes the popup shows, and their labels. |
| `core/helpers/externalLayers.ts` | Layer ids and GeoJSON layer helpers for external data. |
| `core/helpers/ogcCql2.ts`, `ogcPaging.ts`, `ogcFeatureLoader.ts` | CQL2 text filters, paging links, and the main thread side of the worker. |
| `core/workers/ogcFeatureLoader.worker.ts` | Fetches OGC API pages and converts them to binary chunks. |
| `core/helpers/deckGeoJsonChunk.ts`, `deckChunkedGeoJsonLayer.ts` | Binary chunk format and the deck.gl layer that draws chunks. |
| `auth/privateContent.ts` | Removes layers an anonymous visitor may not read after sign-out. |
| `components/Data/Workspace`, `components/Data/Layer` | Datastores sidebar: workspaces, layers, groups, 3D tilesets. |
| `components/Data/External` | Datastores sidebar: external categories and service browsers. |
| `components/Map/Layer` | Layer list: opacity, style, legend, filters, result table, OGC query controls. |
| `components/Map/MapContainer.vue` | Creates the map and builds the click popup. |

`core/helpers/mapStyleBundle.ts` compiles full style documents for basemaps. The catalog flow uses only `validateSpriteUrl` from it.

## How it works

The [catalog to layer diagram](../visuals/catalog-to-layer.html) shows the main flows step by step.

### From catalog request to drawn layer

1. `src/views/MapView.vue` calls `useGeoserverStore().getWorkspaceList` on mount. The Datastores sidebar (`WorkspaceListing.vue`) renders only when the `datastores` feature is on.
2. `getWorkspaceList` calls `getProviderList` (`GET /api/v1/catalog/providers`) and then requests the workspaces of every provider in parallel (`buildCatalogWorkspacesUrl`). The result is one flat list in which each workspace keeps its provider. Every provider `base_url` is registered as a token origin, so requests to it carry the access token.
3. `WorkspaceListing.vue` shows one accordion entry per workspace. `WorkspaceListingItem.vue` calls `getLayerList`, which reads the layers and groups of that workspace.
4. `WorkspaceLayerGroupListingItem.vue` shows a group. `WorkspaceLayerListingItem.vue` calls `getLayerInformation` for a layer and `loadCatalogLayerStyling` for its styles. It renders the vector or raster card by the layer type.
5. The card calls `getLayerDetail` with the resource link of the layer. The detail is stored with the provider and workspace of the layer.
6. The user selects **Add to map**.
   - Vector layers call `catalogLayerLoader.ts:addCatalogVectorLayer`. It calls `mapStore.addMapDataSource` with the `wmts` protocol, which adds a MapLibre vector tile source with a GeoServer WMTS `GetTile` template for `application/vnd.mapbox-vector-tile`. It then calls `addMapLayer`.
   - Raster layers call `addCatalogRasterLayer`. It adds a MapLibre raster source with a WMS `GetMap` tile template (`wms` protocol). A time dimension adds a `TIME` parameter, changed later by `setRasterLayerTime`.
   - Groups call `getLayerGroup` and `addMapGroup`. The manifest from the backend supplies the sources, style layers and sprites. They are added as one list entry with companion layers.
   - `addMapDataSource` throws for WMS with vector data. A `geojson` source type serves drawn layers and external layers.
7. The tile URLs use the `base_url` of the provider of the layer. `src/store/map.ts:providerBaseUrl` falls back to `VITE_GEOSERVER_BASE_URL` when a layer detail names no provider.
8. `addMapLayer` adds the layer to MapLibre. A raster layer goes below the first non-raster layer. `add2MapLayerList` records it in `layersOnMap`, below the 3D tilesets, and shows a toast. The sidebar opens through `requestLayerPanelExpansion`.

Other code that reads geodata outside the sidebar uses the same functions. `getGeoJSONLayerSource` builds a WMS `GetMap` request with `format=geojson` for the result table. `queryRasterFeatureInfo` builds `GetFeatureInfo` requests for raster popups. `VITE_GEOSERVER_BASE_URL` is also a default token origin in `src/auth/authFetch.ts` and the default base of `buildWmsLegendUrl`.

#### Ordering and removal

- `layersOnMap` holds layers bottom to top. The sidebar shows them top to bottom.
- `reorderVisibleMapLayer` moves a layer with `map.moveLayer` and then mirrors the move in `layersOnMap`. Companion layers move with their parent.
- 3D tilesets are pinned above all 2D layers. Drops across that boundary are clamped.
- deck.gl layers cannot anchor a MapLibre `beforeId`. `syncDeckLayerAnchors` pins each 2D deck.gl layer below the nearest MapLibre layer above it in the list.
- `deleteMapLayer` removes companion layers, then the layer, the sources of a group and the sprites it holds, then the list entry. deck.gl layers go through `removeDeckLayer`.
- `removeLayers` removes several layers and then every source that no remaining layer uses.

### Styles and sprites

1. `loadCatalogLayerStyling` reads the provider style list (`getStyleList`, cached per provider) and builds style references with `catalogLayerStyleReferences`: the default style first, then the alternates that match the style list.
2. `getLayerStyling` fetches each style. Only JSON (MapLibre style) documents are used. An SLD answer, a 400 or 406 status, or a non-JSON content type gives no style.
3. `selectCatalogStyleLayers` picks the style layers that belong to the layer by `styleLayerIds`, or by `source` or `source-layer`. The result is a list of `MapLayerStyleOption` with an optional sprite URL and popup attributes.
4. `addCatalogVectorLayer` uses the first style layer for the main MapLibre layer (`mbStyleLayerOptions`: paint, layout, filter, zoom range). Further style layers become companion layers (`addCompanionLayer`). The layer record keeps `mbStyleLayers`, `availableStyles` and `activeStyleId`.
5. A sprite is acquired with `acquireMapSprite`. It validates the sprite manifest, registers the sprite with MapLibre once per URL, and counts references. `rewriteSpritePaint` and `rewriteSpriteLayout` prefix image names with the sprite runtime id. `releaseMapSprite` drops the sprite with its last layer. Text layers without `text-font` get `Open Sans Regular`.
6. With no usable style, `generateStyling` gives the layer a random color and fixed defaults for its type (`circle`, `fill`, `line`). The type comes from the geometry attribute through `geometryConversion`.

In-app editing works on the layer record and the live map only. Nothing is saved to the backend, and an edit is lost when the layer is removed.

- `resolveMapStyleEditingCapabilities` allows editing for a single-pass style. Groups, multi-pass styles, unsupported layer types and styles without colors are fixed.
- `setStandaloneLayerPaintColor` sets one color with `setPaintProperty` and updates the record. Only hex colors are editable. Data-driven colors are shown but not editable.
- `setStandaloneLayerStyle` swaps all render passes for another style from `availableStyles`. It keeps a user-set opacity and the visibility, and reapplies the user's attribute filters through `reapplyUserFilters`.

### Legends

`MapLayerListingItem.vue` picks the legend of a layer in this order.

1. A group with a legend link in its manifest shows that image.
2. A layer with `mbStyleLayers` (and groups without a legend link) shows `MapStyleLegend.vue`. `createMapStyleLegendEntries` reads color literals, opacity, size and sprite icons from the style layers. The label comes from `src/core/helpers/styleProfile.ts:toscaLegendLabel`: the first non-empty of the `tosca:legend-label`, `legend-label` and `title` metadata of the style layer. Without one, the label is the layer id with `-` and `_` replaced by spaces.
3. Other layers show a GeoServer legend image. `resolveLegendUrl` prefers the `LegendURL` in the WMS capabilities and builds a `GetLegendGraphic` URL otherwise. The image is hidden for vector layers whose color the user can edit.

### Popups and attributes

`MapContainer.vue:showAttributePopup` runs on a map click, unless a draw or edit mode is active.

1. `queryRenderedFeatures` collects vector features from layers that `layersOnMap` owns.
2. `pickDeckObjects` collects deck.gl hits.
3. Visible raster layers get a WMS `GetFeatureInfo` request.
4. `withPopupAttributes` attaches the attribute definitions of the active style, or of the group member. `popupPropertyRows` picks the fields and the label in the current locale. Without a definition, all properties show. The definitions of a style document are its `tosca:attributes` metadata. `src/core/helpers/styleProfile.ts` is the only module that spells the `tosca:` keys: it holds the key constants, the types `ToscaStyleMetadata` and `ToscaLayerMetadata`, and the readers `toscaAttributes`, `toscaMemberId` and `toscaStyleId`. A reader returns nothing for a missing or malformed value.
5. `MapAttributeDialog.vue` renders the rows inside a MapLibre popup.

### Filtering

- `AttributeFiltering.vue` and `GeometryFiltering.vue` appear for vector layers from the catalog. They do not appear for groups, rasters, deck.gl layers and external layers.
- Filters run in the browser. `useFilterStore().populateLayerFilter` builds a MapLibre expression from the attribute filters (`all` or `any`) and the geometry filter, and the component applies it with `map.setFilter`.
- The geometry filter takes a user-drawn layer. `createGeometryFilter` collects the identifiers of rendered features that lie within it and filters on them. It works on vector tile layers.
- The filter store keeps `appliedFiltersList` per layer id.

### The external catalog

1. `WorkspaceListing.vue` calls `loadExternalServices` and `loadExternalCategories` on mount. They request `GET /api/v1/catalog/external-services` and `GET /api/v1/catalog/external-categories`. `getExternalCategory` requests one category when its accordion body mounts. Signing in or out clears the cached results and reloads them.
2. `mapExternalService` maps a service to `ExternalDataSourceConfig`. The service `slug` is the source id. The `capabilities` object gates the features below.
3. The accordion lists the workspaces, then the categories by `display_order`, then each service with `show_uncurated` (an all-datasets browser), then the fixed 3D entry.
4. `ExternalCategoryItem.vue` adds an item through `ogcLayers.addCategoryItemLayer` or `sensorThingsLayers.addCategoryItemLayer`. An item whose service is missing from the services answer is not rendered. An item in state `MISSING` or `ERROR` cannot be added.
5. Calls to the remote services use a plain `fetch` (`fetchExternalJson`) without the access token. Paging links must keep the origin of the service.

OGC API Features:

- `addLayer` in `ogcLayers.ts` reads the queryables (when `server_filters` is on) and counts the matches. It picks a mode: `all` when the count is at most the limit, `viewport` otherwise. The limit is `max_features` or `OGC_API_MAX_FEATURES` (10,000).
- `all` and `viewport` layers are MapLibre GeoJSON sources, added by `addExternalGeoJSONLayer`. A `viewport` layer sends the map bounds as `bbox` and reloads 350 ms after the map stops moving. Hidden layers reload when shown. It stays empty below the item's `min_zoom`.
- Filters are CQL2 text (`buildCql2Filter`). Property names are checked against the queryables and values are quoted. `updateLayerQuery` recounts and can switch the mode.
- With `full_load` on, **Load all** calls `loadAll`. It swaps the layer for a deck.gl layer (`addDeckGeoJsonLayer`) and calls `runFullLoad`.
- `loadAllOgcFeatures` starts the worker. The worker reads the first page, derives the remaining page URLs when the server pages by `offset` and fetches them with 6 requests at a time. Otherwise it follows `next` links one by one. Each page becomes a binary chunk (`featuresToDeckChunk`) sent to the page without a copy. `appendDeckGeoJsonChunk` adds it, and `ChunkedGeoJsonLayer` draws one binary layer per chunk. The load can be cancelled and stops at `max_features`.

SensorThings:

- `getSensorThingsBaseUrl` finds the `v1.1` or `v1.0` endpoint.
- `addServiceLayer` loads all datastreams of a `serviceName` and `layerName` pair with their thing location and latest observation. It follows `@iot.nextLink` in pages of 1,000, up to 50 pages and `max_features`. The result is a MapLibre GeoJSON layer.
- The all-datasets browser pages `Datastreams?$select=properties` to list the distinct pairs and caches them per service.
- `sensorThingsLive.ts` watches `layersOnMap`. For a service with `mqttUrl` and `live_updates`, it opens one MQTT over WebSocket client (loaded on first use), subscribes to one `Datastreams(id)/Observations` topic per datastream on the map in batches of 500, and unsubscribes when the layer goes. Incoming observations update the layer features at most once per second.

### 3D tiles

- The Datastores sidebar lists three fixed tilesets in `Workspace3DDataListingItem.vue`. They are not in the backend catalog. `Workspace3DLayerListingItem.vue` calls `mapStore.addDeckTilesetLayer`.
- deck.gl `Tile3DLayer` with `Tiles3DLoader` from `@loaders.gl/3d-tiles` draws them in an interleaved `MapboxOverlay`. `PickableTile3DLayer` skips the distance check that deck.gl applies to tiles while picking.
- A tileset can set `minZoom`. Below it the layer leaves the overlay and loads nothing. A tileset can set an attribution, shown through an empty MapLibre source. Adding one tilts the map to 60 degrees pitch when it is flatter than 30.
- Picking runs on click through `pickDeckObjects` with depth picking. The pick supplies a 3D coordinate. `findNearestVertexBatchId` finds the nearest mesh vertex in the clicked tile and reads its `_BATCHID`, and `buildDeckPopupFeature` reads that building's row from the batch table. A batch table with a nested `ATTRIBUTES` object shows the nested fields. `.b3dm` content is the case that needs this.
- Filtering does not apply to 3D layers.

### Private layers and sign-out

`installPrivateLayerGuard` removes layers that were added while signed in and that an anonymous request cannot read, after sign-out or session expiry. The catalog and external catalog reload on every session change. See [overview.md](overview.md) for sign-in and the token origins.

## Configuration

Variables are listed in [the configuration reference](../guides/configuration-reference.md).

- `VITE_BACKEND_ROOT_URL`: root of the TOSCA backend for catalog requests.
- `VITE_GEONODE_REST_URL`: fallback for the backend root, without its `/api` suffix.
- `VITE_GEOSERVER_BASE_URL`: base URL for layers whose detail names no provider, and a default token origin.
- `VITE_ENABLED_FEATURES`: the `datastores` id turns on the Datastores sidebar, its button in the side frame and the **Open datastores** button of the layer list. Without `datastores`, the web app does not render those entries. The catalog request still runs on map view mount, and the sidebar is the only place that shows its result. Layers added by other features use the same catalog functions.

## Related

- [Overview](overview.md)
- [Content](content.md)
- [GeoSimulations](geosimulations.md)
- [Backend Catalog API](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/api/catalog.md)
- [Style profile 1](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/api/style-profile.md): the `tosca:` metadata keys read for legends and popups
- [Backend geodata architecture](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/architecture/geodata.md)
