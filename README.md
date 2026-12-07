# TOSCA web app

[![CI](https://github.com/digitalcityscience/TOSCA-Frontend/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/digitalcityscience/TOSCA-Frontend/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/digitalcityscience/TOSCA-Frontend?sort=semver)](https://github.com/digitalcityscience/TOSCA-Frontend/releases)
[![Image](https://img.shields.io/badge/image-ghcr.io%2Fdigitalcityscience%2Ftosca--frontend-blue?logo=docker)](https://github.com/digitalcityscience/TOSCA-Frontend/pkgs/container/tosca-frontend)
[![License: MIT](https://img.shields.io/github/license/digitalcityscience/TOSCA-Frontend)](LICENSE)

The web app is the public map application of the [TOSCA platform](https://github.com/digitalcityscience/TOSCA). It shows the layers of the catalog on a map and presents GeoStories, events and simulations from the TOSCA backend. It is built with Vue 3, TypeScript, Vite, Pinia, MapLibre and deck.gl.

To run the whole platform, start in the [TOSCA repository](https://github.com/digitalcityscience/TOSCA#run-tosca): it installs all components with Docker Compose and pins the versions that belong together. To work on the web app inside the whole platform, see [Develop TOSCA](https://github.com/digitalcityscience/TOSCA#develop-tosca). This README covers developing the web app on its own.

The documentation index is [docs/README.md](docs/README.md).

## Quick start

You need the Node.js version in `.nvmrc` and a reachable TOSCA backend.

```bash
git clone https://github.com/digitalcityscience/TOSCA-Frontend.git
cd TOSCA-Frontend
nvm use
npm ci
cp .env.development.example .env.development
```

Set the values in `.env.development` (see the [configuration reference](docs/guides/configuration-reference.md)), then start the development server:

```bash
npm run dev
```

The app runs at `http://localhost:5173/`. The [setup guide](docs/guides/setup-and-configuration.md) covers sign-in, feature flags and running the production image.

## Daily commands

| Command | Does |
|---|---|
| `npm run dev` | Starts the development server with reload on save. |
| `npm run lint` | Runs ESLint. |
| `npx vue-tsc` | Checks the types. |
| `npm test` | Runs the unit tests in watch mode; `npm test -- --run` runs them once. |
| `npm run build` | Checks the types and builds the production files into `dist/`. |
| `npm run docs` | Generates the module reference into `docs/reference/` with TypeDoc. |
| `make image` | Builds the container image as CI does. |
| `make release VERSION=X.Y.Z` | Tags a release; see [Releases](docs/development/releases.md). |

## Tests

Tests use Vitest with jsdom and sit beside the code as `<name>.test.ts`. CI runs `npm run lint`, `npm test -- --run` and `npm run build` on every pull request, then builds the image and smoke tests it. What a change is expected to come with is on the [conventions page](docs/development/conventions.md).

## Documentation

- [Documentation index](docs/README.md)
- [Architecture overview](docs/architecture/overview.md)
- [Setup and configuration](docs/guides/setup-and-configuration.md) and [configuration reference](docs/guides/configuration-reference.md)
- [Code conventions](docs/development/conventions.md) and [releases](docs/development/releases.md)
- [CHANGELOG.md](CHANGELOG.md)
- Agent instructions: [AGENTS.md](AGENTS.md)

## License

MIT. See [LICENSE](LICENSE).
