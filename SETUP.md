# Presales Skills Hub — Replit Setup Guide

## What you need (5 minutes)

1. A free **Replit** account → replit.com
2. A free **Resend** account → resend.com (for sending magic link emails)

---

## Step 1 — Get your Resend API key

1. Go to **resend.com** and sign up (free)
2. In the dashboard, click **API Keys → Create API Key**
3. Copy the key (starts with `re_...`)

> **Note:** On Resend's free tier you can send from `onboarding@resend.dev` — no domain setup needed to get started. When you're ready, you can add your own domain.

---

## Step 2 — Create a Replit project

1. Go to **replit.com** and click **+ Create Repl**
2. Choose **"Import from GitHub"** or **"Upload folder"**
   - If uploading: drag the entire `presales-hub-server` folder
   - If using GitHub: push the folder to a repo first, then import
3. Replit will detect it's a Node.js project automatically

---

## Step 3 — Set environment variables

In your Replit project, click the **🔒 Secrets** tab (padlock icon in the sidebar) and add:

| Key | Value | Description |
|-----|-------|-------------|
| `RESEND_API_KEY` | `re_xxxxxxxxxxxx` | Your Resend API key |
| `FROM_EMAIL` | `onboarding@resend.dev` | Sender address (use this for testing, or your own domain later) |
| `ADMIN_EMAIL` | `you@zendesk.com` | **Your** email — gives you admin powers (delete profiles, export CSV, see analytics) |
| `BASE_URL` | `https://your-repl-name.repl.co` | The public URL Replit gives your project (find it after first run) |
| `SESSION_SECRET` | any random string | e.g. `zendesk-presales-hub-2024` |

---

## Step 4 — Run it

1. Click the **▶ Run** button in Replit
2. Replit will install dependencies and start the server
3. Your app will appear in the preview panel with a URL like `https://presales-hub.yourname.repl.co`
4. Copy that URL and set it as `BASE_URL` in your secrets (then restart)

---

## Step 5 — Test it

1. Open the URL in your browser → you'll see the login page
2. Enter **your** email (the one you set as `ADMIN_EMAIL`) → click **Send me a magic link**
3. Check your inbox → click the link → you land on the profile form
4. Fill out your profile → click **Save** → you're on the wall!

---

## Sharing with your team

Send your team the Replit URL with a short note like:

> *"Hey team! I've built a Presales Skills Hub so we can learn from each other.
> Open the link, enter your work email, and you'll get a magic login link.
> Takes 2 minutes to fill out — I'd love to get everyone on by Friday!"*

---

## Admin features (your email only)

As the admin you get:
- **⬇ Export CSV** button — downloads all profiles as a spreadsheet for analysis
- **Analytics bar** — shows top skills and learning goals across the team
- **🗑 Remove** button — delete any profile from the wall

---

## When you're ready to connect Okta

Supabase supports Okta SAML SSO natively. When you're ready:
1. Migrate the data (export CSV → import to Supabase)
2. Enable Supabase Auth with Okta as the SAML provider
3. The rest of the app stays the same

Or ping me (Claudette 😄) and we'll do the migration together.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| "Email service not configured" | Check `RESEND_API_KEY` is set correctly in Secrets |
| Magic link doesn't work | Make sure `BASE_URL` matches your Replit URL exactly (no trailing slash) |
| App crashes on start | Check the Console tab — usually a missing env variable |
| Profiles disappear on restart | Normal on free Replit tier (no persistent disk). Upgrade to Replit Core, or switch to Supabase/Railway for persistence |

### ⚠️ Important note on free Replit

Free Replit repls **sleep when idle** and lose their SQLite file on restart. For a permanent team wall:
- **Upgrade to Replit Core** ($20/mo) — enables persistent storage
- Or deploy to **Railway.app** (free tier with persistent Postgres) using the same code

---

*Built with ❤️ by Claudette for Andrea's global presales team*
