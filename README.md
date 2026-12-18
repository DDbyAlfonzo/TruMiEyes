# TruMiEyes Galleries

Private photo proofing for TruMiEyes clients — a picdrop-style PWA where clients open their gallery with a link + code, heart and label photos, leave notes, and send their photo-book selection to the studio.

## Tech stack
- Next.js 15 (pages router) · TypeScript · Tailwind CSS
- Prisma ORM · PostgreSQL
- NextAuth (studio email/password + client gallery link/code)
- Cloudinary (gallery photos and renditions)
- Cloudflare R2 (full-size originals, optional)
- Firebase App Hosting

## Reminders
`/api/cron/reminders` runs every morning (see `vercel.json`). It reminds clients 3 days before a selection is due and on the last day, and a week before a gallery closes. Each one is recorded before it goes out, so it can't be sent twice. Optionally set `CRON_SECRET` in hosting so only Vercel can call it.

## What clients get
- **Collections**: name a group of photos, download it, or share just those photos at `/c/<slug>` with no code.
- **Album check** at `/projects/<id>/album`: notes per page, then approve or ask for changes.
- **Link + 6-digit code access** at `/g/<slug>` — no account or password. Five wrong codes pause the link for 15 minutes.
- **Light, photo-first gallery** with a sticky filter bar (All · Favourites · Labelled · Comments) and photo-book progress.
- **Proofing lightbox**: favourite, colour labels (Must print · Retouch · Black & white), notes per photo, downloads, keyboard shortcuts (← → F 1–3 Esc) and swipe.
- **Review & send**: choose a book layout, add notes, send to the studio (selection locks until the studio reopens it).
- **Installable PWA**: home-screen install, offline fallback page, viewed photos cached on the device (cleared on sign-out).

## What the studio gets
- Admin dashboard: projects, uploads, layouts, users, status and change requests.
- **Client link card** on each project: create/rotate the link + code (shown once) and copy a ready-to-send message.
- Client labels shown next to their favourites.
- **Photo limit** per gallery, checked on the server. Leave it empty for no limit.
- **Replies** to comments on a photo, shown to the client under their note.
- **Notification centre** (bell) for the studio and clients. Email copies are sent too once the `SMTP_*` variables are set; each person can turn them off.
- **Edit and delete** galleries and users. Deleting a gallery removes its photos from Cloudinary.
- Sign-in pauses for 15 minutes after 5 wrong passwords from one place (30 for an account overall).
- `/privacy` explains what is stored. Set `NEXT_PUBLIC_STUDIO_EMAIL` so it shows a contact address.

## Setting up a gallery

**New gallery** asks for a name and, if you like, the shoot's date, type and location. The gallery's own page then walks through photos, cover, rules, and finally the client and link. A draft can stay without a client. Once the client has been chosen and the gallery shared, it can't move to someone else.

## More than one admin

Admins can choose **Switch account** in their account menu and sign in to another admin account. After that they can move between the two without a password, on that browser only. It lasts a week, and ends when they sign out or when an account's password changes. Clients never see it.

## Automatic sign-out

Admins are signed out after an hour without activity, with a warning 2 minutes before, and need their password at least once a week. Uploading counts as activity. The limits are in `lib/idle.ts` and the server enforces them. Clients stay signed in for up to 30 days.

## Full-size originals

With the four `R2_*` variables set, uploads can be up to 60 MB. The browser sends the untouched file to a private R2 bucket and a smaller copy to Cloudinary. Clients download the original. Without the variables, photos are limited to 10 MB and only Cloudinary is used.

The bucket needs this CORS policy (the bucket's settings, under CORS policy), with your own address:

```json
[
  {
    "AllowedOrigins": ["https://tru-mi-eyes.vercel.app"],
    "AllowedMethods": ["GET", "PUT"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 3600
  }
]
```

Keep the bucket private: no public access and no `r2.dev` address. Use a separate bucket for any other copy of the app.

## Removing photos after delivery

Once a gallery is marked **Delivered** and the client has saved every photo, the daily job (`/api/cron/reminders`) deletes its files 7 days later. Open requests and unapproved albums hold it back. The studio can change the date, keep the photos or remove them straight away. Picks, comments and activity stay.

## Brand
Colours from the Tru Mi Eyes logo sheet: red `#D22027`, ink `#231F20`, charcoal `#393536`. The logo's Avenir Next is licensed, so the UI uses **Nunito Sans** as the closest open alternative. Logo SVGs live in `public/brand/`; app icons use the TME bar mark.

## Local setup
1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in.
3. `npm run db:migrate` then `npm run db:seed`
4. `npm run dev`

Seed accounts: `admin@trumieyes.com` / `admin123` and `client@trumieyes.com` / `client123` (local only).

## Deploying to Firebase App Hosting
1. Create a Postgres database (e.g. Neon or Supabase) and a Cloudinary account.
2. In the Firebase console (project `trumieyesapp`), create an **App Hosting backend** connected to this GitHub repo, live branch `main`.
3. Create the secrets referenced in `apphosting.yaml`:
   ```bash
   firebase apphosting:secrets:set trumieyes-database-url
   firebase apphosting:secrets:set trumieyes-nextauth-secret        # openssl rand -base64 32
   firebase apphosting:secrets:set trumieyes-admin-temp-password
   firebase apphosting:secrets:set trumieyes-admin-invite-token
   firebase apphosting:secrets:set trumieyes-cloudinary-cloud-name
   firebase apphosting:secrets:set trumieyes-cloudinary-api-key
   firebase apphosting:secrets:set trumieyes-cloudinary-api-secret
   firebase apphosting:secrets:set trumieyes-smtp-host
   firebase apphosting:secrets:set trumieyes-smtp-user
   firebase apphosting:secrets:set trumieyes-smtp-pass
   ```
   Then grant the backend access: `firebase apphosting:secrets:grantaccess <secret> --backend <backend-id>`.
4. Check the plain values in `apphosting.yaml` (`NEXTAUTH_URL`, `PRODUCTION_ADMIN_EMAIL`, `NEXT_PUBLIC_STUDIO_CONTACT_NAME`).
5. Push to `main`. The build runs migrations, makes sure the studio admin exists, then builds Next.js.
6. Add the custom domain (e.g. `app.trumieyes.co.za`) under App Hosting → Settings → Domains and add the DNS records it shows at the domain host.

## Scripts
- `npm run dev` – dev server
- `npm test` – workflow + gallery-access rule tests
- `npm run verify:ci` – tests + production build (CI)
- `npm run build:apphosting` – production build used by Firebase App Hosting
- `npm run db:migrate` / `npm run db:seed`

## Project structure
- `pages/` – routes (`/g/[slug]` access, `/client`, `/projects/[id]`, `/admin/*`)
- `pages/api/` – auth, favourites, labels, comments, selections, admin APIs
- `components/gallery/` – client gallery UI (header, toolbar, tiles, lightbox, review sheet, code input)
- `lib/` – auth rules, gallery access, storage, labels, PWA helpers
- `public/sw.js` – service worker · `public/brand/` – logo assets
- `prisma/` – schema, migrations, seed
