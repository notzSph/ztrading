# zTrading Hub

![Version](https://img.shields.io/badge/version-0.1.0-blue)
![Build Status](https://img.shields.io/badge/build-passing-brightgreen)
![Python](https://img.shields.io/badge/python-3.13%2B-yellow)
![Next](https://img.shields.io/badge/next.js-16.2.9-cyan)
![License](https://img.shields.io/badge/License-MIT-lightgrey)

## Description
`zTrading Hub` is an all-in-one trading research and analytics platform.

It combines:

- **Technical analysis & backtesting** (Python)
- **Trading journal & performance analytics** (Python)
- **Single web dashboard** built with **Next.js** on top of a **FastAPI** backend

All the trading logic (TA and performance) lives in reusable Python libraries, and the UI is a single dashboard where you can run studies, inspect trades, and monitor performance.

---

## Features

- **Technical analysis**
  - Indicator computation and time series utilities
  - Pattern / model scripts (PO3, reversals, sequences, etc.)
  - Backtesting helpers and data utilities

- **Performance & risk analytics**
  - Trade importing + derived performance datasets
  - Returns, drawdowns, benchmarks and risk metrics
  - Equity curve, distribution and calendar-style analytics

- **All-In-One dashboard**
  - Next.js app for TA views, trade logs and performance views
  - Shared design system (charts, stats tiles, filters, layouts)
  - Talks to a single FastAPI backend

- **Modular architecture**
  - `apps/api` – FastAPI application (trades DB, analytics API)
  - `apps/web` – Next.js dashboard
  - `infra` – Docker Compose deployment wiring

---

## Tech stack

- **Frontend:** Next.js, React, TypeScript, SCSS modules
- **Backend:** FastAPI, Uvicorn, SQLAlchemy, Alembic
- **Core logic:** Python libraries for TA and analytics
- **Storage:** PostgreSQL DB for tradelogs and datafeed

---

## Local Gates

Frontend:

```bash
cd apps/web
npm ci --include=dev
npm run lint
NEXT_PUBLIC_API_URL=http://localhost:8000 npm run build
```

Backend:

```bash
python3 -m compileall apps/api/app
```

## Docker Deploy

Create an environment file from the example and edit the secrets / public URLs:

```bash
cp .env.example .env
```

Run the stack:

```bash
docker compose --env-file .env -f infra/docker-compose.yml up -d --build
```

For local development with live API and web reloads, use the separate dev stack:

```bash
docker compose --env-file .env -f infra/docker-compose.dev.yml up --build
```

The dev stack uses separate database and upload volumes and binds the services to
`127.0.0.1:8001` (API), `127.0.0.1:3001` (web), and `127.0.0.1:55433` (Postgres).
Source changes under `apps/api` and `apps/web` are mounted into the containers.

The compose stack includes:

- `db` - PostgreSQL 16 with a named volume
- `api` - FastAPI, runs Alembic migrations before starting Uvicorn
- `web` - Next.js production server

Default binds are local-only:

- API: `127.0.0.1:8000`
- Web: `127.0.0.1:3000`
- Postgres: `127.0.0.1:55432`

For HTTPS deployments, set:

```bash
COOKIE_SECURE=true
CORS_ORIGINS=https://your-web-origin.example
NEXT_PUBLIC_API_URL=https://your-api-origin.example
```
