# LocalSky

LocalSky combines reviewed local cameras with US weather from the National Weather Service.
Open-Meteo supplies a two-hour outlook in 15-minute intervals, including precipitation and conditions.
The free hosted Open-Meteo API is for noncommercial use. For commercial deployments, set
`OPEN_METEO_API_KEY` to use its customer endpoints for forecasts and location search.
Payload CMS manages places, cameras, viewer preferences, and alert preferences.
The interface follows the Atmosphere workshop.
The embedded radar uses NOAA/NWS observations with an Iowa Environmental Mesonet backup for
the contiguous US. Playback uses available observation timestamps from the past two hours.
The basemap uses OpenStreetMap tiles; `NEXT_PUBLIC_MAP_TILE_URL` can select another OSM-derived
tile service. Radar and map services are loaded when the radar approaches the viewport.

See [LocalSky setup and implementation status](docs/localsky.md) for setup steps, available features, and remaining delivery phases.
See [the implementation plan](workshop/us-weather/localsky-implementation-plan.md) for the product requirements.

```sh
pnpm install
pnpm dev
```

The public application starts at `/`.
The admin panel starts at `/admin`.
The starter RSS records remain intact, hidden, and restricted to administrators.
Official NWS alert delivery supports confirmed email and ntfy topics when the job runner and provider settings are configured.
Automated camera discovery remains disabled.
