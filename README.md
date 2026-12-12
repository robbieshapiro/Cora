# Cora

Feeding, diaper and milk-stash dashboard for Cora. It runs on a kitchen iPad (landscape, always on) and installs on both iPhones as a home-screen app. Everything syncs live through Supabase.

- **Stack:** Next.js (App Router) + TypeScript + Tailwind on Vercel, Supabase for Postgres, auth and realtime.
- **Logic:** `lib/schedule.ts` (next feed, top-up sessions, amount nudges) and `lib/stash.ts` (FIFO, expiration, days of supply). Both are pure functions with unit tests in `tests/`.
- **Preview without a backend:** open `/?demo` for seeded data, and `/?demo=off` to leave demo mode.

---

## 1. Supabase setup

1. Create a project at supabase.com. Free tier is fine.
2. **Run the migration.** Open SQL Editor, paste `supabase/migrations/20261212000000_init.sql`, and click Run. If you use the Supabase CLI instead, run `supabase link` and then `supabase db push`.
3. **Enable pg_cron** so expired milk gets flagged in the background. Go to Database, then Extensions, and enable `pg_cron`. Then run this once in the SQL Editor:
   ```sql
   select cron.schedule('cora-expire-milk', '*/10 * * * *', 'select public.expire_milk_batches()');
   ```
   The migration tries to do this itself. The app also hides expired milk the moment `expires_at` passes, so this job only keeps the stored status accurate.
4. **Auth settings.** Go to Authentication, then Providers, then Email:
   - Email provider on, "Confirm email" on.
   - Under Email Templates, edit **Magic Link** and add the code so it can be typed into the app:
     ```html
     <h2>Sign in to Cora</h2>
     <p>Your code: <strong>{{ .Token }}</strong></p>
     <p>Or <a href="{{ .ConfirmationURL }}">tap here</a> on a computer.</p>
     ```
     This matters because on iOS, a home-screen app doesn't share storage with Safari. Tapping the link signs in Safari, not the app. Typing the 6-digit code signs in the app itself.
5. **URL configuration.** Go to Authentication, then URL Configuration. Set Site URL to your Vercel URL and add it to Redirect URLs. Add `http://localhost:3000` too for local dev.
6. **Sessions.** Under Authentication, then Sessions, leave "Time-box user sessions" and "Inactivity timeout" off. That's what lets the iPad stay signed in indefinitely. Refresh tokens rotate automatically every time the app is open.

## 2. Environment variables

Copy `.env.example` to `.env.local`:

| Variable | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel + local | Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel + local | The anon/publishable key. Safe in the browser because RLS scopes every row to your household. |
| `SUPABASE_SERVICE_ROLE_KEY` | **local only** | Only for the import script. Never add it to Vercel or commit it. |

## 3. Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # schedule, stash and Huckleberry import tests
npm run lint       # typecheck
```

## 4. Deploy to Vercel

1. Import this repo at vercel.com/new. The framework is detected as Next.js.
2. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` under Settings, then Environment Variables, for Production and Preview.
3. Deploy, then put the production URL into Supabase's Site URL and Redirect URLs (step 1.5).

## Open mode (current setup)

Sign-in is turned off. `supabase/migrations/20261212020000_open_mode.sql` creates the one household and Cora's record, and lets anyone with the app link read and write without logging in. To bring back per-household sign-in later, drop the `*_open` policies; the magic-link flow below still works.

## 5. First sign-in and household (only if sign-in is turned back on)

1. Open the site, enter your email, and type the 6-digit code.
2. With no household yet, you'll see **Set up your household**, prefilled with Cora and Dec 6, 2026. Tap Create.
3. Open Settings (gear on the phone) and set the pediatrician's numbers: interval, max interval, target per feed, optional daily target, and her current weight.

## 6. Import Huckleberry history

```bash
npm run import:huckleberry -- ~/Downloads/huckleberry.csv --dry-run   # parse only, prints counts
npm run import:huckleberry -- ~/Downloads/huckleberry.csv             # writes to Supabase
```

- It finds the only baby in the database automatically. Pass `--baby <uuid>` if you ever have more than one.
- **Safe to re-run.** Every row gets an `import_key`, and rows already in the database are skipped. Export from Huckleberry again right before you switch over and re-run the script to fill the gap.
- Pump rows become events only. They don't create milk batches, since the real stash comes from step 7.
- Timestamps are read as America/New_York, with DST handled, and stored in UTC.

A gap in history (for example, if the export stops two days before today) makes days of supply fall back to the daily target instead of the 3-day average. The stash tile shows "(est.)" when that's happening.

## 7. Starting stash

Go to Settings, then Starting stash (or Stash, then Starting stash). Enter each bag or bottle with its oz, Fridge or Freezer, and pumped date. Expiration is computed from the pumped date. Anything already expired is added as expired so you can discard it with one tap.

## 8. Install on iPhone (yours and Paige's)

1. Open the Vercel URL in **Safari**.
2. Tap Share, then **Add to Home Screen**, then Add.
3. Open **Cora from the home screen** and sign in there with the 6-digit code. A sign-in done in Safari doesn't carry over to the home-screen app.

It runs full screen with no browser chrome, follows system dark mode, and also goes dark during night hours.

## 9. Kitchen iPad kiosk setup

1. Install it the same way (Safari, Share, Add to Home Screen). Sign in once with either of your emails. It stays signed in.
2. Optionally go to Settings in the app and rename **This device** to "Kitchen iPad" so entries show where they were logged.
3. **Settings, then Display & Brightness, then Auto-Lock: Never.** The app also requests a screen wake lock, but iOS drops it in Low Power Mode and in some versions. Auto-Lock: Never is the reliable backstop.
4. **Guided Access** keeps the iPad locked to Cora:
   - Go to Settings, then Accessibility, then Guided Access. Turn it on and set a passcode.
   - Under Display Auto-Lock, choose **Never**.
   - Open Cora and triple-click the top (or Home) button, then tap Start.
   - Triple-click and enter the passcode to exit.
5. Keep it plugged in. Turn off Low Power Mode, which disables the wake lock.
6. The iPad has two views. **Clock view** is a huge next-feed time with Log feed, Wet and Dirty buttons. **Dashboard** adds today's feeds, diapers and the stash. A labeled button in the top corner switches between them. From 9 PM to 7 AM (change it in Settings) the iPad opens to Clock view in dim amber, and by day it opens to Dashboard; a manual switch holds until night starts or ends. The layout shifts a few pixels every 3 minutes to avoid burn-in.
7. History, Stash and Settings are labeled buttons in the iPad top bar, and tabs at the bottom on the phone.

### Logging

- **Log feed now** saves one feed at the target amount with the type you used last, timestamped now. The button shows exactly what it will save. Undo is on the toast for 10 seconds.
- **Change amount or time** (Adjust on the phone) opens the full form: amount, type, and when it started (Now, 10/20/30/45 min ago, or Pick time).
- **Wet** and **Dirty** log instantly. **Details** adds color and consistency.
- **History** lists the last 3 weeks by day. Tap any entry to fix its amount or time, or delete it. Fixing a feed adjusts the milk stash to match.

## 10. Invite Paige

Go to Settings, then Household, then Invite by email, and enter her address. When she signs in with that email (step 8), she joins the household automatically and sees everything live. You can invite more caregivers the same way.

---

## How things work

**Next feed.** Feed rows within 20 minutes of a session's first row merge into one session, so a formula top-up counts once. Next feed = session start + target interval, never past the max interval. The countdown is sage while upcoming, amber for 15 minutes after the due time, then red.

**Amount nudges.** Using the last 4 bottle sessions: if she finished the target on 3 of them, the app suggests +0.25 oz. If she left more than 0.5 oz on 3 of them, it suggests −0.25 oz. Increases are capped at about 2.5 oz per lb per day (at most 32 oz/day) spread over the feeds per day. The suggestion is a banner, and nothing changes unless you tap Use. Dismissing it hides it for 4 sessions. The app doesn't track how much was offered, so "left over" means target minus what she drank.

**Stash.** Every pump becomes a batch. A breast milk feed (or the breast milk part of a Both feed) deducts first-in-first-out: thawed milk first, then fridge milk by soonest expiry. The freezer is never touched silently. If the fridge comes up short, the app asks "Thaw from freezer?" with the oldest frozen batch preselected. `remaining_ml` is maintained by a database trigger from `milk_consumption`, so two phones logging at once can't overwrite each other, and Undo restores the exact batches.

**Expiration (editable in Settings).** Fresh in fridge: 4 days. Freezer: flagged "past best" at 6 months, hard expiry at 12 months from pumping. Thawed: 24 hours from thawing, and it can't be refrozen.

**Days of supply** = usable oz (fridge + thawed + frozen, unexpired) ÷ average daily breast milk intake over the last 72 hours. It falls back to the daily target when history is short or has a gap of more than 8 hours. Green at 3+ days, amber at 1 to 3, red under 1.

**Offline.** Every write is queued in the device's local storage and applied on screen immediately, then synced in order when the connection comes back. The sync dot shows green when synced, amber while syncing or reconnecting, gray when offline, and red on an error.

## Project layout

```
app/                    pages: / (dashboard), /settings, /stash, /stash/start
components/             NextFeedCard, Tiles (Feeds, Diaper, Stash), sheets, layouts
lib/schedule.ts         next-feed + amount logic (pure, tested)
lib/stash.ts            FIFO, expiration, supply math (pure, tested)
lib/huckleberry.ts      CSV parsing (pure, tested against tests/fixtures/huckleberry.csv)
lib/store.tsx           data loading, realtime, actions, undo
lib/sync.ts             offline write queue
scripts/import-huckleberry.ts
supabase/migrations/    schema + RLS
```

Follow your pediatrician's guidance. This app only does math on the numbers you enter.
