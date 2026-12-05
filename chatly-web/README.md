# Chatly (web): public, multi-user, Netlify + Supabase

Direct chats, groups and channels (admin-only posting, join by @handle or invite code),
photo/video sharing, an emoji picker — now built as a genuinely public web app. Anyone who
visits the deployed URL can register their own account; there's no owner machine involved
at all once it's deployed.

What I can and can't do for you here: I can't create your Supabase project or your Netlify
site (those need your own accounts), and I can't run `npm install` or test a live build in
this sandbox (no internet access here). What follows is the exact sequence to get this
live — it's about 15 minutes of clicking + copy-pasting, no coding required.

## 1. Create the Supabase project
1. Go to supabase.com → New project. Pick a name/region/password (the password is just for
   direct DB access — you won't need it day to day).
2. Once it's ready: **SQL Editor → New query**, paste in the entire contents of
   `supabase/schema.sql` from this project, and run it. This creates every table, security
   rule, and function the app needs, creates the `media` storage bucket, and turns on
   realtime for the `messages` table.
3. **Settings → API**: copy the **Project URL** and the **anon public** key. You'll need
   both in the next step.
4. Optional: **Authentication → Providers → Email** — by default Supabase requires users to
   click a confirmation link in their email before they can log in. That's fine to leave on
   (it's a reasonable free spam/abuse filter), or turn it off for the fastest possible
   onboarding while you're testing.

## 2. Configure the frontend
    cp .env.example .env
Edit `.env` and paste in your Project URL and anon key from step 1.3.

## 3. Run it locally first
    npm install
    npm run dev
Open the URL it prints (usually `http://localhost:5173`). Create an account, create a
chat, send yourself a message — confirm it all works before deploying.

## 4. Deploy to Netlify
Easiest path — connect a Git repo:
1. Push this project to a new GitHub (or GitLab) repository.
2. On netlify.com: **Add new site → Import an existing project**, pick that repo.
3. Build command and publish directory are already set via `netlify.toml`
   (`npm run build` / `dist`) — Netlify should detect them automatically.
4. Before the first deploy finishes, go to **Site configuration → Environment variables**
   and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` with the same values as your
   `.env`. (Vite reads these at *build* time, so they must be set in Netlify, not just
   your own machine.)
5. Trigger a deploy (push a commit, or "Trigger deploy" in the Netlify UI).

No-Git alternative: run `npm run build` locally, then drag the resulting `dist/` folder
onto netlify.com's "Deploys" page. You'll still need to set the two environment variables
and redeploy, since a pure drag-and-drop deploy skips the build step where `.env` would
normally be read — the Git-connected path above is the smoother option.

That's it — the URL Netlify gives you is the whole product. Send it to anyone; they
register their own account and get their own private chats, with nothing to configure and
nothing running on your computer.

## How "private per user" is actually enforced
Not just by the UI — by Postgres itself, via Row Level Security policies in
`supabase/schema.sql`. A user's query for "my chats" or "messages in this chat" can only
ever return rows where they're a listed member; that's checked by the database on every
request, not by code you'd have to trust the frontend to enforce correctly.

## Not included yet
Message captions on media, push notifications, end-to-end encryption, message edit/delete,
search, read receipts, typing indicators, an admin approval step before new signups can
chat (Supabase's email confirmation is the closest built-in equivalent — a manual
"you personally approve every account" flow like the earlier Gmail-based design would be a
further addition on top of this, not something Supabase does by default).
