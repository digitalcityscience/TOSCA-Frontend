# Architecture overview

This page describes how the TOSCA web app is built: its building blocks, how it starts, and how routing, state, the map, sign-in, configuration, translations and web workers fit together.

The web app is one component of the TOSCA platform, which runs the TOSCA backend, the web app, GeoServer, PostgreSQL/PostGIS and object storage together. The [TOSCA repository](https://github.com/digitalcityscience/TOSCA) installs the platform and pins the component versions that belong together.

## Building blocks

```mermaid
flowchart LR
    Index["index.html"] -->|"loads first"| Cfg["/config.js"]
    Index --> Main["src/main.ts"]
    Main --> App["App.vue"]
    Main --> Router["Router"]
    Router --> MapView["MapView"]
    Router --> Sidebars["Sidebars per feature"]
    App --> Router
    MapView --> Map["MapLibre map + deck.gl overlay"]
    Sidebars --> Stores["Pinia stores"]
    MapView --> Stores
    Stores --> Map
    Stores --> Auth["src/auth: session, authFetch"]
    Stores --> Workers["Web workers"]
    Auth --> KC["Keycloak"]
    Auth --> API["TOSCA backend"]
    Auth --> GS["GeoServer"]
    Map -->|"tiles, styles"| GS
```

### Where things live

| Path | Responsibility |
| --- | --- |
| `src/auth` | Keycloak sign-in session, `authFetch`, the sign-in callback page script, private-content handling. |
| `src/components/Base` | Shared building blocks: slide-over sidebar, locale switcher, Editor.js read-only renderer, schema form fields. |
| `src/components/Data` | Catalog browsing: workspaces, workspace layers and external data sources. |
| `src/components/Events` | Event sidebar, list, detail, filters and map overlays. |
| `src/components/Footer` | App footer, footer document links and the document modal. |
| `src/components/Geosimulations` | GeoSimulation catalog, runs, comparisons, charts and replay panel. |
| `src/components/Geostories` | GeoStory sidebar, list, detail and scene controls. |
| `src/components/Map` | `MapContainer`, side frame, layer panel, toolbox, buffer and input tools. |
| `src/components/Participation` | Participation sidebar, campaign list, detail, form and drawing. |
| `src/config` | Code-level configuration: feature flags, brand name, basemaps and terrain, external data sources. |
| `src/core` | Runtime configuration (`config.ts`). |
| `src/core/helpers` | Map helpers, basemap control, deck.gl layers, layer loaders, formatting and error helpers. |
| `src/core/i18n` | The vue-i18n instance, locale detection and switching. |
| `src/core/workers` | Web workers for large downloads. |
| `src/locales` | Message files `en.json`, `de.json`, `tr.json`. |
| `src/router` | Route table and navigation helpers. |
| `src/store` | Pinia stores. |
| `src/test` | Vitest setup and the locale key test. |
| `src/views` | Route-level views: `MapView.vue`, and `ParticipationView.vue`. |
| `public/` | Static files: `config.js`, fonts, thumbnails. |
| `docker/` | Container entrypoint script `40-write-config.sh` and `nginx/default.conf`. |
| `scripts/` | Release and CI scripts. |

## How it works

### App shell and boot

`index.html` has one mount point, `#app`. It loads `/config.js` as a classic script, then `src/main.ts` as a module. `auth-callback.html` is a second HTML entry for the sign-in popup (see "Sign-in").

`src/main.ts` runs these steps in order:

1. Creates the Pinia instance.
2. Calls `installPrivateLayerGuard()` from `src/auth/privateContent.ts`.
3. Calls `authSession.initialize()`. When it settles, the app is mounted.
4. Mounts `App.vue` on `#app` with Pinia, the router, the Nuxt UI plugin and the i18n instance.

`initialize()` is bounded by a timeout, so the app never waits long for Keycloak.

`App.vue` renders the header, a `RouterView` and the footer. The header holds the brand name, the locale switcher, the theme toggle (stored in `localStorage`) and the login button or account menu. The footer is `AppFooter.vue`, with `FooterDocumentModal.vue` for footer documents.

### Router and views

`src/router/index.ts` defines the routes. Every route renders the same `MapView` in the default router view. A feature adds a named view that holds its sidebar:

| Path | Named view | Meta feature |
| --- | --- | --- |
| `/` | none | none |
| `/participation` | `participation` | none |
| `/events` | `events` | `events` |
| `/geostories` | `geostories` | `geostories` |
| `/geosimulations` | `geosimulations` | `geosimulations` |
| `/:footerDocumentSlug` | none | none |

Unknown paths redirect to `/`. Child routes (list, detail, run form) render inside the sidebar. Sidebars load lazily with dynamic imports.

Route `meta.sidebar` names the sidebar that belongs to the route. Each sidebar component compares it with its own id, for example `:collapsed="route.meta.sidebar !== sidebarID"` in `src/components/Events/EventsSidebar.vue`. Route `meta.feature` names a feature flag from `src/config/features.ts`.

The `beforeEach` guard does the following:

1. Redirects to `/` when `meta.feature` is set and `isFeatureEnabled` is false.
2. Calls `mapStore.resetMapData(false)` when `isMapFeatureSwitch(to, from)` in `src/router/mapFeatureNavigation.ts` is true, that is, when the top-level feature area changes. Moving between a list and a detail inside one area does not reset the map.
3. Loads the campaign list for `active-campaigns` and resets map data for `campaign-details`.

The route `/:footerDocumentSlug` shows the home view. `FooterDocumentModal.vue` reads the slug from the route and opens the footer document.

`src/views/MapView.vue` is a grid of a left `MapSideFrame`, the map area and a right `MapSideFrame`. The map area holds `MapContainer`, the GeoStory scene caption and the replay control. `MapView` also mounts `WorkspaceListing` (when the `datastores` feature is on), `MapLayerListing` and `ToolboxSidebar`.

`src/components/Map/MapSideFrame.vue` is the narrow icon bar. Its buttons call `toggleSlideoverSidebar(id)` or push a named route. Every sidebar is a `BaseSlideoverSidebarComponent`, a Nuxt UI slide-over that registers an open and close controller with `src/core/helpers/slideoverSidebarRegistry.ts`. Opening a sidebar closes the others on the same side. `src/core/helpers/sidebarControl.ts` holds `SidebarControl`, a MapLibre control that toggles a sidebar the same way.

### Stores

The stores in `src/store/` are Pinia setup stores. One central `map` store owns the MapLibre instance and the deck.gl overlay. Other stores add and remove layers through it.

| Store | Responsibility |
| --- | --- |
| `map` | Map instance, layer list, sources, deck.gl overlay, layer order, popups, reset. |
| `geoserver` | Catalog providers, workspaces, layers and layer groups read from the TOSCA backend. |
| `externalDataSources` | External data source catalogs configured in the backend. |
| `ogcLayers` | OGC API Features layers: filters, load modes, streaming of large collections. |
| `sensorThingsLayers` | SensorThings layers on the map. |
| `sensorThingsLive` | Live SensorThings observations over MQTT. |
| `events` | Event list, filters and map data. |
| `geostory` | GeoStory list and the open GeoStory. |
| `geostoryScenes` | The scene of the open GeoStory that is on the map. |
| `geostorySceneSimulation` | The GeoSimulation part of a GeoStory scene: layers and replay. |
| `geosimulation` | GeoSimulation models, runs and comparisons. |
| `footer` | Footer documents. |
| `participation` | Campaigns and feedback submission. |
| `filter` | Attribute filters on layers. |
| `draw` | TerraDraw drawing tools. |
| `buffer` | Buffer analysis on a layer. |
| `backend` | Not a store: helpers `getBackendRootUrl` and `resolveBackendUrl`, and a JSON fetch helper. |

### The two map engines

MapLibre renders most layers. `src/components/Map/MapContainer.vue` creates the map in `onMounted` and assigns it to `mapStore.map`. The style starts empty, apart from the terrain sources when a terrain provider is configured. The `transformRequest` option calls `transformMapRequest` from `src/auth/authFetch.ts`, so tile, style and sprite requests to trusted hosts carry the access token. The same component adds the scale, navigation, terrain and basemap controls and a click handler for the attribute popup.

deck.gl is attached as an interleaved `MapboxOverlay` from `@deck.gl/mapbox`. `MapContainer` calls `mapStore.initializeDeckOverlay()` once, so deck.gl layers share MapLibre's WebGL context and depth buffer. The store keeps the props of each deck.gl layer and rebuilds the layer instances in `syncDeckOverlay`. Hover picking is off, and clicks pick explicitly.

Which data goes where:

| Data | Engine |
| --- | --- |
| GeoServer vector and raster layers, GeoJSON, drawings, buffers, events | MapLibre (`addMapLayer`). |
| OGC API Features in the `all` and `viewport` load modes | MapLibre. |
| OGC API Features in the `full` load mode | deck.gl GeoJSON layer (`addDeckGeoJsonLayer`) fed by the OGC worker. |
| 3D Tiles | deck.gl `Tile3DLayer` (`addDeckTilesetLayer`). |
| GeoSimulation replay | deck.gl (`addDeckReplayLayer`). |

Layer order is one list, `layersOnMap`, for both engines. Because an interleaved deck.gl layer without a `beforeId` draws above the whole MapLibre stack, `syncDeckLayerAnchors` sets each 2D deck.gl layer's `beforeId` to the nearest MapLibre layer above it in the list. It runs after every add, remove and reorder. 3D tilesets stay on top, and a 2D layer cannot be dragged above them. `src/store/map.deckOrder.test.ts` covers this behavior.

Basemaps and terrain are declared in `src/config/mapConfig.ts`: providers, basemap definitions and a terrain definition. `resolveMapConfiguration` drops a basemap whose provider lacks a required variable and returns no terrain when the terrain provider is not configured. `src/core/helpers/basemapManager.ts` switches basemap styles and keeps the data layers in place. `src/core/helpers/baseMapControl.ts` wraps it as a MapLibre control, which `MapContainer` moves into the side frame. `src/core/helpers/mapTerrain.ts` shows the hillshade only while terrain is on.

### Sign-in

All sign-in code is in `src/auth`.

1. `src/auth/config.ts:readAuthConfig` reads `VITE_KEYCLOAK_URL`, `VITE_KEYCLOAK_REALM`, `VITE_KEYCLOAK_CLIENT_ID` and `VITE_KEYCLOAK_SCOPE`. With the URL, realm or client id missing it returns `undefined`, and sign-in is off: `authSession.status` is `disabled`, the login button is disabled, and the app runs for anonymous visitors.
2. `createUserManagerSettings` builds the oidc-client-ts `UserManager` settings: `response_type: "code"` (authorization code flow, which oidc-client-ts runs with PKCE) and the callback URL `auth-callback.html` as redirect, popup and silent URI.
3. `src/auth/session.ts:authSession` wraps the `UserManager`. The user is stored in the tab's `sessionStorage`: a reload keeps the sign-in, closing the tab forgets it.
4. The login button calls `useLogin().login`, which calls `signinPopup`. The app uses a popup, not a full-page redirect. A blocked popup or a failed login shows a toast.
5. The popup lands on `auth-callback.html`, which runs `src/auth/callback.ts`. It passes the code to the opening window, which exchanges it, then closes the popup.
6. Tokens renew on the `expiring` event through `signinSilent`, which uses the refresh token. When a new tab opens and a login hint is stored, `initialize` tries a silent sign-in in a hidden iframe. When the refresh token is expired or refused, the session ends with the reason `expired`.

`src/auth/authFetch.ts:authFetch` is `fetch` with the access token:

- A request gets `Authorization: Bearer` only when its origin is a token origin. `createTokenOrigins` starts with the backend root (`getBackendRootUrl`, `VITE_BACKEND_ROOT_URL`) and `VITE_GEOSERVER_BASE_URL`. `registerTokenOrigin` adds each GeoServer provider URL when the catalog loads. All other hosts get the request unchanged.
- Signed requests omit cookies and use `cache: "no-store"`.
- On a 401, `authFetch` refreshes the token once and retries. If the retry is still refused, it repeats the request anonymously.
- When the user signs in or out during a read, the answer is dropped and the read repeats for the new session.

On sign-out or expiry, `installPrivateLayerGuard` looks at layers that have `addedWhileSignedIn` set. `layersHiddenFromAnonymous` sends an anonymous request for the catalog URL of each layer and keeps those that answer. The layers that fail are removed with `mapStore.removeLayers`. Drawings, buffers and external services stay. `useCloseWhenPrivateAfterLogout` closes an open detail view the same way.

The [sign-in flow diagram](../visuals/sign-in-flow.html) shows these steps one by one. For the backend side, see the API authentication page linked under "Related".

### Runtime configuration

`src/core/config.ts:getConfig` reads `window.__TOSCA_CONFIG__` first and falls back to Vite's `import.meta.env`. `pickConfig` returns several values as an object. Code reads `VITE_*` values only through these functions.

- In development `public/config.js` sets an empty `window.__TOSCA_CONFIG__`, so the values come from the `.env.development` file through `import.meta.env`.
- In the container, `docker/40-write-config.sh` runs before nginx starts. It checks the container's `VITE_*` variables (required values, all-or-nothing groups such as the Keycloak variables, absolute URLs, numbers) and stops the container on a mistake. It then writes `/config.js` with the values as `window.__TOSCA_CONFIG__`. One built image serves every environment.
- `docker/nginx/default.conf` serves `/config.js`, `/version.json` and HTML files with `Cache-Control: no-cache`, and hashed assets as immutable. `/version.json` names the version and commit of the running image.
- The development server proxies `/api` and `/media` to `VITE_BACKEND_ROOT_URL` (`vite.config.ts`), and drops cookies. In development, `src/store/backend.ts:getBackendRootUrl` returns the page origin so requests go through the proxy.

`src/config/features.ts` holds the feature flags. `FEATURE_IDS` lists `datastores`, `events`, `geostories`, `urbanStories`, `geosimulations` and `geosimulation-runs`. `VITE_ENABLED_FEATURES` is a comma-separated list. When it is unset, every feature is on except the opt-in ids `urbanStories` and `geosimulation-runs`. An unknown id throws an error at start-up. `src/config/branding.ts` resolves the header name from `VITE_APP_BRAND_NAME`, default `TOSCA`.

The full variable list is in the [configuration reference](../guides/configuration-reference.md).

### Translations

`src/core/i18n/index.ts` creates the vue-i18n instance (composition mode) with the messages of `src/locales/en.json`, `de.json` and `tr.json`. `@intlify/unplugin-vue-i18n` compiles the files at build time (`vite.config.ts`). `detectLocale` takes the locale saved in `localStorage`, then the browser language, then `en`. English is the fallback. `LocaleSwitcher.vue` in the header calls `setLocale`, which saves the choice and sets the `lang` attribute. `src/test/locales.test.ts` fails when `de` or `tr` has different message keys from `en`.

### Web workers

Two module workers in `src/core/workers` keep large downloads off the main thread. Each loader creates its worker per call, waits for the result and terminates it.

| Worker | Started by | What it does | What crosses the boundary |
| --- | --- | --- | --- |
| `ogcFeatureLoader.worker.ts` | `loadAllOgcFeatures` in `src/core/helpers/ogcFeatureLoader.ts`, called from `src/store/ogcLayers.ts` | Fetches every page of an OGC API Features query with limited concurrency and converts features to deck.gl's binary layout. | In: `load` (first page URL, concurrency, feature limit) and `cancel`. Out: `meta`, transferred `chunk` buffers, `done`, `error`. |
| `simulationReplay.worker.ts` | `loadSimulationReplay` in `src/core/helpers/simulationReplayLoader.ts`, called from `SimulationReplayPanel.vue` and `src/store/geostorySceneSimulation.ts` | Downloads a replay file and flattens it into typed arrays. | In: `load` with a URL. Out: `progress`, transferred `done` data, `error`. |

> Note: Workers call plain `fetch`, not `authFetch`, so they carry no access token.

## Configuration

The web app reads its settings through `getConfig` from `/config.js` or the development environment. The [configuration reference](../guides/configuration-reference.md) lists every variable. The [setup guide](../guides/setup-and-configuration.md) explains how to set them for development and for the container image.

## Related

- [Geodata](geodata.md)
- [Content](content.md)
- [GeoSimulations](geosimulations.md)
- [Conventions](../development/conventions.md)
- [Setup and configuration](../guides/setup-and-configuration.md)
- [Configuration reference](../guides/configuration-reference.md)
- [TOSCA backend architecture overview](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/architecture/overview.md)
- [TOSCA backend API authentication](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/api/authentication.md)
- [TOSCA repository](https://github.com/digitalcityscience/TOSCA)
