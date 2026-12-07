# Content

This page describes how the web app loads and shows GeoStories, events, the footer and Editor.js rich content from the TOSCA backend.

## Building blocks

| Module | Responsibility |
|---|---|
| `src/store/geostory.ts` | GeoStory types, list and detail requests, `getStoryAnchors`, `sortedScenes`. |
| `src/store/geostoryScenes.ts` | Open story, active scene, serialized scene switching, camera move, story close. |
| `src/store/geostorySceneSimulation.ts` | Simulation map outputs and the replay of the active scene. |
| `src/core/helpers/geostoryScenes.ts` | Turns a scene into a layer-group manifest; `sceneCameraMove`. |
| `src/core/helpers/sceneScrollSync.ts` | Scroll listener that picks the scene for the scroll position. |
| `src/core/helpers/editorJsMapSceneAnchor.ts` | Read-only Editor.js tool for `mapScene` blocks. |
| `src/core/helpers/editorJsSimulationResult.ts` | Read-only Editor.js tool for `simulationResult` blocks. |
| `src/core/helpers/geostorySceneSimulation.ts` | Replay window math and ordering of simulation map outputs. |
| `src/components/Geostories/*` | Sidebar, list, detail, scene progress, caption and replay control. |
| `src/store/events.ts` | Event list window, map data, detail, event types, taxonomy registries, filters. |
| `src/core/helpers/eventLayers.ts` | Loads the layers linked to one event onto the map. |
| `src/components/Events/*` | Sidebar, list, calendar, filters, detail, map overlay and popups. |
| `src/store/footer.ts` | Published footer and footer document requests. |
| `src/components/Footer/*` | Footer bar, document links with overflow, document modal. |
| `src/components/Base/EditorJsReadonly.vue` | Read-only Editor.js renderer. |
| `src/components/Base/RichDescription.vue` | Sanitized HTML renderer for layer descriptions. |
| `src/components/Base/NotFoundOrPrivate.vue` | Alert for a 404 on a story, event or simulation, with a sign-in button. |
| `src/core/helpers/userFacingError.ts` | `serviceUnavailableMessage` for the UI, `reportDeveloperError` for the console. |

## How it works

### GeoStories

`src/router/index.ts` mounts `GeoStorySidebar.vue` on `/geostories` with two child routes: `geostory-list` and `geostory-detail` (`/geostories/:storyId`).

- `src/store/geostory.ts:loadStories` requests `GET /api/v1/stories/` without parameters and stores `results`, `next` and `previous`.
- `loadMoreStories` requests the stored `next` URL and appends the results. The web app never builds a cursor itself. `GeoStoryList.vue` shows a **Load more** button while `next` is not null.
- `getStoryDetail` requests `GET /api/v1/stories/{id}/` and stores the result in `selectedStory`.
- A login or logout reloads a list that was shown. On logout the list is dropped first, so private stories disappear at once.
- A 404 on the detail request shows `NotFoundOrPrivate.vue`. Other errors show an alert with a retry button.
- `GeoStoryDetail.vue` renders the hero image (`resolveBackendMediaUrl`), title, summary, `content` through `EditorJsReadonly.vue` with `map-scene-anchors`, the author text and the `feature_links` as badges.

Story layers come from scenes. `GeoStoryDetail.vue:loadStory` calls `useMapStore().resetMapData(false)` and then `useGeostorySceneStore().openStory`. Each scene is drawn as one layer group, as described under scenes below. `src/core/helpers/geostoryLayers.ts:loadGeostoryLayersOnMap` loads the deprecated story-level `layers` list. Only tests import it.

Leaving a story has two paths:

1. The back button in `GeoStorySidebar.vue:goBackToStories` calls `closeStory()`, `resetMapData(false)` and then goes to `geostory-list`.
2. Any other exit unmounts `GeoStoryDetail.vue`, which stops scroll tracking and calls `closeStory()` without removing layers. The scene stays on the map until the next story replaces it or the router guard resets the map. The guard resets it when the route moves to another map feature area (`src/router/mapFeatureNavigation.ts:isMapFeatureSwitch`).

### Scenes and scroll behavior

The story `content` holds Editor.js blocks. A `mapScene` block carries `data.scene_id` and marks where the map switches to that scene.

- `EditorJsReadonly.vue` registers `EditorJsMapSceneAnchor` as the `mapScene` tool only when `mapSceneAnchors` is set. Without it the block is dropped.
- The tool renders an empty `div` with class `geostory-scene-anchor`, `data-scene-id` and `aria-hidden`. CSS gives it zero height.
- `src/store/geostory.ts:getStoryAnchors` lists the anchors in content order. It skips anchors for unknown scenes and repeat anchors for one scene.
- `sortedScenes` orders the scenes by `order`. The first scene is the one before any anchor.

Scene changes run through these steps, also shown in the [scene change diagram](../visuals/geostory-scene-change.html):

1. `GeoStoryDetail.vue:attachSceneScroll` runs when the content has rendered. It picks the scroll root from the injected `slideoverScrollContainerKey` or from `findScrollParent`, and calls `sceneScroll.attach`.
2. `src/core/helpers/sceneScrollSync.ts:createSceneScrollSync` listens to `scroll` on that root and to `resize` on the window. It does not use `IntersectionObserver`. It measures at most once per animation frame (`evaluate`).
3. `evaluate` reads each anchor's `getBoundingClientRect().top` and calls `activeAnchorSceneId`. The active scene belongs to the last anchor at or above the trigger line. Above the first anchor it is the first scene. A container with zero height is skipped.
4. `triggerLineOffset` returns the trigger line. It is the vertical middle of the root. In the first and last half screen of the content it slides toward the top and bottom edge, so every anchor can be reached. Content that does not scroll keeps the line at the top.
5. `schedule` waits `SCENE_SCROLL_DEBOUNCE_MS` (150 ms) and calls `onActivate` only if the scene differs from `getTargetSceneId()`.
6. `onActivate` calls `useGeostorySceneStore().showScene`. It stores the latest requested scene and starts `drain` if none is running. While one switch runs, only the newest request is kept.
7. `applyScene` builds the layer-group manifest with `createGeoStorySceneLoader(...).manifestFor`. The loader fetches catalog details and popup attributes once per layer and style for the story. A layer whose detail fails still draws, and `onLayerError` raises a warning toast.
8. `sceneToGroupManifest` maps the scene to one group member per drawn scene layer. A scene layer is drawn only when it has a style and a `source_key`. The manifest holds the sources, sprites and styles of that scene, and the backend `render_layers`. Opacity and feature selection are already part of `render_layers`.
9. `useMapStore().addMapGroup(manifest, { notify: false })` adds the new group. Then `removeGroup` removes the previous one. Adding first keeps the map from flashing empty.
10. `useGeostorySceneSimulation` `show` receives the scene's simulation (see below). `activeSceneId` is set.
11. `moveCamera` calls `sceneCameraMove`. A scene with `center` and `zoom` uses its transition: `flyTo`, `easeTo` or `jumpTo`. A scene without them calls `fitBounds` with the camera `bounds`, else the union of its layer extents, else the simulation extent, with padding `SCENE_FIT_PADDING`. A scene with nothing to fit keeps the view. With `prefers-reduced-motion: reduce` the move is a jump, or a `fitBounds` with duration 0.

A scene change does not change the basemap. Layer opacity is not changed by the store either.

Progress and caption components:

- `GeoStorySceneProgress.vue` lists the scenes as buttons when there is more than one. It follows `targetSceneId`, so it updates before the map finishes switching. A click emits `select`. `GeoStoryDetail.vue:selectScene` scrolls to `scrollTopForAnchor` (the first scene scrolls to the top) and calls `showScene`. A scene without an anchor only switches the map.
- `GeoStorySceneCaption.vue` and `GeoStorySceneReplayControl.vue` are mounted in `src/views/MapView.vue`. The caption shows the active scene's title and caption in an `aria-live` region. The reader can hide it for the current scene.
- The scene legends appear as member legends in the layer listing. `applyScene` calls `requestLayerPanelExpansion` for the group.

Simulation inside a story. See [GeoSimulations](geosimulations.md) for the outputs and the replay layer.

- A `simulationResult` block carries `data.presentation_id` and an expanded `data.presentation`. `EditorJsSimulationResult` renders a host `div`. `EditorJsReadonly.vue:refreshSimulationResultTargets` teleports a `SimulationOutputView` into each host. A `null` presentation shows a warning alert.
- A scene's `simulation` goes to `src/store/geostorySceneSimulation.ts:show`. Map outputs are added in `display_order` (`sceneSimulationMapOutputs`) once the map style has loaded. They sit below the first scene layer whose `display_order` is above the simulation's `display_order`.
- With a `replay`, the store loads the trips file (`loadSimulationReplay`) and adds a deck.gl layer with id `GEOSTORY_REPLAY_LAYER_ID`. `replayWindow` clamps the scene window, and `advanceReplayTime` advances the clock each animation frame, with `MAX_FRAME_SECONDS` as the longest step. Scenes on the same run keep the loaded data. `GeoStorySceneReplayControl.vue` offers play, pause, clock and rate.
- File URLs are presigned. `scheduleUrlRefresh` fetches the story again shortly before `url_expires_at` and updates the sources. A 403 on the replay file triggers one fresh story request.

### Events

`src/router/index.ts` mounts `EventsSidebar.vue` on `/events` with `event-list` and `event-detail` (`/events/:eventId`).

- List: `src/store/events.ts:loadEvents` loads a date window from `start_after` (default now) through the end of the month after next (`DEFAULT_WINDOW_MONTHS`), or through `start_before` when set. `fetchAllPages` follows `next` until it is null. `ensureEventsThrough` and `loadMoreEvents` fetch only the missing later slice.
- `EventList.vue` switches between a list and `EventCalendarView.vue`. The calendar shows a 42-day month grid. Going to the next month calls `ensureEventsThrough`. The previous month stops at the current month.
- Detail: `getEventDetail` requests `GET /api/v1/events/{id}/`. `EventDetail.vue:loadEvent` then calls `loadEventLayersOnMap`. It resets the map data, skips layers that are not public and published, adds vector layers (WMTS) and raster layers (WMS) from the catalog, and fits the map to them. `focusEventLocation` flies to the event point for `physical` and `hybrid` events.
- `EventCoreView.vue` shows the content (`EditorJsReadonly.vue`), location, provider contacts, taxonomy assignments and linked layers. A `public_health` event with a `profile` also shows `PublicHealthEventProfileView.vue`. An event with a `series` block shows `EventSeriesExtensionView.vue`: series name, position, a moved-date hint and links to the previous and next occurrence. `getSeriesDetail` exists in the store, but no component calls it.
- Location: `src/components/Events/eventLocation.ts:parseEventPointLocation` accepts a GeoJSON `Point` object or a `POINT(lng lat)` string and returns `[lng, lat]` or `undefined`.
- Map: `EventsSidebar.vue` calls `loadEventMap` on mount. The request is `GET /api/v1/events/map/` with the current filters, the loaded date window and the fixed `HAMBURG_EVENT_BBOX`. The result is cached by request URL. `spatialEvents` feeds the overlay. `onlineEvents` is stored, but no component shows it.
- `EventMapOverlay.vue` adds a clustered GeoJSON source (`clusterMaxZoom` 16, `clusterRadius` 100), a circle layer for pins and clusters, a count layer, and a separate source with a halo and a pin for the selected event. The selected event leaves the clustered source. A click on a pin opens `EventMapPopup.vue`. A click on a cluster reads its leaves with `getClusterLeaves` and opens `EventClusterPopup.vue`. Both popups link to `event-detail`. The overlay is installed again after a style change.
- `goBackToEvents` in `EventsSidebar.vue` resets the map data, returns to `event-list` and fits the map to the pins.
- A login or logout clears the registries and the map cache and reloads a list or map that was shown.

### Event filters

- Event types come from `GET /api/v1/event-types/` (`loadEventTypes`). `EventFilters.vue` loads them on mount.
- Taxonomy options come from `GET /api/v1/event-taxonomy/` with `profile_key` when set (`loadEventTaxonomy`). The store caches each registry by profile key until the session changes. The filter form starts with the `public_health` profile.
- Choosing an event type sets the profile key from the type. If the key changes, the category rows are cleared.
- The form holds one or more rows of dimension and term. Only complete rows count. **Apply** builds an `EventFilters` object and calls `setFilters` and `loadEvents`. Dates are converted to ISO strings.
- `appendEventFilters` turns the object into query parameters. Arrays become repeated parameters, so `dimension_code` and `term_code` repeat once per row. Empty values are dropped.
- The list and map requests share the filters. Only the map request adds `bbox`. The web app does not send `include_past`.
- Taxonomy chips: `taxonomyChips.ts:previewTaxonomyChips` flattens `taxonomy_assignments` to term labels and shows the first few. It accepts an array or a JSON string, because map feature properties arrive as strings. `EventListItem.vue` shows five chips, and `EventMapPopup.vue` uses the same helper.

### Footer

- `AppFooter.vue` is mounted once in `src/App.vue`. On mount it calls `src/store/footer.ts:loadFooter`, which requests `GET /api/v1/footer/` through `fetchBackendJson`. The answer `{ "footer": null }` leaves the footer empty. The web app sends no `ETag` or `If-None-Match` header and keeps no cache beyond the store state.
- Logos render in a wrapping list. A logo links to `destination_url` when set. Logo URLs go through `resolveBackendMediaUrl`.
- `FooterDocumentLinks.vue` shows the document links. On desktop (`min-width: 768px`) it measures an off-screen copy of the links with a `ResizeObserver`. `footerOverflow.ts:countFittingItems` returns how many leading links fit, and the rest go into a **More** menu. The menu closes on Escape or an outside click. On narrow screens all links show in a list.
- A click on a link calls `AppFooter.vue:openDocument`. It pushes the `footer-document` route with the slug and the current path in `history.state.background`.
- The `/:footerDocumentSlug` route renders `MapView`. `FooterDocumentModal.vue` in `src/App.vue` watches the route name. It calls `loadDocument(slug)`, which requests `GET /api/v1/footer/documents/{slug}/`. A 404 shows the not-found state. The content renders through `EditorJsReadonly.vue`. Closing goes back when a background path exists, else to `home`.

### Rich content rendering

`EditorJsReadonly.vue` creates an Editor.js instance with `readOnly: true`. It loads Editor.js and its tools with dynamic imports.

- Tools: `header`, `quote`, `delimiter`, `code`, `image`, `list` (the custom `editorJsReadonlyList.ts`, which accepts ordered, unordered and checklist lists with nested items), `simulationResult`, and `mapScene` when `mapSceneAnchors` is set. `paragraph` is the Editor.js default tool. `mapScene` blocks are filtered out of the data when the prop is not set.
- `normalizeBlockData` rewrites `image` block `file.url` with `resolveBackendMediaUrl`, so relative paths point at the backend.
- The component emits `rendered` after the first render and after every re-render. It re-renders when `data` changes. A failure shows a warning alert and logs through `reportDeveloperError`.
- Sanitizing: `src/core/helpers/editorJsDescription.ts:sanitizeDescriptionInlineHtml` keeps only `a`, `strong`, `em`, `code` and `br`, and unwraps other tags. A link keeps `href` (relative, `#`, `http`, `https` or `mailto`) and `title`. The list tool applies it to each item. Text of the other tools goes to Editor.js unchanged.
- `RichDescription.vue` renders layer and layer group descriptions. `descriptionDocumentToHtml` accepts `paragraph`, `header` (levels 2 to 4) and `list` blocks without starting Editor.js, passes every text through the sanitizer and sets the result with `v-html`. It can clamp to a number of lines and falls back to plain text.

## Configuration

| Variable | Use |
|---|---|
| `VITE_ENABLED_FEATURES` | Comma-separated feature ids. `events` and `geostories` are on when it is unset. |
| `VITE_BACKEND_ROOT_URL` | Base URL of every request on this page. |
| `VITE_MAP_START_LNG`, `VITE_MAP_START_LAT`, `VITE_MAP_START_ZOOM` | Camera that `EventsSidebar.vue` returns to when no event has a location. |

The flag `events` gates the `/events` route and the **Events** entry in the map side frame. The flag `geostories` gates the `/geostories` route and the **GeoStories** entry. `src/router/index.ts` redirects a disabled route to `/`, and `src/components/Map/MapSideFrame.vue` drops the entry. The footer has no flag. See the [configuration reference](../guides/configuration-reference.md) for every variable.

## Related

- [Overview](overview.md)
- [Geodata](geodata.md)
- [GeoSimulations](geosimulations.md)
- Backend API: [GeoStories](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/api/geostories.md), [simulation results in GeoStories](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/api/geostories-simulation-results.md), [events](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/api/events.md), [event filters](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/api/event-filters.md), [footer](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/api/footer.md)
- [Content in the TOSCA backend](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/architecture/content.md)
