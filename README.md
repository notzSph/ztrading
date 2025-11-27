# zTrading Hub

![Version](https://img.shields.io/badge/version-0.1.0-blue)
![Build Status](https://img.shields.io/badge/build-passing-brightgreen)
![Python](https://img.shields.io/badge/python-3.13.7%2B-yellow)
![Next](https://img.shields.io/badge/next.js-16.0.5%2B-cyan)
![License](https://img.shields.io/badge/License-Proprietary%2Bred)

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
  - `libs/ta_core` – technical analysis & backtesting library
  - `libs/analytics_core` – performance / risk analytics library
  - `apps/api` – FastAPI application (trades DB, analytics API)
  - `apps/frontend` – Next.js dashboard
  - `data/` – structured raw/export data for both domains

---

## Tech stack

- **Frontend:** Next.js, React, TypeScript, SCSS modules
- **Backend:** FastAPI, Uvicorn, SQLAlchemy, Alembic
- **Core logic:** Python libraries for TA and analytics
- **Storage:** PostgreSQL DB for tradelogs and datafeed

---
