# Imam Kits & Kicks (Cloudflare version)

Same store and admin as the Flask version, rebuilt to run free on Cloudflare:
a Worker (the app), D1 (products) and R2 (photos). No npm packages except `wrangler`, the deploy tool.

**Honest status:** this was tested against a local mock of D1 and R2 (30 checks: login, lockout, CSRF,
add/edit/hide/delete, image upload and serving). It has not been run on real Cloudflare yet, so expect
to fix a small thing or two on first deploy. Paste any error you get and it can be sorted out quickly.

## What you need
- A free Cloudflare account
- Node.js (current LTS) installed on your computer: https://nodejs.org

## Deploy (about 15 minutes)

Open a terminal in this folder, then:

```bash
npm install
npx wrangler login
```

1. **Create the database.** Run `npx wrangler d1 create imam-store`. Copy the `database_id` it prints into `wrangler.toml`.
2. **Create the photo bucket.** Run `npx wrangler r2 bucket create imam-store-images`.
   If it asks you to enable R2 first, do that in the Cloudflare dashboard (R2 section). R2 may ask for a payment method
   even though the free allowance (10 GB) is enough. If you are not comfortable adding a card, stop here and tell me.
3. **Create the tables.** Run `npm run db:remote`.
4. **Edit `wrangler.toml`** under `[vars]`: `STORE_NAME`, `WHATSAPP_NUMBER` (digits only, with country code, no `+`),
   `ADMIN_PATH` (a random word, your admin page becomes `/<ADMIN_PATH>/admin`) and `ADMIN_USERNAME`.
5. **Set the two secrets** (they are stored by Cloudflare, not in any file):
   ```bash
   npx wrangler secret put ADMIN_PASSWORD
   npx wrangler secret put SECRET_KEY
   ```
   `ADMIN_PASSWORD`: 10+ characters, long and private. **Login is blocked online if it is weak** (under 10 characters, or `admin123`, `password`...).
   `SECRET_KEY`: 32+ random characters. Generate one with
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
6. **Add your images.** Copy `logo.png` and `favicon.png` into the `public/` folder.
   Use a square favicon, 192x192 or bigger.
7. **Deploy:** `npx wrangler deploy`. It prints your address, like `https://imam-store.<yourname>.workers.dev`.
8. Open the store, then your admin address, add a test product with a photo, open the product page on your phone.

## Custom domain (.com.ng)

1. **Before you buy**, confirm the registrar lets you change nameservers on a `.com.ng` domain. Cloudflare needs that.
2. In the Cloudflare dashboard choose Add a domain, pick the Free plan, and it shows you two nameservers.
   Enter them at your registrar and wait until Cloudflare says the domain is Active.
3. In `wrangler.toml`, uncomment `routes` and put in your domain, then run `npx wrangler deploy` again.

## Faster images (do this once you have the domain)

Every photo that goes through the Worker counts as one of the free plan's 100,000 requests a day. A page with 24 products is
25 requests. That is plenty at the start. When the shop grows:

1. In the Cloudflare dashboard open R2, your bucket, Settings, Custom Domains, and connect `img.yourstore.com.ng`.
2. Set `IMAGE_BASE_URL = "https://img.yourstore.com.ng"` in `wrangler.toml` and deploy again.

Photos then load straight from Cloudflare's cache and stop counting against the Worker limit. Existing photos keep working.

## Try it on your computer first

```bash
copy .dev.vars.example .dev.vars      # Mac/Linux: cp .dev.vars.example .dev.vars
npm run db:local
npm run dev
```
Store: http://localhost:8787/  Admin: http://localhost:8787/&lt;ADMIN_PATH&gt;/admin

## How it differs from the Flask version
- **Photos are shrunk in your browser** (to 1200 px WebP) before upload, because Workers have no image library.
  Pick photos up to 25 MB; the upload is small. If a browser cannot shrink a photo, the server accepts it only if it is under 8 MB.
- **The password is never stored in the database.** It is a Cloudflare secret, compared in constant time.
- **Logins last 24 hours**, then you sign in again. Changing `SECRET_KEY` signs everyone out.
- **The 5-wrong-passwords lockout** (10 minutes, per visitor) is kept in D1, so it survives restarts and works across servers.
- Public pages are cached for 60 seconds, so an edit can take up to a minute to show on the store.

## Backups
Your products are in D1 and photos in R2. Download the database weekly:
```bash
npx wrangler d1 export imam-store --remote --output=backup.sql
```
Keep the original photos on your phone or computer. If you need a bulk photo backup, say so and I will add a script.

## Moving products over from the Flask version
There is no automatic import. Re-add the products in the admin, or ask and a one-time import script can be written.

## Project layout
```
src/index.js     routes, database, R2 photos, admin
src/views.js     all HTML pages
src/auth.js      signed sessions and constant-time compare
public/          css, logo.png, favicon.png (served free by Cloudflare)
schema.sql       database tables
wrangler.toml    settings and bindings
```
