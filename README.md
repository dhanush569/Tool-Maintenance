# Tool Store – Master → Active store → Shop floor

A tool maintenance app for a production store. It runs on free tiers: **Vercel** hosts the app and **Supabase** provides the database and the email and Google login.

```
Supplier ──purchase──▶ 01 MASTER STORAGE ──token / transfer──▶ 02 ACTIVE STORE ──issue──▶ 03 SHOP FLOOR
                                                                   ▲                          │
                                                                   └──── return / exchange ───┘   damaged → scrap
```

## What it does

| Area | Features |
|---|---|
| **Two tool classes** | **Inserts** are lent out. When one is damaged, it is exchanged for a new one and the operator keeps working. **Drills / taps / cutters** are used and returned. Damaged ones are scrapped, and if stock is then low a note goes to the master. |
| **Master storage** | The master adds tools, receives purchases (with PO no.), sends stock to the Active store and corrects stock after a physical count. |
| **Active store** | Issues tools to an employee, machine or job. Shows ready stock, pieces on the shop floor and master stock. |
| **Shop floor** | Lists every tool in use. *Exchange damaged* scraps the damaged pieces and issues new ones. *Return* puts good pieces back in stock and sends damaged pieces to scrap. |
| **Tokens** | When the Active store runs low, the storekeeper raises a token (TK-0001…). The master dispatches it (stock moves from Master to Active), the store marks it received, and the master closes it. The master can also reject a token. |
| **Warnings** | A red or amber banner on every page shows tools that are empty or low in the Active store and tools running out in Master. The dashboard lists them with a *Request token* button. Automatic notes for the master are created when stock drops to its minimum, including after damage. |
| **History** | Every movement is logged: purchase, transfer, issue, return, damage, exchange and adjustment. It can be exported to CSV. |
| **Login** | Email/password and Google. The **first user to sign up becomes Master**. Everyone after that waits as *Pending* until the master gives them a role: Storekeeper, Viewer or Master. |

All stock changes go through database functions that check the user's role and record a history entry. Quantities cannot be edited directly from the browser.

---

## Setup (about 15 minutes, all free)

### 1. Create the Supabase project
1. Sign up at <https://supabase.com> → **New project** (Free plan). Pick the region closest to you, e.g. *Mumbai (ap-south-1)*.
2. Open **SQL Editor → New query**. Paste the whole of `supabase/schema.sql` and click **Run**.
3. Go to **Project Settings → API** (or click **Connect**) and copy:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` public key (or the *publishable* key) → `NEXT_PUBLIC_SUPABASE_ANON_KEY`

### 2. Put the code on GitHub and deploy to Vercel
1. Create a new GitHub repository and push this folder to it.
2. At <https://vercel.com> → **Add New → Project** → import the repository. The framework is detected as Next.js.
3. Under **Environment Variables**, add the two values from step 1.3 → **Deploy**.
4. Note your URL, e.g. `https://tool-store-xyz.vercel.app`.

### 3. Tell Supabase your site URL
Supabase → **Authentication → URL Configuration**:
- **Site URL**: `https://tool-store-xyz.vercel.app`
- **Redirect URLs**: add `https://tool-store-xyz.vercel.app/**` (and `http://localhost:3000/**` for local testing)

### 4. Turn on Google login
1. Go to <https://console.cloud.google.com> → create a project. Then **APIs & Services → OAuth consent screen**: choose External, fill in the app name and email, and **Publish** it.
2. **Credentials → Create credentials → OAuth client ID → Web application**.
   - **Authorized redirect URI**: `https://YOUR-PROJECT.supabase.co/auth/v1/callback`. The exact value is shown in Supabase → Authentication → Providers → Google.
3. Copy the Client ID and Client Secret into Supabase → **Authentication → Providers → Google** → enable → Save.

### 5. First login
Open your Vercel URL and sign up (with Google or email). **That first account is the Master.** Then:
1. **Master Storage → Add tool**. Choose type *Insert* for inserts, or Drill / Tap / Cutter / End mill… for returnable tools. Set the minimum levels and the opening stock.
2. **Send → Active** to stock the Active store.
3. Ask your storekeepers to sign up, then give them the *Storekeeper* role under **Users**.

> **Email sign-up tip:** Supabase's free plan sends only a few confirmation emails per hour. For a small team, Google login avoids this. You can also turn off *Confirm email* under Authentication → Providers → Email if everyone is internal.

---

## Run locally
```bash
cp .env.example .env.local     # fill in the two values
npm install
npm run dev                    # http://localhost:3000
```

## Free-tier notes
- **Vercel Hobby** is free for personal and non-commercial use. If the app is used commercially, Vercel's terms ask for the Pro plan. Netlify and Cloudflare Pages also host Next.js for free.
- **Supabase Free** pauses a project after about 1 week with no activity. Opening the dashboard and clicking *Restore* brings it back. Daily use keeps it awake.
- Free limits (500 MB database, 50k monthly users) are far more than a tool store needs.

## Project layout
```
supabase/schema.sql      tables, security rules and all stock functions – run once
app/page.js              dashboard (3 levels, warnings, notes, open tokens)
app/master/              01 Master storage
app/active/              02 Active store (issue, request token)
app/shopfloor/           03 Shop floor (exchange / return)
app/tokens/              token workflow
app/history/             movement log + CSV export
app/users/               role management (master only)
app/login/               email + Google login
components/              layout, warning banner, shared UI
```

## Changing behaviour
- **Minimum levels** are set per tool (Master Storage → Edit).
- **Roles**: `master`, `storekeeper`, `viewer`, `pending`. They are checked inside each SQL function (`_require(...)`).
- To add a field (for example a rack/bin location), add the column in Supabase. Then add it to the `grant insert/update (...)` lists at the end of `schema.sql`, and to `toolFields` in `app/master/page.js`.
