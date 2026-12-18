# Configuration reference

Every configuration value the web app reads, where it comes from, and what it does.

Every `VITE_*` value is public: the browser downloads it, in the built code or in `/config.js`. Never put a secret in one.

## How configuration is loaded

| Where the app runs | Source of the values |
|---|---|
| `npm run dev` | `.env.development`, read by Vite. Create it with `cp .env.development.example .env.development`. |
| `npm test` | Values that tests stub (`src/test/setup.ts`, `vi.stubEnv`). No environment file is needed. |
| The container image | Environment variables of the container. At start, `docker/40-write-config.sh` checks them and writes every non-empty `VITE_*` variable to `/config.js`. |
| `npm run build`, `npm run preview` | Production mode: no environment file is read, so the built app has no values. |

The code reads a value with `getConfig()` or `pickConfig()` from `src/core/config.ts`. A non-empty value in `window.__TOSCA_CONFIG__` (set by `/config.js`) wins; otherwise the value Vite compiled in is used. The file `public/config.js` sets an empty object, which is why development falls through to `.env.development`.

The only environment files are `.env.development` and its template `.env.development.example`. The web app has no production template: a deployed container gets its values from the platform (see [Platform variable names](#platform-variable-names)).

## Variables

"Required" means the container refuses to start without it. The development server starts without any variable; the "Default" column says what the code does then.

### Backend and GeoServer

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `VITE_BACKEND_ROOT_URL` | Yes | Falls back to `VITE_GEONODE_REST_URL` without its `/api` suffix, then to the page's own origin | Root URL of the TOSCA backend, with protocol and without `/api`. All catalog, content and simulation requests go here. The development server proxies `/api` and `/media` to it. Requests to this origin carry the access token. |
| `VITE_GEONODE_REST_URL` | Yes | None | The backend root URL followed by `/api`. The participation pages build their campaign and feedback requests from it. |
| `VITE_GEOSERVER_BASE_URL` | No | None | Root URL of a GeoServer, ending in `/geoserver`. Used for WMS, WMTS and WFS requests of a layer whose catalog detail names no engine URL. Requests to this origin carry the access token. |

### Map

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `VITE_MAP_START_LNG` | Yes | `9.993163` | Longitude of the map center at start. A number. |
| `VITE_MAP_START_LAT` | Yes | `53.552123` | Latitude of the map center at start. A number. |
| `VITE_MAP_START_ZOOM` | Yes | `15` | Zoom level at start. A number. |
| `VITE_INHOUSE_MAP_BASE_URL` | No | None | Base URL of the in-house basemap provider. Set it together with `VITE_INHOUSE_MAP_API_KEY` or leave both unset; without them the in-house basemaps are left out of the basemap list. |
| `VITE_INHOUSE_MAP_API_KEY` | No | None | Key the browser sends to the in-house basemap provider. It is public like every other value. |

### Sign-in

Set the first three together or leave all three unset. Unset turns sign-in off and the app runs for anonymous visitors only.

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `VITE_KEYCLOAK_URL` | With the group | None | Root URL of the Keycloak server, without `/realms/...`. |
| `VITE_KEYCLOAK_REALM` | With the group | None | Realm the users sign in to. |
| `VITE_KEYCLOAK_CLIENT_ID` | With the group | None | Public OpenID Connect client of the web app. It has no client secret. |
| `VITE_KEYCLOAK_SCOPE` | No | `openid profile email` | Scopes requested at sign-in, separated by spaces. |

### Features and branding

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `VITE_ENABLED_FEATURES` | No | All features except the opt-in ones | Comma-separated feature ids: `datastores`, `events`, `geostories`, `urbanStories`, `geosimulations`, `geosimulation-runs`, `xmc`. The opt-in ids `urbanStories`, `geosimulation-runs` and `xmc` are on only when listed. An unknown id stops the app at start with an error. |
| `VITE_APP_BRAND_NAME` | No | `TOSCA` | Name shown in the app header. |
| `VITE_BASE_URL` | No | `/` | Base path of the router. The container accepts only `/` or unset. |

### Container only

| Variable | Required | Default | Meaning |
|---|---|---|---|
| `TOSCA_CONFIG_FILE` | No | `/usr/share/nginx/html/config.js` | Path the start script writes the configuration to. Set it on a read-only root file system, and make nginx serve that file at `/config.js`. |

### Start check of the container

`docker/40-write-config.sh` stops the container, with a message in its log, when:

- a required variable is missing or blank;
- only part of the sign-in group or of the in-house basemap group is set;
- `VITE_KEYCLOAK_URL`, `VITE_BACKEND_ROOT_URL`, `VITE_GEONODE_REST_URL`, `VITE_INHOUSE_MAP_BASE_URL` or `VITE_GEOSERVER_BASE_URL` is set and does not start with `http://` or `https://`;
- a map start value is not a number;
- `VITE_BASE_URL` is set to anything other than `/`.

## Values from Vite

The code also reads three values that Vite provides itself. They are not set in an environment file.

| Value | Meaning |
|---|---|
| `import.meta.env.BASE_URL` | Base path the app was built with. Used for the sign-in callback URL and for files in `public/`. |
| `import.meta.env.DEV` | True under `npm run dev`. Turns on the development proxy and the `?auth-debug` panel. |
| `import.meta.env.MODE` | `development`, `production` or `test`. |

## Declared but not read

Every variable in `.env.development.example` is read by the code or by the start check.

## Read but not declared

The code reads no `VITE_*` variable that is missing from `.env.development.example`.

## Platform variable names

The TOSCA platform sets the web app's variables from its own environment file. The mapping is in the `web` service of the platform's Compose file; see the [TOSCA repository](https://github.com/digitalcityscience/TOSCA).

| Platform variable | Web app variable |
|---|---|
| `TOSCA_API_URL` | `VITE_BACKEND_ROOT_URL` |
| `TOSCA_API_URL` followed by `/api` | `VITE_GEONODE_REST_URL` |
| `TOSCA_GEOSERVER_URL` | `VITE_GEOSERVER_BASE_URL` |
| `APP_BRAND_NAME` | `VITE_APP_BRAND_NAME` |
| `ENABLED_FEATURES` | `VITE_ENABLED_FEATURES` |
| `MAP_START_LNG`, `MAP_START_LAT`, `MAP_START_ZOOM` | `VITE_MAP_START_LNG`, `VITE_MAP_START_LAT`, `VITE_MAP_START_ZOOM` |
| `INHOUSE_MAP_BASE_URL`, `INHOUSE_MAP_API_KEY` | `VITE_INHOUSE_MAP_BASE_URL`, `VITE_INHOUSE_MAP_API_KEY` |
| `WEB_KEYCLOAK_URL`, `WEB_KEYCLOAK_REALM`, `WEB_KEYCLOAK_CLIENT_ID` | `VITE_KEYCLOAK_URL`, `VITE_KEYCLOAK_REALM`, `VITE_KEYCLOAK_CLIENT_ID` |
| `MAPTILER_API_KEY` | `VITE_MAPTILER_API_KEY`, which the web app does not read |

The platform does not set `VITE_KEYCLOAK_SCOPE` or `VITE_BASE_URL`; the defaults apply.

## Related

- [Setup and configuration](setup-and-configuration.md)
- [Architecture overview](../architecture/overview.md)
- [Code conventions](../development/conventions.md)
