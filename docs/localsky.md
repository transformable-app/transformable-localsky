# LocalSky

LocalSky uses the Atmosphere workshop and `workshop/us-weather/localsky-implementation-plan.md` as its product references.

## Available features

The public dashboard includes published US places, search, nearby discovery, browser favorites, reviewed camera feeds, and NWS weather.
The dashboard shows observations, hourly forecasts, day/night forecasts, and official alerts separately.
Missing weather values remain unavailable.
The interface keeps camera imagery separate from weather data.
Decorative CSS motion uses a fixed budget, respects reduced motion, and stops in background tabs.

Accounts use Payload authentication and HTTP-only cookies.
Viewers can save up to 20 ordered places, a default place, temperature units, wind units, and display preferences.
Browser favorites require an explicit merge after login.
Viewer accounts cannot open the admin panel or run maintenance jobs.
Existing users without a role retain administrative access.

The admin panel contains Locations, Cameras, Camera Candidates, and LocalSky Settings.
Account records and delivery records use separate admin groups.
Public queries show published places and approved, enabled cameras.
A camera on an unpublished place stays private.
The starter RSS collections remain hidden and restricted to administrators.
Their custom endpoints and automatic schedules are disabled.
Existing starter data remains intact.

## Local setup

1. Set `DATABASE_URL` to a MongoDB database.
2. Set `PAYLOAD_SECRET` to a unique secret.
3. Set `NEXT_PUBLIC_SERVER_URL` to the canonical origin, without a trailing slash.
4. Run `pnpm dev`.
5. Create the first administrator at `/admin`. This automatically adds the Explore US locations and videos.
6. Review the seeded Explore US locations and videos.
7. Set `NWS_USER_AGENT` to your application name and contact address.
8. After admin setup, set `LOCALSKY_SIGNUP_ENABLED=true` to open viewer registration.

Automatic setup preserves existing records and runs only during first administrator registration.
It adds the eight published Explore US places and their eight approved, enabled videos from the 2026-10-16 catalog.
These are Anchorage, Seattle, San Diego, Philadelphia, New York, Chicago, Miami, and Honolulu.
Repeat runs restore missing baseline records without duplicating videos or overwriting administrator edits.
Camera availability uses the saved catalog state; seeding does not check current playback.
For existing installations, run `pnpm payload run scripts/localsky-seed.ts` to restore missing baseline records.

## Email and ntfy alerts

The Alerts drawer tab saves place and event preferences and offers separate email and ntfy choices.
Email requires confirmation through the account address. Confirmation and unsubscribe actions require an explicit button press.
The scheduled worker reads active NWS alerts, matches forecast and county zones, records alert events, and creates independent channel deliveries.
Delivery attempts are retried with bounded exponential backoff, and alert validity and subscription state are checked before sending.
Confirmation links bind the address and email-consent revision. Ordinary preference saves do not invalidate confirmation or unsubscribe links.
Old confirmation links issued before address binding require a new confirmation email. Existing unsubscribe links can still disable email.
Workers retry incomplete recipient fan-out using unique delivery keys. Messages list only the matching places still selected when delivery runs.
Delivery claims expire after two minutes. Claims that stopped before dispatch can retry; claims that may have reached a provider become `uncertain` for administrator review.
Do not resend an uncertain delivery until you check its outcome with the provider. A successful provider request can still have an unknown result if the worker stops before recording it.
Viewers enter one full ntfy server/channel URL, such as `https://ntfy.sh/my-channel` or `https://notify.example.com/ntfy/my-channel`.
`NTFY_URL` remains the fallback server for existing topic-only records. The optional shared `NTFY_TOKEN` is sent only to channels on that configured server and base path.
Custom servers must resolve to public addresses. An administrator can use `NTFY_URL` to allow their deployment's private ntfy server. Delivery pins the validated address and does not follow redirects.
Use a private channel because anyone who knows a public channel URL can subscribe to it.

Configure `SMTP_URL` and a verified sender (`SMTP_FROM` and `SMTP_FROM_NAME`) for email. Without `SMTP_URL`, Payload rejects sends.
Enable `PAYLOAD_JOBS_AUTORUN=true` or run the Payload jobs runner continuously so scheduled ingestion and delivery tasks execute.
Email consent, confirmation links, and ntfy topics are kept separate from account password reset.
Delivery logs are internal and restricted to administrators. Provider bounce and complaint webhooks and staging acceptance checks remain deployment work.

Password recovery uses the existing SMTP adapter.
Without `SMTP_URL`, the email adapter rejects sends.
It does not create external test accounts.
Password recovery links open `/?account=reset-password&token=...` in the tabbed drawer.

Camera Candidates provides an admin review queue.
Automated YouTube discovery, quota counters, metadata refresh, and camera availability checks remain future work.
Admins must review each camera and maintain its availability state.

Morning digests, threshold emails, radar imagery, AQI, and astronomical calculations remain future work.
The dashboard links to official radar instead of showing sample imagery.
City search covers published CMS locations, not a national Census place index.
The NWS cache uses Next.js caching. Multiple server instances require a shared cache deployment.

## Validation

Run `pnpm generate:types` after schema changes.
Run `pnpm generate:importmap` after admin component changes.
Run `pnpm exec tsc --noEmit` for TypeScript validation.
Run `pnpm test:localsky` for normalization and access tests.
The access tests use a separate MongoDB database and delete it afterward.
Live camera playback, production SMTP/ntfy delivery, scheduled worker execution, and deployed cache sharing require separate validation.

The same YouTube video can be assigned to multiple locations.
Review submissions and shared cameras are unique per location and video.
Approval or rejection applies only to that location.
For an existing database, run `pnpm payload run scripts/localsky-video-location-indexes.ts` after deployment.
This replaces the global video uniqueness indexes without deleting camera records.

Public weather pages use `/` and `/<location-slug>`.
Account, alerts, location submissions, and authentication use the tabbed drawer at `/?account=<tab>`.
These drawer tabs do not have separate page routes.
Legacy `/localsky` links redirect to the corresponding root path.
Collection API and admin slugs omit the `localsky-` prefix.
Explicit database names preserve existing MongoDB records.
