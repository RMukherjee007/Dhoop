# ☀️ Dhoop

**Where should the team practise when winter smog rolls in?**

Dhoop helps cricket captains compare two grounds, pick an hour and share the plan across four IIT campuses. Between classes, compare the fastest walk with a sunnier route. At IIT Delhi, a 22-second detour can save 65 seconds in shade.

[**Open Clear Air Window**](https://dhoop.amplify.app/?practice=plan) · [Try the afternoon walk](https://dhoop.amplify.app/?from=1&to=5&budget=2&time=905) · [Compare at noon](https://dhoop.amplify.app/?from=1&to=5&budget=2&time=720) · [Winter Hacks 2026](https://www.wemakedevs.org/aws/winter)

[![The Dhoop planner shows two routes from Central Library to Lecture Hall Complex. The recommended route spends 95% of the walk in sunlight.](docs/dhoop.png)](https://dhoop.amplify.app/)

## Plan a practice in a minute

1. Pick a campus and open **Clear Air**. Compare today and tomorrow in IST.
2. Review the recommendation, then select an hour. Check the forecast flags and station timestamps. A distant monitor cannot tell two neighbouring grounds apart.
3. Select ground A or B in **Captain dashboard** or on the map. Confirm pitch access with the campus.
4. Choose **Copy team link** to share the campus, ground and one-hour slot. Recipients get the latest available forecast and a notice if the session has passed. Manual reports stay private.
5. **Calendar** downloads a tentative calendar event. Hours with a forecast warning can be shared for review only. Check conditions again before playing.

## Clear Air Window

Open **Clear Air** on any campus to compare upcoming one-hour practice sessions today and tomorrow (IST). The planner first looks for hours without known US AQI above 100 or visibility below 1 km, fog, precipitation or thunderstorms. It prioritises complete checks, then minimises forecast PM2.5, breaking ties by cloud cover. If every hour has a warning it suggests postponing. Missing readings are labelled. Check US AQI, visibility, cloud cover and apparent temperature before choosing a time. The lowest value can still mean poor air.

Choose **Grounds** to inspect either pitch on the campus map. **Stations** shows nearby reports on a separate north-up distance plot. Select a numbered marker or its label to see the reporting time, provider, PM2.5 and distance to both grounds. When the feed is empty, the panel explains the fallback.

Each campus has two candidate grounds linked to OpenStreetMap. The ground comparison samples building shadows at five points at mid-session using the actual forecast date. Check pitch suitability and access locally. The walking demo continues to use its fixed winter date.

**Ground choice.** Comparable readings must still be recent at the proposed start. Otherwise the pick uses potential sunlight, local monitoring coverage, then straight-line distance from the walk start (at least 30 m difference). A convenience pick makes no claim about cleaner air. Observation confidence measures proximity and freshness. Each starts at 50 points and drops toward zero by 10 km or two hours respectively. Reports beyond 5 km or one hour are capped at 49. This score does not measure health risk.

**Station observations.** A scheduled AWS collector checks the feeds every 30 minutes and stores a rolling history and compressed snapshot in private DynamoDB. GitHub Actions reads the snapshot using a restricted OIDC role and publishes a small [JSON snapshot](https://raw.githubusercontent.com/RMukherjee007/Dhoop/station-data/stations.json) on a separate branch. The GitHub workflow runs at minutes 17 and 47 each hour. If AWS access fails, or any campus lacks a report within 5 km of a ground from the last hour, it collects directly from the public sources. For a stale or missing OpenAQ `/latest` value, it checks the bounded 24-hour measurements for a newer timestamp. Old values stay labelled old; the collector never makes a stale reading look fresh. The panel caches the public snapshot for 15 minutes. Distant or older observations are labelled and the campus forecast fills gaps. Observations expire after 24 hours. A shared sensor never breaks a tie.

The collector uses outdoor SDS011 sensors from [Sensor.Community](https://sensor.community/) (ODbL), up to four fixed monitors per campus from [OpenAQ](https://docs.openaq.org/) using `OPENAQ_API_KEY`, and the [CPCB real-time station feed](https://data.gov.in/resource/real-time-air-quality-index-various-locations) when `DATA_GOV_API_KEY` is configured. CPCB queries are filtered to each campus state and PM2.5, then limited to geolocated reports within 25 km and the last 24 hours. The portal publishes hourly-updated timestamps in Indian local time; we preserve those timestamps and never infer a fresh report from a fetch time. Its resource page does not specify the pollutant averaging window. Store the portal key as a GitHub Actions secret named `DATA_GOV_API_KEY`; the public app never receives it. Without the optional key, collection continues with the existing sources. Sensor coverage varies. The GitHub fallback uses standard public GitHub Actions runners and skips private repositories.

The default build uses the public snapshot and makes no Amplify Data API calls. Rolling station history is retained in that snapshot. Optional database reads require `DHOOP_ENABLE_DATA_API=true`, `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` at build time. The legacy public writer is disabled; use the private DynamoDB collector for new history. The migration in `migrations/20261218103001_restrict_air_writer.sql` also revokes access on databases where the earlier migration was applied. Review backend pricing before provisioning. AWS hosting and database usage can incur charges, and free allowances do not guarantee a zero bill.

**Decision evidence.** Open the Clear Air panel to inspect the decision reason and data health. Its sample evidence scenarios use fictional, fixed-time readings and never replace live observations. Stations can distinguish grounds only when they are at least twice as close to one ground and the difference in distance is at least 60% of the ground separation, capped at 500 m. This conservative heuristic does not establish actual air quality at a pitch. Shared or conflicting observations fall back to other evidence.

**Verify locally.** Run `npm test` and `npm run build` to check the decision scenarios, routing, types and all four production map bundles. The default build has no cloud database dependency. The [Amplify build configuration](amplify.yml) runs tests and builds the static app. Confirm the current deployed revision and account costs in the AWS console before submission.

**AWS collector.** The deployed CloudFormation stack uses EventBridge Scheduler and Lambda to collect observations into private DynamoDB. GitHub Actions reads the snapshot through a restricted OIDC role and publishes it with a short-lived workflow token. A failed AWS read falls back to the GitHub collector. The deployed schedule runs every 30 minutes until December 19, 2026 at 18:56 UTC. The generated template defaults to disabled and a 24-hour end time. See the [collector operations guide](infra/aws/README.md) before redeploying. DynamoDB has 1 RCU and 1 WCU with no autoscaling and remains provisioned after the schedule ends, so check billing and clean up unused resources after the demo.

To override the automatic readings, enter comparable reports manually for both grounds. Only distinct stations within 5 km, at most an hour old and within 30 minutes of each other qualify. These are display heuristics, not safety thresholds. Manual reports stay in memory until the dialog closes and work even if forecasts fail.

Opening the panel requests [Open-Meteo air quality](https://open-meteo.com/en/docs/air-quality-api) (CAMS Global / CAMS ENSEMBLE) and [weather](https://open-meteo.com/en/docs) using the public campus centre. The browser caches forecasts for an hour. No device location, browser API key or paid backend is used. The hosted APIs have [noncommercial usage limits](https://open-meteo.com/en/terms).

## Choose a campus

Use the campus picker to switch maps. Each map has six connected landmarks and its own solar calculations. Only the selected campus loads. Shared links include the campus, with older links defaulting to IIT Delhi.

| Campus | Try a winter walk |
| --- | --- |
| [IIT Delhi](https://dhoop.amplify.app/) | Central Library to Lecture Hall Complex |
| [IIT Bombay](https://dhoop.amplify.app/?campus=iit-bombay) | Computer Science to Lecture Hall 3 |
| [IIT Kanpur](https://dhoop.amplify.app/?campus=iit-kanpur) | Computer Centre to Western Labs |
| [IIT Kharagpur](https://dhoop.amplify.app/?campus=iit-kharagpur) | Central Library to Mechanical Engineering |

## One walk, two very different afternoons

At **3:05 PM IST** on 19 December 2026, the model puts most of the fastest route’s shade along the approach to the Lecture Hall Complex. A path one block over gets more sun.

| From Central Library to Lecture Hall Complex | Fastest | Dhoop |
| --- | ---: | ---: |
| Distance | 222 m | 251 m |
| Walking time | 2m 51s | 3m 13s |
| Time in sunlight | 1m 36s | 3m 03s |
| Time in shade | 1m 15s | 10s |
| Share in direct sun | 56% | **95%** |

At [noon](https://dhoop.amplify.app/?from=1&to=5&budget=2&time=720), the fastest walk already gets about 90% sun. Dhoop keeps it. These are clear-sky estimates for one winter day.

### Try it in a minute

- **Set a deadline.** Switch *Extra walking* to *None*, then *+1 min*. The dashed line shows the fastest alternative. Gold and blue show sunlight and shade on the recommended path at departure.
- **Change the time.** Drag the slider or play the day. Each bar shows the sunlit share of the walk recommended at that time. *Sunniest* jumps to the highest share.
- **Inspect a spot.** In *Explore map*, tap a courtyard and watch the shadow move. Keyboard users can focus the map, pan with the arrow keys and press Enter to inspect the centre.
- **Share a walk.** The link preserves the stops, departure time and detour budget. Try [Mittal Sports Complex to Lecture Hall Complex at 2:35 PM](https://dhoop.amplify.app/?from=0&to=5&budget=2&time=875).

## What runs on AWS

Production HTML includes a Content Security Policy and a no-referrer policy. The [custom HTTP header configuration](customHttp.yml) is for Amplify Hosting. Amplify Gen 3 does not read that file, and HTML policies cannot enforce `frame-ancestors`, `X-Frame-Options` or `Permissions-Policy`. Verify actual response headers after deployment. If you enable the optional database, review its HTTPS origin before building.

[AWS Amplify Hosting](https://aws.amazon.com/amplify/) in Mumbai builds and hosts the static frontend. It runs `npm ci`, `npm test` and `npm run build`, which generates campus walking graphs and sunlight tables, type-checks the app and verifies all four map bundles. Deployment uses a manual source ZIP upload.

The air-quality collector uses **Amazon EventBridge Scheduler**, **AWS Lambda** and **Amazon DynamoDB**. The collector code is deployed in the existing Lambda and can fetch OpenAQ and Sensor.Community readings, plus CPCB PM2.5 reports when the optional `DataGovApiKey` parameter is configured. As of December 19, 2026, the CloudFormation stack update is complete, the CPCB key is blank, and the EventBridge schedule is **disabled**. Do not assume scheduled Lambda collection or CPCB coverage is active. The DynamoDB table stores rolling station history and a compressed snapshot, with provisioned capacity of 1 read unit and 1 write unit and no autoscaling.

GitHub Actions assumes a restricted, read-only AWS role through OIDC to retrieve the latest DynamoDB snapshot, then publishes validated public JSON to the `station-data` branch. This separate job runs at minutes 17 and 47 each hour. If AWS access fails or the snapshot lacks a fresh nearby report, it falls back to direct collection using configured GitHub secrets, then publishes the result. For stale or missing OpenAQ `/latest` values, the collector checks bounded 24-hour measurements for a newer timestamp. These data updates do not rebuild the site. The browser reads the public snapshot and public weather and air-quality forecasts. It needs no routing, map or AWS API calls.

A separate [GitHub check](.github/workflows/checks.yml) validates release packages on code changes to main. CloudWatch Logs keeps collector logs for three days. The collector stack is managed by CloudFormation. The DynamoDB table remains provisioned after the schedule ends, so review AWS billing and remove unused resources after the demo.

```mermaid
flowchart LR
  subgraph Build["Amplify source build"]
    A[OpenStreetMap extract] --> B[Candidate walks]
    A --> C[Building footprints]
    D[SunCalc] --> E[Projected shadows]
    C --> E
    B --> F[Sunlight by segment and time]
    E --> F
    F --> G[Tests and Vite build]
  end
  G --> H[Amplify Hosting]
  subgraph Collector["AWS station collector"]
    S[EventBridge Scheduler] --> L[Lambda collector]
    L --> T[(DynamoDB history and snapshot)]
  end
  T --> R[GitHub Actions OIDC reader]
  R --> P[station-data branch]
  P --> I[Browser app]
  H --> I
  W[Open-Meteo forecasts] --> I
  I --> J[Route and air-quality decisions]
```

### How a route earns the recommendation

1. **Find viable walks.** The [graph builder](src/core/graph.ts) joins paths at shared OpenStreetMap node IDs. Dijkstra finds the shortest walk. Yen’s algorithm supplies up to 12 loop-free candidates per pair within the maximum detour.
2. **Project each building.** [SunCalc](src/core/sun.ts) supplies the sun’s elevation and bearing. On flat ground a building of height `h` casts a shadow of length `h / tan(elevation)`. The [shadow engine](src/core/shadow.ts) sweeps each wall away from the sun, preserving concave footprints and courtyards.
3. **Measure exposure.** The [preprocessor](scripts/prepare-map.ts) samples the candidate segments on each campus at intervals of at most one metre. It stores a byte per segment for each of 85 five-minute samples and three height scenarios. The extra half-hour covers walks starting at 3:30 PM.
4. **Follow the walker.** The [scorer](src/core/routes.ts) assumes 1.3 m/s and interpolates sunlight at the expected time the walker reaches each segment’s midpoint. It minimises shaded seconds within the time limit. A detour must add sunlight and save at least 15 seconds of shade. Ties favour the quicker route.

## What could change the result?

Only 19 of 186 building footprints in the IIT Delhi study area include height or floor data. Dhoop uses mapped heights first, then three metres per floor. It tests ordinary buildings of unknown height at 6, 9 and 12 metres. For the featured walk, the same route wins in all three scenarios, while estimated sunlight ranges from **2m 16s to 3m 03s**. A warning appears when the route choice changes.

This prototype covers **six landmarks per campus** and departures from **9 AM to 3:30 PM IST** on one fixed day. It estimates building shade on flat ground. Clouds, fog, trees and temperature are outside the model. The search is limited to the candidates checked. Stops are nearby path nodes, and routes may include steps or service roads. Entrances and access have not been verified on site.

## Run locally

Use **Node.js 24** and npm. The repository includes the map extract. No AWS credentials or map keys are needed.

```sh
git clone https://github.com/RMukherjee007/Dhoop.git
cd Dhoop
npm ci
npm run dev
```

Open the local URL printed by Vite. The first run generates the map and exposure data in `src/generated/`. Later runs reuse the exposure cache until the inputs or calculation code change.

| Command | Purpose |
| --- | --- |
| `npm test` | Run 80 tests across 15 files, including a sweep of 120 directed trips × 79 departures × 3 budgets |
| `npm run check-routes` | Compare one- and three-metre sampling and find examples stable across height assumptions |
| `npm run build` | Type-check the app and build `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run release` | Test, build and package separate source and static ZIPs for Amplify |

For a source deployment, use `release/dhoop-source.zip` with build enabled, install with `npm ci`, run `npm test && npm run build`, and publish `dist`. See [amplify.yml](amplify.yml) and the [AWS upload guide](https://docs.aws.amazon.com/amplify/latest/userguide/manual-deploys.html). The prebuilt static ZIP is available as a fallback.

## Credits

Built for **[WeMakeDevs Winter Hacks 2026](https://www.wemakedevs.org/aws/winter)** with React, TypeScript, Vite, Vitest, SunCalc, Lucide and DM Sans. OpenAI Codex assisted with implementation, testing, deployment and documentation.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [data provenance](data/README.md) and [third-party notices](docs/THIRD_PARTY.md).
