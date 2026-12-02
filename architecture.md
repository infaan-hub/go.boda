# Go.boda — Modular Monolith Architecture

Go.boda ships as one Next.js application and one Vercel container service in the
`zan-go.boda` project. Customer, Admin, and rider/driver accounts remain distinct product
roles with their existing pages and visual styles.

## Public routes

| Route | App surface |
| --- | --- |
| `/` and customer pages | Customer web and PWA |
| `/admin/*` | Admin operations console |
| `/rider-driver/*` | Rider and Driver PWA |
| `/api/ops/*` | Admin API handlers |
| `/api/rider-driver/*` | Rider and driver API handlers |
| `/api/v1/*` | Versioned backend API, dispatched in-process |
| `/healthz`, `/readyz` | Health and readiness checks |

## Code layout

- `apps/monolith/src/app` — The Next.js App Router and Customer surface.
- `apps/monolith/src/roles/admin/src` — Existing Admin components, pages, and API handlers mounted under `/admin` and `/api/ops`.
- `apps/monolith/src/roles/rider-driver/src` — Rider and driver components, pages, and API handlers mounted under `/rider-driver` and `/api/rider-driver`.
- `apps/monolith/src/server/domains` — Auth, operator, geo-zone, location, pricing, dispatch, trip, payment-wallet, notification, and safety Fastify domain modules. These are loaded in-process; none starts a separate server.
- `apps/monolith/src/server/gateway` — Shared API security, rate limits, request IDs, and in-process routing.
- `packages/*` — Shared database, types, UI, i18n, events, and logging code.

## Personal data access

- Customer APIs derive identity from the verified customer session and scope trip
  history, trip details, and trip actions to that customer; client-supplied IDs
  are not used to select another account's records.
- Rider/driver APIs scope profile, notification, and trip history to the signed-in
  rider or driver. Trip counterpart details are available only for trips
  assigned to that account. Sessions are issued through username and
  password authentication; phone-only sign-in is disabled.
- Admin APIs require an admin session. Public trip tracking is limited to
  explicitly shared, expiring trip links.

## Local development

```sh
pnpm install
pnpm dev
```

The single app listens on port `3000`. Configure runtime secrets and external
provider credentials in `.env.local` using `.env.example` as a guide.

## Vercel deployment

`vercel.json` selects one container application. The root `Dockerfile.vercel`
builds and serves the complete site and API from that single deployment.
`Dockerfile.vercel` builds the workspace and runs the Next.js standalone server.
Use the Vercel project `zan-go.boda` and its domain `zan-goboda.vercel.app`.
