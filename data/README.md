# Campus map data

All map extracts are derived from OpenStreetMap under ODbL 1.0.

## IIT Delhi study area

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The filtered database in `iit-delhi.osm.json` is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Keep this notice and provide the database or a link to it when distributing the data. Show linked attribution on the map and in the demo.

Downloaded on 18 December 2026 from the [OSM map API](https://api.openstreetmap.org/api/0.6/map.json?bbox=77.1855,28.5395,77.2005,28.5515). No fresh request is needed. Coordinates are WGS84. The file contains building and highway ways, referenced nodes and available complete building relations. One incomplete relation was omitted. Contributor metadata and nonessential tags were removed. This is a study extract, not a complete pedestrian access inventory.

The model considers all buildings for shadow casting. For walking paths it restricts both edge endpoints to latitude 28.5415–28.5495 and longitude 77.1876–77.1984. Treat mapped entrances, barriers, campus access and road walkability as items to review, not implied permissions. Counts in the README include ways with at least one node in this inner box.

`landscape.json` is a filtered companion from the same OSM download under the same ODbL licence. It retains parks, pitches, tree features and other green or recreational features in local east/north metres around 28.5455° N, 77.193° E. These are drawn for context only. No vegetation shadows are modelled.


## Additional campuses

The following filtered OSM map API extracts were downloaded 18 December 2026. These JSON files contain WGS84 points, building rings, paths, access tags and selected landscape features. Contributor metadata, unrelated tags and incomplete building outlines were excluded. The routing window spans 525 m east and west and 440 m north and south of each centre. See [campus definitions](../src/core/campuses.ts) for coordinates and landmark node IDs.

- [IIT Bombay](https://api.openstreetmap.org/api/0.6/map.json?bbox=72.9094,19.1255,72.9244,19.1375) · `iit-bombay.osm.json`
- [IIT Kanpur](https://api.openstreetmap.org/api/0.6/map.json?bbox=80.2251,26.5063,80.2401,26.5183) · `iit-kanpur.osm.json`
- [IIT Kharagpur](https://api.openstreetmap.org/api/0.6/map.json?bbox=87.3025,22.312,87.3175,22.324) · `iit-kharagpur.osm.json`
