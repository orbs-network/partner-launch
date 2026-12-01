# Extracted dependencies

These source snapshots were extracted from perpetual-hub commit `ddc363e0adc587490efc9a542cbb1e8ef1404b09` on 2026-11-23 so this project installs and builds independently.

- `partner-analytics`: only the read service, authorization checks, cache, query/metric definitions and formatting/CSV utilities used by this portal. The analytics application and Next.js are not dependencies.

The portal resolves enabled lanes from the live partner registry. Future authorization or metric updates must be reviewed and synchronized deliberately with the upstream project. This app must never import files outside its own checkout.

Partner-admin grant checks also require the trusted deployed origin. `server/analytics-origins.ts` mirrors origins from the standalone analytics registry and must be updated when a partner is added or its grant origin changes. Client-supplied origins are not used.
