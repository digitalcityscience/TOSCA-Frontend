# Setup and configuration

How you run the web app on your machine, against a TOSCA backend or inside the whole platform, and how you check a production image.

To install the platform for use, start in the [TOSCA repository](https://github.com/digitalcityscience/TOSCA).

## Before you start

- Node.js in the version named in `.nvmrc`, and the npm version named in `package.json`. With nvm, `nvm use` selects it.
- A reachable TOSCA backend. Without one the app starts, but the map has no catalog and the content pages stay empty.
- For sign-in: a Keycloak realm with a public client for the web app.
- For the image: Docker.

## Steps

### Install the dependencies

```bash
git clone https://github.com/digitalcityscience/TOSCA-Frontend.git
cd TOSCA-Frontend
nvm use
npm ci
```

### Create the environment file

```bash
cp .env.development.example .env.development
```

Set the values in `.env.development`. The file is gitignored. The [configuration reference](configuration-reference.md) describes every variable.

Every TOSCA repository uses one naming rule: the committed template is `.env.<mode>.example`, your copy is `.env.<mode>`, and the mode is written out in full. There is no plain `.env` and no `.env.example`. The web app has only the development pair.

### Run against a backend

1. Set `VITE_BACKEND_ROOT_URL` to the root URL of the backend, and `VITE_GEONODE_REST_URL` to the same URL followed by `/api`.
2. Set the three map start values.
3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open `http://localhost:5173/`.

The development server proxies `/api` and `/media` to the backend, so the browser talks to one origin and the backend needs no CORS entry for your machine. The proxy removes cookies from the forwarded requests. Restart the server after changing `.env.development`.

### Run inside the platform

The TOSCA repository runs the backend, GeoServer and the web app together from source, with reload on save. Follow "Develop TOSCA" in the [TOSCA repository](https://github.com/digitalcityscience/TOSCA#develop-tosca). The platform sets the web app's variables from its own environment file; the [mapping](configuration-reference.md#platform-variable-names) names them.

### Turn on sign-in

1. Set `VITE_KEYCLOAK_URL`, `VITE_KEYCLOAK_REALM` and `VITE_KEYCLOAK_CLIENT_ID`. The realm and the client must be ones the backend accepts tokens from.
2. In Keycloak, give the client:
   - the valid redirect URI `<app origin>/auth-callback.html`;
   - the web origin `<app origin>`.
3. Make sure GeoServer allows the `Authorization` header in its CORS settings.

Leave all three variables unset to run without sign-in.

### Choose the features

Set `VITE_ENABLED_FEATURES` to a comma-separated list of feature ids to show only those features. Unset shows every feature except the opt-in ones. Starting simulation runs (`geosimulation-runs`) is opt-in and needs a backend with runs enabled and a runner.

### Check a production build

`npm run build` and `npm run preview` use production mode and read no environment file, so that build has no values. To check a production build, run the image:

```bash
make image
docker run --rm -p 8080:80 --env-file path/to/your.env tosca-frontend:dev
```

- The container reads the same `VITE_*` variables as `.env.development.example` from its environment, checks them, and writes them to `/config.js`. One image serves every installation; changing a value needs a container restart, not a rebuild.
- An `--env-file` takes values literally: write `NAME=value` without quotes.
- A missing or malformed required variable stops the container with a message in its log.
- The app is served from the web root. `VITE_BASE_URL` must be `/` or unset.
- On a read-only root file system, set `TOSCA_CONFIG_FILE` to a writable path and make nginx serve that file at `/config.js`.
- `scripts/ci/smoke-image.sh tosca-frontend:dev` runs the checks that CI runs on the image.

## Check the result

- `http://localhost:5173/` shows the map, and the layer sidebar lists the workspaces of the backend's catalog.
- With sign-in configured, the login button in the header is enabled; signing in happens in a popup, which closes and leaves the account menu in the header. Without sign-in the button is disabled.
- The browser console shows no failed request to `/api/`.
- For the image: `/healthz` answers `ok`, `/config.js` holds your values, and `/version.json` names the version and commit of the build.

## Related

- [Configuration reference](configuration-reference.md)
- [Architecture overview](../architecture/overview.md)
- [Releases](../development/releases.md)
- [Backend setup and configuration](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/guides/setup-and-configuration.md)
