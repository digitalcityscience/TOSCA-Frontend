# Code conventions

The rules and habits every change to the web app follows, whether a person or an AI agent makes it. Each one is taken from existing code; the examples name where to look. ESLint enforces style (see `eslint.config.js`), and `tsconfig.json` sets the compiler options.

## Rules

Break a rule and the build, the data, security or another component breaks.

1. **Read `VITE_*` values only through `getConfig` or `pickConfig`.** The container writes them to `/config.js` at start, so a value read from `import.meta.env` stays frozen at build time. Examples: `src/core/config.ts:getConfig`, `src/config/features.ts:enabledFeatures`, `src/auth/config.ts`, `src/store/backend.ts:getBackendRootUrl`. Enforced by the `no-restricted-syntax` rule in `eslint.config.js`. Only the Vite built-ins `BASE_URL`, `DEV` and `MODE` are read directly (`src/App.vue`, `src/store/backend.ts`, `src/config/mapConfig.ts`).
2. **Add a new variable to `.env.development.example`, to [the configuration reference](../guides/configuration-reference.md), and to `docker/40-write-config.sh` when it is required or must be validated.** Enforced for the reference by `src/test/docs.test.ts`. Only `.env.development` and its example exist; `.gitignore` and `.dockerignore` exclude every other `.env.*` except `*.example`.
3. **Never put a secret in a `VITE_*` variable.** Every value is public in `/config.js`. The comment in `.env.development.example` says so; nothing checks it.
4. **Call the TOSCA backend, GeoServer and the style and tile URLs of the backend through `authFetch`.** It adds the bearer token only for origins registered with `registerTokenOrigin`, so a new backend origin must be registered. Most stores go through `src/store/backend.ts:fetchBackendJson`, which wraps it. Examples: `src/store/footer.ts:useFooterStore`, `src/store/participation.ts:useParticipationStore`, `src/core/helpers/mapStyleBundle.ts`. Nothing enforces it. Raw `fetch(` appears in 6 places outside tests: the default of `src/auth/authFetch.ts:createAuthFetch`, the Keycloak end-session call in `src/auth/session.ts`, the third-party sources in `src/store/externalDataSources.ts`, the two workers in `src/core/workers/`, and the sprite index in `src/components/Map/Layer/MapStyleLegend.vue`.
5. **Add a new feature id to `FEATURE_IDS`, and gate its route with `meta.feature`.** An unknown id in `VITE_ENABLED_FEATURES` throws at start (`src/config/features.ts:resolveEnabledFeatures`, tested in `src/config/features.test.ts`). Routes: `src/router/index.ts` (`events`, `geostories`, `geosimulations`, `geosimulation-runs`); the guard in the same file calls `isFeatureEnabled`.
6. **Give every translation key to all three locale files.** `src/test/locales.test.ts` fails when `de.json` or `tr.json` lacks a key of `en.json` or has one more. It checks keys only, not that the text is translated.
7. **Decide in `layerAccessChecks` what happens to a new kind of map layer at sign-out.** The guard `src/auth/privateContent.ts:installPrivateLayerGuard` removes layers flagged `addedWhileSignedIn` (set in `src/store/map.ts:add2MapLayerList`) that an anonymous request cannot read. `layerAccessChecks` reads the layer's fields; a layer that matches none of them falls through to `"keep"`. Detail views that private content can open call `useCloseWhenPrivateAfterLogout`: `src/components/Events/EventDetail.vue`, `src/components/Geostories/GeoStoryDetail.vue`, `src/components/Geosimulations/GeoSimulationRunDetail.vue` (also the model and comparison views). Tested in `src/auth/privateContent.test.ts`.
8. **Render rich backend content only through `EditorJsReadonly.vue` or `RichDescription.vue`.** The only `v-html` in `src/` is in `src/components/Base/RichDescription.vue`, and its input comes from `descriptionDocumentToHtml`, which sanitizes (`src/core/helpers/editorJsDescription.ts:sanitizeDescriptionInlineHtml`). `src/core/helpers/editorJsReadonlyList.ts` sets `innerHTML` only after the same sanitizer. Users: `src/components/Events/EventCoreView.vue`, `src/components/Geostories/GeoStoryDetail.vue`, the three `Workspace*LayerListingItem.vue` files.

## Patterns

Deviate with a reason.

### Components

- Folder per feature under `src/components/` (`Events`, `Geostories`, `Geosimulations`, `Participation`, `Data`, `Footer`, `Map`, `Base` for shared parts). All 86 file names are PascalCase.
- Feature screens are named `<Feature>Sidebar`, `<Feature>List`, `<Feature>ListItem`, `<Feature>Detail`: `EventsSidebar.vue`, `EventList.vue`, `EventListItem.vue`, `EventDetail.vue`; `GeoStorySidebar.vue`, `GeoStoryList.vue`, `GeoStoryListItem.vue`, `GeoStoryDetail.vue`. The `Data` folder says `Listing` and `ListingItem` instead: `WorkspaceListing.vue`, `OgcApiCollectionListingItem.vue`.
- All 89 `.vue` files use `<script setup lang="ts">`; none uses the Options API. The template comes first in 84, the script first in 5 (`src/App.vue`, `src/components/Footer/AppFooter.vue`).
- Props are type-based `defineProps<{...}>()` in 59 files (`src/components/Base/RichDescription.vue`; `withDefaults` in 9). Emits are `defineEmits<...>()` in 12 files; `src/components/Participation/ParticipationForm.vue` uses the runtime form.
- Logic that a component needs but that does not touch Vue sits in a `.ts` file in the same folder: `src/components/Events/eventLocation.ts`, `src/components/Events/taxonomyChips.ts`, `src/components/Footer/footerOverflow.ts`.
- Composables are rare: `useLogin` and `useCloseWhenPrivateAfterLogout` in `src/auth/`, `useToast` in `src/core/helpers/toast.ts`, `useMapInputTool` in `src/components/Map/Input/`. There is no `src/composables/`.

### Stores

- All 16 stores are Pinia setup stores, `defineStore("<name>", () => {...})`, each ending in `acceptHMRUpdate`. The id equals the file name and the exported function is `use<Name>Store`: `src/store/events.ts:useEventsStore`, `src/store/geostory.ts:useGeostoryStore`. There are no option stores. `src/store/backend.ts` is not a store; it holds the shared request helpers.
- A store owns the calls for its resource and the hand-written interfaces of the payloads it fetches (`src/store/events.ts`, `src/store/geostory.ts`, `src/store/geosimulation.ts`). Pure URL building and mapping goes to `src/core/helpers/`.
- State is separate `ref`s: `loading*` flags (`loadingList` and `loadingDetail` in `src/store/events.ts` and `src/store/geostory.ts`) and an `error` string (`src/store/footer.ts`, `src/store/geosimulation.ts`).
- A store sets `error.value = serviceUnavailableMessage("<service>")` for the user and logs the cause with `reportDeveloperError` (`src/core/helpers/userFacingError.ts`). Stores that act on the map show a toast with `useToast` (`src/store/map.ts`, `src/store/draw.ts`). A missing item is a `BackendRequestError`, tested with `isNotFoundError` (`src/components/Events/EventDetail.vue`).
- Stores call other stores inside their functions: 9 of 16 use `useMapStore` (`src/store/draw.ts`, `src/store/ogcLayers.ts`); `src/store/map.ts` itself uses only `useFilterStore`.
- JSON fixtures of backend payloads live in `src/store/__fixtures__/` and are imported by tests of stores, helpers and components: `src/store/geosimulation.test.ts`, `src/core/helpers/simulationParameters.test.ts`, `src/components/Base/SchemaFormFields.test.ts`.

### Helpers and imports

- Pure helpers sit in `src/core/helpers/` with a `<name>.test.ts` beside them: `src/core/helpers/ogcCql2.ts`, `src/core/helpers/mapStyleBundle.ts`.
- Aliases in use: `@store` (74 `.vue` and 16 `.ts` files), `@helpers` (53 and 19), `@components` (27 and 1), `@locales` (2 `.ts` files: `src/test/setup.ts`, `src/test/locales.test.ts`). `@presets` is defined in `tsconfig.json` and `vite.config.ts`, but `src/presets/` does not exist and nothing imports it. Files under `src/auth/`, `src/config/` and `src/router/` import by relative path, and 27 components still use `../` for stores and helpers.

### Map layers

- Read `tosca:` style metadata through the constants and readers of `src/core/helpers/styleProfile.ts`, never with a string key: `src/core/helpers/mapStyleLegend.ts:createMapStyleLegendEntries` (`toscaLegendLabel`, `toscaMemberId`), `src/core/helpers/groupPopupAttributes.ts:resolveGroupPopupAttributes` (`toscaAttributes`).
- Components do not own the map instance. `src/store/map.ts:useMapStore` holds it and exposes `addMapLayer`, `addMapDataSource`, `deleteMapLayer`, `resetMapData`. Feature helpers call the store through a narrow interface: `src/core/helpers/eventLayers.ts`, `src/core/helpers/geostoryLayers.ts`, `src/core/helpers/geosimulationLayers.ts:addSimulationOutputLayer`, `src/core/helpers/catalogLayerLoader.ts:addCatalogVectorLayer`.
- Direct access exists, so this is a pattern, not a rule: 17 `.vue` files read `mapStore.map`. `src/components/Events/EventMapOverlay.vue` adds its own GeoJSON source and pin layers (`EVENT_SOURCE_ID`, `EVENT_LAYER_ID`), `src/components/Map/Layer/Filter/AttributeFiltering.vue` and `src/components/Map/Layer/MapLayerListingItem.vue` call MapLibre methods. Keep user-visible layers (the layer list, opacity, order, removal) in the store.
- Ids have no global prefix. Feature-owned sources and layers are constants prefixed with the feature (`events-route-source` in `src/components/Events/EventMapOverlay.vue`, `GEOSTORY_REPLAY_LAYER_ID` in `src/store/geostorySceneSimulation.ts`); catalog and simulation layers get runtime ids (`src/core/helpers/catalogLayerLoader.ts`, `src/core/helpers/geosimulationLayers.ts`).
- A screen that leaves for another one clears the map with `await mapStore.resetMapData(false)` before it navigates: `src/components/Events/EventsSidebar.vue`, `src/components/Geostories/GeoStorySidebar.vue`, `src/components/Geostories/GeoStoryDetail.vue`.
- MapLibre draws tiles, styles and typical GeoJSON. deck.gl draws large GeoJSON, 3D Tiles and the simulation replay through `useMapStore:addDeckGeoJsonLayer`, `addDeckTilesetLayer` and `addDeckReplayLayer`; the deck layers are tracked with `renderer: "deckgl"` and have no MapLibre source. Call `ensurePmtilesProtocol` (`src/core/helpers/geosimulationLayers.ts`) before a `pmtiles://` source.

### Translations

- `src/locales/en.json` has 800 keys under the namespaces `common`, `theme`, `auth`, `locale`, `filter`, `map`, `buffer`, `draw`, `toast`, `workspace`, `participation`, `events`, `footer`, `geostories`, `geosimulations`, `mapInput`. Keys are camelCase dot paths, `common.closeSidebar` style; 18 keys keep a hyphen or underscore because they mirror a backend value (`events.location.by_arrangement`, `map.layerItem.styleColor.text-halo`).
- 81 of 89 components call `useI18n` (none uses `$t` in a template). Hard-coded English remains in `src/components/Geostories/GeoStoryList.vue`, `src/components/Geostories/GeoStoryDetail.vue`, `src/components/Base/EditorJsReadonly.vue` and the debug panel in `src/App.vue`, and in the messages of `src/core/helpers/userFacingError.ts` and of the `throw new Error` calls in `src/store/participation.ts`.

### Styling

- Tailwind 4 utility classes, imported in `src/style.css` (`@import "tailwindcss"` and `@import "@nuxt/ui"`). `tailwind.config.js` exists but nothing references it.
- Nuxt UI components (`UButton`, `UAccordion`) in 74 of 89 files; icons as `i-lucide-*` classes in 51 files; the Material icons font is imported once in `src/main.ts`.
- Theme colors are CSS variables on `:root` in `src/style.css` (`--primary-500`, `--surface-0`). Dark mode toggles the `dark` class on the root element (`src/App.vue`); 11 components use `dark:` utilities.
- 56 components have a `<style scoped>` block; none has an unscoped one. PrimeVue is not used.

### Typing

- Types live in the module that uses them: 303 `interface` and 104 `type` declarations, no `src/types/`. Component props use inline object types.
- Backend payloads are hand-written interfaces in the fetching store or helper (`src/store/events.ts`, `src/store/geostory.ts`). Type guards narrow unknown input: `src/config/features.ts:isFeatureId`, `src/auth/session.ts`. `any` appears 43 times in non-test code in 29 files and 3 times in tests; `@typescript-eslint/no-explicit-any` is off, so use it only at a MapLibre or JSON boundary.

### Tests

- Vitest with jsdom (`vite.config.ts`); `src/test/setup.ts` installs the English i18n plugin for `@vue/test-utils` and stubs the `VITE_*` values the helpers need. Tests sit beside the file as `<name>.test.ts`; a second file for one module adds a topic: `src/store/map.deckOrder.test.ts`, `src/store/ogcLayers.loadAll.test.ts`. 77 test files exist.
- Helpers: 33 of 44 have a test. The 11 without one drive MapLibre, deck.gl or a worker (`drawControl.ts`, `sidebarControl.ts`, `ogcFeatureLoader.ts`) or only re-export types (`geojson.ts`). Stores: 12 of 16; without: `draw.ts`, `filter.ts`, `buffer.ts`, `participation.ts`. Components: 13 of 86, and their plain `.ts` neighbors are tested instead (`src/components/Events/eventLocation.test.ts`). A new helper or store ships with a test; a new component only when it holds logic that no helper covers.
- Store tests call `setActivePinia(createPinia())` in `beforeEach` (17 files) and replace the network with `vi.stubGlobal("fetch", vi.fn())` (11 files): `src/store/footer.test.ts`, `src/store/events.test.ts`. `vi.stubEnv` sets `VITE_*` values in 13 files (`src/core/config.test.ts`). Component tests use `mount` with `stubs` for Nuxt UI components: `src/components/Map/MapSideFrame.test.ts`, `src/components/Data/External/ExternalCategoryItem.test.ts`.

### API standards

Use a standard the backend or the data source already speaks before designing a format.

| Need | Standard in use | Where |
|---|---|---|
| Know the backend HTTP API | OpenAPI 3, documented by the TOSCA backend; the web app links to it and writes its own interfaces | `src/store/backend.ts` |
| Features and drawn geometry | GeoJSON (`application/geo+json`) | `src/core/helpers/geojson.ts`, `src/core/workers/ogcFeatureLoader.worker.ts` |
| Style layers and filters | MapLibre style specification, expressions | `src/core/helpers/mapStyleBundle.ts`, `src/core/helpers/maplibreExpressions.ts` |
| Vector tiles and raster layers from GeoServer | Mapbox Vector Tiles through WMTS; WMS for standalone rasters | `src/core/helpers/catalogLayerLoader.ts` |
| Simulation outputs | PMTiles read with range requests | `src/core/helpers/geosimulationLayers.ts` |
| Read vector data of another server | OGC API Features, filters in CQL2, `next` links for paging | `src/core/helpers/ogcCql2.ts`, `src/core/helpers/ogcPaging.ts`, `src/store/ogcLayers.ts` |
| Live sensor data | OGC SensorThings API, MQTT over WebSocket | `src/store/sensorThingsLayers.ts`, `src/store/sensorThingsLive.ts` |
| 3D buildings | 3D Tiles, loaded with loaders.gl | `src/store/map.ts:addDeckTilesetLayer` |
| Sign in | OpenID Connect authorization code flow, bearer token | `src/auth/config.ts`, `src/auth/session.ts` |
| Simulation parameter forms | JSON Schema with the `x-ui` keys of the simulation profile | `src/core/helpers/simulationParameters.ts`, `src/components/Base/SchemaFormFields.vue` |
| Rich text | Editor.js document JSON | `src/components/Base/EditorJsReadonly.vue`, `src/core/helpers/editorJsDescription.ts` |
| Page through backend lists | The cursor links the backend returns (`next`) | `src/store/events.ts`, `src/store/geostory.ts` |

## Related

- [Architecture overview](../architecture/overview.md)
- [Configuration reference](../guides/configuration-reference.md)
- [Writing documentation](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/development/writing-docs.md)
- [Glossary](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/GLOSSARY.md)
