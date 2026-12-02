FROM node:22-alpine AS base
RUN corepack enable

FROM base AS builder
WORKDIR /app
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml* tsconfig.base.json ./
COPY packages packages
COPY apps/rider-driver-pwa apps/rider-driver-pwa
RUN pnpm install --frozen-lockfile || pnpm install
RUN pnpm --filter @goboda/rider-driver-pwa... build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app .
EXPOSE 3001
CMD ["pnpm", "--filter", "@goboda/rider-driver-pwa", "start"]
