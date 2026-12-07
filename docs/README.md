# TOSCA web app documentation

Index of the documentation of the TOSCA web app. Domain terms are in the [shared glossary](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/GLOSSARY.md) and, for terms only the web app uses, in the [web app glossary](glossary.md). To run the whole platform, see the [TOSCA repository](https://github.com/digitalcityscience/TOSCA).

## Architecture

- [Architecture overview](architecture/overview.md): app shell, router, stores, map engines, sign-in, runtime configuration
- [Geodata](architecture/geodata.md): from catalog request to drawn layer, styles, legends, external catalog, 3D tiles
- [Content](architecture/content.md): GeoStories and scenes, events and filters, footer, rich content
- [GeoSimulations](architecture/geosimulations.md): model list, starting runs, polling, outputs and comparisons

## Visuals

- [Sign-in flow](visuals/sign-in-flow.html): interactive diagram of sign-in, calls with a token, and sign-out
- [From catalog request to drawn layer](visuals/catalog-to-layer.html): vector, raster and external layers from request to map
- [GeoStory block to scene change](visuals/geostory-scene-change.html): scrolling past a scene anchor until the map changes
- [Starting a simulation run and polling to results](visuals/simulation-run-and-polling.html): run form, polling, outputs and replay

## Glossary

- [Web app glossary](glossary.md): terms only the web app uses

## Guides

- [Setup and configuration](guides/setup-and-configuration.md): running the web app locally, with a backend or inside the platform
- [Configuration reference](guides/configuration-reference.md): every variable, and the platform's names for them

## Development

- [Code conventions](development/conventions.md): rules and patterns extracted from the code
- [Releases](development/releases.md): numbering, checking and publishing versions

## Reference

- `npm run docs` generates the module and type reference into `docs/reference/` with TypeDoc. The folder is not committed; open `docs/reference/index.html` after generating it.
- The HTTP API is documented in the [TOSCA backend](https://github.com/digitalcityscience/TOSCA-Backend/tree/main/docs/api).

## Conventions

Follow the [shared style guide](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/docs/development/writing-docs.md). Working material goes in the gitignored `docs-local/`, never in `docs/`.
