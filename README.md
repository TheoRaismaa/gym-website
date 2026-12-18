# Ironlog

A personal gym tracker for one person and a few friends. It works on phone and computer, offline too, and everyone sees only their own data.

- **Log** sets with last time's numbers filled in, a rest timer and suggestions for when to add weight
- **Plan** routines in a rotation that doesn't care which day you train
- **See** which muscles you trained and which you missed, your records, charts, calendar and body measurements

The name is set in one place: `APP_NAME` in `src/config.ts`.

## How it works

| Part | What it does |
| --- | --- |
| React app in `src/` | Everything you see. GitHub Pages hosts it. |
| Database on the device | Every change is saved here first, so logging never waits for a connection. |
| Supabase | Accounts, and a copy of the data that syncs between devices. |

Privacy is enforced by the database: row-level security only lets an account read and write its own rows. The project URL and the *publishable* key are visible in the website by design. A *secret* key (`sb_secret_...`) must never be in this project.

Records, charts, muscle maps and streaks are calculated from the logged sets and never stored, so correcting a set corrects everything.

## Set up your own copy

1. Create a free project at [supabase.com](https://supabase.com/dashboard).
2. Open **SQL Editor** and run every file in `supabase/migrations`, oldest first.
3. Under **Authentication > Sign In / Providers**, keep **Allow new users to sign up** on and turn **Confirm email** off. The database itself refuses anyone without an invite code.
4. Copy `.env.example` to `.env.local` and fill in the project URL (`https://....supabase.co`) and the publishable key.
5. With [Node.js](https://nodejs.org) 26 installed, run `npm ci` and then `npm run dev`.

## Publish

The repository must be public for free GitHub Pages.

1. In the repository, open **Settings > Secrets and variables > Actions > Variables** and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
2. Under **Settings > Pages**, choose **GitHub Actions** as the source.
3. Push to `main`. The tests run first, and the site is only updated if they pass.

People who have the app open get an **Update now** button, but never during a workout.

If a change adds a file to `supabase/migrations`, run that file in the SQL Editor **before** you push.

## Invite a friend

Run this in the Supabase SQL Editor, with their name:

```sql
select private.create_invite('Anna');
```

Send them the code and the address of the site. A code works once, for 14 days, and can't be shown again.

On an iPhone they should first open the site in Safari, use **Share > Add to Home Screen**, and create the account in the installed app. The installed app and Safari don't share a login.

## Forgotten password

Run this, send the person the temporary password, and ask them to change it under **Settings**:

```sql
select private.reset_password('their@email.address');
```

## Backups

The free Supabase plan has no automatic backups.

- **Each person:** **Settings > Everything (JSON)** saves all their data. The CSV files open in Excel. Once a month is a good habit.
- The app can't import these files yet. They keep the data safe and readable, but putting it back is manual work.
- Don't put exports in this repository. It is public.

## Free plan limits

- Supabase pauses a project after about a week with little activity and emails the owner first. Restore it from the dashboard. Logging keeps working on the device in the meantime and syncs afterwards.
- A locked iPhone can't show the rest timer's alert. The screen stays on while a workout is open.
- Videos need a connection.

## Tests

```sh
npm test            # suggestions, records, muscle sets, streaks, export and sync
npm run typecheck
npm run test:e2e    # a whole offline workout in three browsers
```

Two kinds need a separate **test** project, never the real one, because they create accounts:

- The privacy tests in `npm test` are skipped unless `TEST_SUPABASE_URL`, `TEST_SUPABASE_KEY` and `TEST_INVITES` (two unused codes, separated by a comma) are set.
- `npm run test:e2e` needs a build that is connected to the test project. Set `E2E_URL` to its address and `E2E_INVITES` to three unused codes.

## Credits

Body drawings are adapted from [MuscleMap](https://github.com/melihcolpan/MuscleMap) by Melih Çolpan and [MuscleMapJS](https://github.com/abdofallah/musclemapjs) by Abdofallah, both MIT licensed. See `public/licenses.txt`. The font is [Archivo](https://github.com/Omnibus-Type/Archivo), under the SIL Open Font License.
