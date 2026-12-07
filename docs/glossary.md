# Web app glossary

Terms that only the web app uses; every other term is in the [shared glossary](https://github.com/digitalcityscience/TOSCA-Backend/blob/main/GLOSSARY.md).

| Term | Meaning | Do not use |
|---|---|---|
| feature flag | A switch per installation that turns a feature of the web app on or off. It is an id in `VITE_ENABLED_FEATURES`. | toggle, module switch |
| opt-in feature | A feature flag that is off unless it is listed. | experimental feature |
| runtime configuration | The `VITE_*` values the container writes to `/config.js` when it starts. | build config, env config |
| token origin | A URL origin that receives the user's access token. | trusted host |
| private-layer guard | The check that removes map layers an anonymous visitor may not read after sign-out. | logout cleanup |
| side frame | The narrow icon bar on each side of the map that opens sidebars. | toolbar, rail |
| sidebar | A slide-over panel of one feature. One is open per side. | drawer, panel |
| feature area | The top-level route group of one feature. Moving to another one resets the map. | section, module |
| layer list | The sidebar that shows the layers on the map with their order, opacity, style and legend. | layer panel, table of contents |
| runtime id | The id of a layer, source or sprite on the map. It differs from the catalog name of the layer. | map id |
| companion layer | An extra render pass of a layer on the map. It follows its parent and is not shown in the layer list. | sublayer |
| load mode | How an OGC API Features layer loads its features: `all`, `viewport` or `full`. | fetch strategy |
| chunk | One page of features in binary layout, drawn by deck.gl. | batch |
| scene anchor | The `mapScene` block in a GeoStory's rich content that marks where the map switches to a scene. | scene marker |
| trigger line | The vertical position in the scrolling GeoStory that decides the active scene. | scroll threshold |
| event overlay | The clustered pins of events on the map. | event layer |
| replay | The animated trips output of a run, drawn by deck.gl. | animation, playback |
| reference layer | A layer of a simulation model that the run form draws so the user can select or edit features. | base layer |
| study area | The area input of a run that limits the other map inputs. | extent, region |
| my runs | The list of runs and comparisons that an anonymous visitor started, kept in the browser. | history |
