FROM node:24-bookworm-slim AS deps

WORKDIR /app/apps/web
COPY apps/web/package*.json ./
RUN npm ci --include=dev

FROM node:24-bookworm-slim AS build

WORKDIR /app/apps/web
COPY --from=deps /app/apps/web/node_modules ./node_modules
COPY apps/web .

ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}

RUN npm run build

FROM node:24-bookworm-slim AS runner

ENV NODE_ENV=production
WORKDIR /app/apps/web

COPY --from=build /app/apps/web/package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/apps/web/.next ./.next
COPY --from=build /app/apps/web/public ./public

EXPOSE 3000

CMD ["npm", "run", "start:prod", "--", "--hostname", "0.0.0.0"]
