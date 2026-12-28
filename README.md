# Adashe Tracker

A record-keeping app for rotating community savings groups (adashe / esusu / ajo).
The app never moves money — members still pay each other directly (cash, bank
transfer, etc). It only tracks who's in the group, who's paid this cycle, and
whose turn is next.

## Features (v1)

- Create a group (contribution amount, frequency, payout order)
- Join a group via invite code
- Phone-number verified sign-in (OTP)
- Live cycle dashboard — who's reported paid, who's been confirmed
- Self-report + collector-confirmation payment model, with admin dispute resolution
- History of past cycles
- Works offline — actions queue locally and sync once back online
- Installable as a PWA (home-screen app, works offline)

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Environment variables

Copy `.env.example` to `.env` and fill in your Supabase project's URL and anon key
(Supabase Dashboard → Project Settings → API):

```bash
cp .env.example .env
```

### 3. Database

Open your Supabase project → SQL Editor → New query, paste the contents of
`supabase/schema.sql`, and run it. This creates all tables, Row Level Security
policies, and enables realtime on the tables the dashboard subscribes to.

### 4. Enable phone (OTP) auth

Supabase Dashboard → Authentication → Providers → Phone → enable it, and connect
an SMS provider (Twilio, MessageBird, or Vonage — Twilio is the most common
starting point). Without this, OTP codes won't actually send.

### 5. Run locally

```bash
npm run dev
```

### 6. Deploy

Push to GitHub, then import the repo in Vercel. Framework preset: Vite. Add the
same two environment variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`)
in Vercel's Project Settings → Environment Variables — never commit `.env`.

## Project structure

```
src/
  lib/
    supabaseClient.js   Supabase client init
    auth.js             phone OTP sign-in helpers
    groups.js           all group/cycle/payment data access
    offlineQueue.js     localStorage queue for offline actions
  context/
    AuthContext.jsx     session + profile state
  pages/
    Login.jsx
    Home.jsx            list of your groups
    CreateGroup.jsx
    JoinGroup.jsx
    GroupDashboard.jsx  current cycle, members, history
supabase/
  schema.sql            tables + RLS policies (run once in Supabase)
```

## Not in v1 (planned for a paid tier later)

- SMS payment reminders
- Multi-group management dashboard for organizers
- Organization/cooperative licensing
