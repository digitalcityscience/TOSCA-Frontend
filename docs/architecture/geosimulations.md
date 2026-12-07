# GeoSimulations

The GeoSimulations pages let visitors browse simulation models, start runs, follow them and view the results as map layers, a replay, tables, charts and images.

## Building blocks

| Module | Responsibility |
|---|---|
| `src/store/geosimulation.ts` | Pinia store `useGeosimulationStore`: types of the API payloads, URL builders, requests, `StartRunError`, label helpers. |
| `src/components/Geosimulations/GeoSimulationSidebar.vue` | Left sidebar shell with the back button. It hosts the child routes in a `RouterView`. |
| `src/components/Geosimulations/GeoSimulationList.vue` | Model list with a **Load more** button. |
| `src/components/Geosimulations/GeoSimulationModel.vue` | Model page: description, expected outputs, start button, own runs, runs, comparisons. |
| `src/components/Geosimulations/GeoSimulationRunForm.vue` | Run form, reference layers on the map, validation, start requests. |
| `src/components/Geosimulations/GeoSimulationRunDetail.vue` | Run page: polling, key figures, outputs, URL refresh. |
| `src/components/Geosimulations/GeoSimulationComparison.vue` | Comparison page: polling, key figure changes, difference layers, tables. |
| `src/components/Geosimulations/SimulationMapLayerList.vue` | On/off switches for the map layer outputs of a run or comparison. |
| `src/components/Geosimulations/SimulationReplayPanel.vue` | Replay loading, play controls, speed, coloring. |
| `src/components/Geosimulations/SimulationOutputView.vue` | Chooses `SimulationTable.vue`, `SimulationMetricGrid.vue` or `SimulationChart.vue` for one result view. |
| `src/components/Geosimulations/SimulationLegend.vue` | Legend of a map layer output, shown in the layer list. |
| `src/components/Base/SchemaFormFields.vue` | Renders form fields built from a JSON Schema. |
| `src/components/Map/Input/*` | Map inputs: `GeometryInput.vue`, `FeatureSelectInput.vue`, `FeatureEditsInput.vue`, and `useMapInputTool.ts` (one active draw or click tool). |
| `src/core/helpers/simulationParameters.ts` | Schema to form fields, start values, validation, backend error mapping. |
| `src/core/helpers/geosimulationLayers.ts` | PMTiles protocol, adding and removing output layers, URL refresh, fit to bounds. |
| `src/core/helpers/simulationReplay.ts` | Replay file format, flattening to typed arrays, trip coloring. |
| `src/core/helpers/simulationReplayLoader.ts` | Starts the worker and returns the flattened replay. |
| `src/core/workers/simulationReplay.worker.ts` | Downloads and parses the replay off the main thread. |
| `src/core/helpers/deckSimulationReplayLayer.ts` | deck.gl layer `SimulationReplayLayer`: trails and signal stops. |
| `src/core/helpers/simulationResults.ts` | Normalizes table datasets and picks result views. |
| `src/core/helpers/simulationFormat.ts` | Number, duration, clock and key figure formatting. |
| `src/core/helpers/simulationLegend.ts` | Flattens a legend into display rows. |
| `src/core/helpers/simulationMyRuns.ts` | Remembers anonymous runs in `localStorage`. |
| `src/core/helpers/simulationRunAccess.ts` | `runAccessDenial`: why a visitor cannot start runs. |

## How it works

All pages are children of the route `geosimulations` (`src/router/index.ts`). Requests go through `fetchBackendJson` or `authFetch` (`src/store/backend.ts`, `src/auth/authFetch.ts`), so a signed-in visitor sends a bearer token. The store reloads the model list when the sign-in state changes.

| Route name | Path | Component |
|---|---|---|
| `geosimulation-list` | `/geosimulations` | `GeoSimulationList.vue` |
| `geosimulation-run` | `/geosimulations/runs/:runId` | `GeoSimulationRunDetail.vue` |
| `geosimulation-comparison` | `/geosimulations/comparisons/:comparisonId` | `GeoSimulationComparison.vue` |
| `geosimulation-new-run` | `/geosimulations/:modelId/new` | `GeoSimulationRunForm.vue` |
| `geosimulation-model` | `/geosimulations/:modelId` | `GeoSimulationModel.vue` |

The [run and polling diagram](../visuals/simulation-run-and-polling.html) shows starting a run, polling and the outputs step by step.

### Model list and model page

1. `GeoSimulationList.vue` calls `loadModels` on mount. It requests `GET /api/v1/geosimulations/` and keeps the `next` link in `nextModelsUrl`. `loadMoreModels` appends the next page.
2. A model card links to `geosimulation-model`. `GeoSimulationModel.vue` calls `loadModel`, which requests the model detail.
3. The page shows the Editor.js description, `expected_outputs`, the list of runs (`runs`) and the list of comparisons (`comparisons`). Reference layers (`reference_layers`) are not shown here. The run form draws them.
4. The page reloads quietly when the sign-in state changes, because the visible runs and the `can_run` flag depend on the visitor.
5. The section "start a run" shows only when the feature `geosimulation-runs` is on and the model is `runnable`. The button is replaced by the reason from `runAccessDenial` (`signIn`, `members`, `editors`, `notAllowed`) when `can_run` is `false`. For `signIn` a login button appears.
6. "My runs" is read by `myRuns(modelId)` from `localStorage` under the key `tosca.geosimulations.myRuns.v1`. It holds at most 50 entries (`MAX_RUNS`) of runs and comparisons that this browser started while signed out. `rememberRun` does nothing for a signed-in visitor, because the backend lists those runs. `forgetRun` removes an entry when its page answers 404.
7. `simulationRunAccess.ts` holds no token or link. Anonymous runs are readable by id only, so the id in the URL is the link.

### Starting a run

1. `GeoSimulationRunForm.vue` loads the model and calls `parameterFields(model.parameter_schema)`. `initialParameterValues` fills the start values from `default_parameters`.
2. The widget of a property comes from `kindOf`: `x-ui.widget`, then `format`, then `enum`, then `type`. A property with no matching widget is not shown, and the backend uses its default.
3. Supported `x-ui` keys: `widget`, `group`, `unit`, `geometryTypes`, `layer`, `maxItems`, `maxEdits`, `maxAreaKm2`, `minZoom`, `role`. The schema key `x-order` sets the field order. Supported JSON Schema keywords: `type`, `enum`, `title`, `description`, `minimum`, `maximum`, `format`, `items`, and the root keys `properties` and `required`.
4. `SchemaFormFields.vue` renders one input per kind and groups fields by `x-ui.group`.

| Kind | Chosen by | Input |
|---|---|---|
| `integer`, `number` | `widget` `integer` or `number`, or `type` | number input |
| `enum` | `widget` `select`, or `enum` | select |
| `boolean` | `widget` `switch`, or `type` | switch |
| `text`, `date`, `date-time` | `widget` or `format` | text or date inputs |
| `list` | `widget` `list`, or `type` array of scalars or enum | tags input, or multi select for an enum |
| `geometry`, `feature-collection`, `bbox` | `widget` or `format` (`geojson-geometry`, `geojson-feature-collection`, `ogc-bbox`) | `GeometryInput.vue` |
| `feature-select` | `widget` | `FeatureSelectInput.vue` |
| `feature-edits` | `widget` | `FeatureEditsInput.vue` |

5. A `bbox` or polygon `geometry` input with `x-ui.role` `study-area` is the study area. It is listed first and limited by `maxAreaKm2`. `studyAreaOf` returns it as a polygon, and edit areas and selected features must lie inside it.
6. `GeometryInput.vue` draws with terra-draw through `useMapInputTool` and emits GeoJSON in CRS84 or `{bbox}`. `FeatureSelectInput.vue` picks features of a reference layer by click. `FeatureEditsInput.vue` emits a change set (`deleted`, `updated`, `created`, `area`).
7. `showReferenceLayers` adds the PMTiles reference layers that the form uses (`addReferenceLayer`), and schedules a model reload before their URLs expire. `hideReferenceLayers` removes them when the form closes.
8. `submit` runs `validateParameterValues`. It stops on any problem and shows the translated message under the field. `submittedParameters` drops empty optional values.
9. `startRun` sends `POST /api/v1/geosimulations/{model_id}/runs/` with `parameters`, `seed` and an optional `title`. A model with a boolean `construction` parameter also shows a button that calls `startComparison` with `construction` false for the baseline and true for the candidate.
10. On success the form calls `rememberRun` and routes to `geosimulation-run` or `geosimulation-comparison`. A reused run or comparison adds the query `reused=1`, which shows a notice.
11. `postStart` turns a failed response into `StartRunError` with the status, `parameters` errors and the `Retry-After` value. A network failure gives status 0. The form maps each `parameters` message to its field by the `path: message` prefix (`serverParameterErrors`). Status 429 shows the quota message with the wait in minutes (at least one). Status 400 shows the generic invalid message. Other statuses show the detail text.
12. Starting a run does not require sign-in in the web app. The form shows a denial alert when `can_run` is `false`, and a note that anonymous runs are kept in this browser.

### Polling

`GeoSimulationRunDetail.vue` and `GeoSimulationComparison.vue` use the same pattern. Each defines `POLL_MS = 5000`.

1. `openRun` (`openComparison`) loads the detail with `loadRun` (`loadComparison`).
2. If `isRunInProgress` is true (`queued` or `running`), `follow` starts. Any other state calls `showOnMap`, so `imported`, `succeeded` and `failed` do not poll.
3. `follow` schedules `poll` after `POLL_MS`. `poll` reloads the detail and replaces the shown data.
4. While the state is still in progress, `poll` schedules itself again after `POLL_MS`. A request error does not stop it: the next try comes after `POLL_MS * 2`.
5. When the state is no longer in progress, `stopFollowing` clears the timers. On `succeeded`, `showOnMap` runs.
6. The page shows the state label, `execution.message` and the elapsed time (a one second clock timer, in the run page only). It shows `execution.error` on `failed`. It shows no queue position or percentage. The comparison page shows whether it waits for its runs or computes.
7. On leaving the page (`onBeforeUnmount`) the timers stop, the map layers of the run are removed and the store entry is cleared. The web app sends no request to cancel the run.

### Outputs

`showOnMap` waits for the map style (`waitForMapStyle`), fits the map to `bounds` (`fitToSimulationBounds`) and adds the first vector output by `display_order`. Outputs are classified by `kind` with `isVectorLayerOutput`, `isTripsOutput`, `isTableOutput` and `isImageOutput`.

Asset URLs are presigned URLs in the run detail (`url`, `url_expires_at`). They are not fetched with `authFetch`. `scheduleUrlRefresh` reloads the run one minute before the first file's expiry (`msUntilRefresh`) and `refreshSimulationSourceUrls` calls `setUrl` on the PMTiles sources, so the layers stay in place.

Map layers:

1. `ensurePmtilesProtocol` registers the `pmtiles` protocol with MapLibre once. It is called by `addSimulationOutputLayer`.
2. `addSimulationOutputLayer` adds a vector source `pmtiles://<url>` with the id `geosim:<run id>:<output id>`. `buildSimulationStyleLayers` adds the output's `style` layers with the output's `source_layer`.
3. The first style layer becomes the listed layer, with `simulationOutput` (legend, labels, bounds). The others are companion layers (`addCompanionLayer`) that follow it.
4. `SimulationMapLayerList.vue` toggles each output with `addSimulationOutputLayer` or `removeSimulationOutputLayer`.
5. The layer list shows `SimulationLegend.vue` for a layer with a legend. `simulationLegendRows` turns the legend into rows (a gradient for `heatmap`, one row per item otherwise).

Replay:

1. The run page shows `SimulationReplayPanel.vue` when the run has a `trips` output. **Load** calls `loadSimulationReplay`.
2. The loader starts `simulationReplay.worker.ts`. The worker fetches the URL, reports progress every 512 KB, parses the JSON and calls `flattenTripsBundle`. The bundle needs `encoding` `tosca-trips` and `encoding_version` 1, otherwise `ReplayFormatError`.
3. A trip has `id`, `a` (one value per name in `attributes`), `p` (lon and lat) and `t` (seconds since the run start). A stop has `kind` (`red_wait`, `queued` or `discharging`), `p`, `t0`, `t1` and the trip `id`. Other kinds are dropped. The worker transfers the typed arrays to the main thread.
4. On HTTP 403 the panel reloads the run once and retries with the fresh URL.
5. `mapStore.addDeckReplayLayer` adds `SimulationReplayLayer`. It draws a `TripsLayer` with a 120 second trail (`TRAIL_SECONDS`) and, optionally, a `ScatterplotLayer` of the stops that are active at the current time.
6. The panel drives time with `requestAnimationFrame` and `setDeckLayerProps`. Speeds are 1, 10, 60 and 300 (`SPEEDS`). A frame advances at most 0.25 seconds of real time. The position and speed are kept in the query `t` and `speed`. The clock uses `formatReplayClock` with the run's `time.timezone`.

Other outputs:

- Tables with the role `kpis` give the units of the key figures (`simulationKpiRows`). Every other table output becomes one or more views from `resultViews` (default: a table). `SimulationOutputView.vue` renders `table`, `metric_grid`, `bar_chart` or `line_chart`. Charts use Chart.js.
- `normalizeSimulationDataset` accepts `fields` and `columns`, and infers fields when `fields` is missing.
- Images render as `<img src>` with the presigned URL and a link to the full image.

### Comparisons

1. The model page links comparisons (`comparisons`). The run page lists the comparisons that contain the run (`loadRunComparisons`: `GET /api/v1/geosimulations/comparisons/?run=<id>`).
2. A new comparison starts from the run form (`startComparison`, `POST /api/v1/geosimulations/{model_id}/comparisons/`).
3. `GeoSimulationComparison.vue` polls like a run page. It shows both runs, `kpi_changes` as a table (`simulationKpiChangeRows`), the difference layers through `SimulationMapLayerList.vue`, and the table outputs.

### Simulation results inside GeoStories

GeoStory scenes reuse `addSimulationOutputLayer`, `loadSimulationReplay` and `SimulationReplayLayer` through `src/store/geostorySceneSimulation.ts`.
The Editor.js block `simulationResult` renders `SimulationOutputView.vue`. See [Content](content.md).

## Configuration

| Feature | Gates |
|---|---|
| `geosimulations` | The route `geosimulations` and all its children (an unknown or disabled feature redirects to `/`), and the **GeoSimulations** button in `src/components/Map/MapSideFrame.vue`. On by default. |
| `geosimulation-runs` | The route `geosimulation-new-run` and the start section of the model page. Off unless `VITE_ENABLED_FEATURES` lists it. |

Variables read: `VITE_ENABLED_FEATURES`, and the backend address variables used by `src/store/backend.ts`. See [Configuration reference](../guides/configuration-reference.md).

## Related

- [Overview](overview.md)
- [Geodata](geodata.md)
- [Content](content.md)
- [GeoSimulations API](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/api/geosimulations.md)
- [Simulation profile](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/api/geosimulations-profile.md)
- [GeoSimulations architecture (backend)](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/architecture/geosimulations.md)
