# Weather widgets

The public builder is at `/widgets`. Widgets support any US location found through city or ZIP code search and cached National Weather Service data.
Accounts, API keys, and browser storage are not required.

## Enable or disable widgets

Widgets are disabled by default. In **LocalSky Settings**, select **Enable weather widgets** and save to enable them.
An unset `LOCALSKY_WIDGETS_ENABLED` variable allows the admin setting to control availability.
Set `LOCALSKY_WIDGETS_ENABLED=false` and restart the server to force widgets off for a deployment.
Remove that override or set it to `true` and restart to restore admin control.
A missing admin setting keeps widgets disabled.

When disabled, `/widgets`, `/embed/weather/[slug]`, and `/api/localsky/widget-weather` return 404.
The dashboard hides widget links on the next page load. Existing embeds stop refreshing; their last display can remain visible until reloaded.
Widget API responses use `Cache-Control: no-store` so subsequent requests check the current setting.

## Install a widget

1. Open `/widgets` on your LocalSky site.
2. Search for a US city or ZIP code, or select a listed location. Choose the layout, appearance, and units.
3. Select **Copy embed code**.
4. Paste the code into an HTML block on your website.

The iframe fills its container. The minimum supported width is 240 px.
The generated heights are 220 px for Compact, 460 px for Card, 700 px for Forecast, and 720 px for Live stream.
Long place names or weather descriptions can require vertical scrolling at narrow widths.

The builder URL preserves the selected settings. The preview uses the same route as the installed widget.
Existing embeds retain their settings when you change the builder.

## Live stream mode

Select **Live stream** in the layout controls to embed camera video with weather below it.
This layout uses `layout=stream` in the builder and embed URLs.
The widget uses the location's highest-priority approved, enabled camera, excluding feeds marked offline, ended, or unavailable.
Camera availability can change at the provider.
Searched locations have no assigned camera. Published locations can also have no available camera.
The widget shows an unavailable message and keeps the weather visible for these locations.

Streams start muted and retain YouTube controls, camera attribution, and a source link.
The generated iframe permits autoplay, picture-in-picture, and fullscreen.
The video iframe sends the LocalSky origin as its referrer for provider identification.
If the host website restricts nested frames, permit `https://www.youtube-nocookie.com` in its frame policy.
Camera imagery and NWS weather readings come from separate sources.

## Data and refresh

The embed route is `/embed/weather/[slug]`.
The refresh endpoint is `/api/localsky/widget-weather?location=[slug]`.
Supported settings are `layout`, `theme`, `units`, and `wind`.
Invalid settings use defaults: `card`, `light`, `F`, and `mph`.

Searched locations use a `geonames-[id]` URL. The server resolves the public provider ID and verifies US weather coverage.
No account, submission, or approval is required. Saved builder URLs preserve searched locations.
Existing location slugs still require `status: published`. Widgets do not use account cookies or personal location access.
The public response contains weather and basic location details. It excludes submission records and personal relationships.
Live stream refresh requests include `layout=stream` and return the selected camera's name, video ID, and attribution.
Camera approvals and availability are checked again during refresh.

Widgets refresh every five minutes while the document is visible.
Failed requests retain the previous display and increase the retry interval, up to 30 minutes.
Older data and unavailable readings have explicit labels. Forecast values are labeled when observations are unavailable.
Expired alerts disappear. A failed alert request does not produce a "No active weather alerts" message.

## Deployment

1. Set `NEXT_PUBLIC_SERVER_URL` to the public HTTPS origin.
2. Check the response headers for `/embed/weather/[slug]` through the deployed proxy.
3. Remove proxy-level `X-Frame-Options: DENY` or `SAMEORIGIN` from this route.
4. Permit external HTTPS parents in the route's CSP `frame-ancestors` directive.
5. If the host website restricts `frame-src`, add the LocalSky origin to that directive.
6. Test an iframe on a separate website origin.

The Next.js embed header permits HTTP and HTTPS parents, including local development hosts.
Keep embedding exceptions scoped to the embed route.
Some website builders restrict iframe HTML or require a plan that supports custom code.

## Validation

Run `pnpm exec tsc --noEmit` and `pnpm exec vitest run tests/int/widgets.int.spec.ts tests/int/widget-refresh.int.spec.ts`.
Check narrow containers, theme changes, units, multiple embeds, and missing weather data in a browser.
Local checks do not establish that production proxy headers permit embedding.
