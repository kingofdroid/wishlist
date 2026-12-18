# Family wishlist

Shared gift lists for Amanda, Robin, Max, Scott and Hugo. No accounts: one family password, pick your name.

- Home: countdown to Christmas and every birthday, plus "gifts you are giving".
- Each person keeps a perpetual wishlist. Others reserve items; the owner never sees reservations.
- Surprise gifts: anyone can add an idea to someone else's list that the recipient never sees.
- Gift finder: Claude reads the list and searches the web for ideas (needs an Anthropic API key).
- Amazon import: paste a shared Amazon wishlist link; items import and re-sync every 5 days (daily cron checks age). Items Amazon reports as purchased are tagged "Bought on Amazon" for everyone except the owner.

Birthdays are fixed in `lib/family.ts` and `public/app.js` (same list in both). Edit there to change one.

The privacy rules are enforced on the server (`lib/state.ts`): a person's own surprises and reservations are never sent to their browser.

## Deploy on Vercel (about 10 minutes)

1. Push this folder to a GitHub repo.
2. In Vercel: **Add New > Project**, import the repo, keep the defaults (framework "Other"), deploy.
3. In the project: **Storage > Create Database > Neon (Postgres)**, free plan. Vercel sets `DATABASE_URL` for you. Tables are created on first request.
4. **Settings > Environment Variables**, add:
   - `FAMILY_PASSWORD` : the password the family will type
   - `ANTHROPIC_API_KEY` : from console.anthropic.com (gift finder only; the rest works without it)
   - `CRON_SECRET` : any long random string; Vercel uses it to authenticate the daily Amazon refresh
5. **Deployments > Redeploy** so the new variables apply. Share the URL and the password.

## Run locally

```
npm install
FAMILY_PASSWORD=family npm run dev     # http://localhost:3000, in-memory database
```

Add `ANTHROPIC_API_KEY=...` to try the gift finder locally. Copy `.env.example` to `.env` if you prefer a file.

## Amazon import, honestly

Amazon has no wishlist API. The import fetches the public list page and parses it (`lib/amazon.ts`). The list must be shared as "anyone with the link". Amazon sometimes answers cloud servers with a robot check; the app then keeps the last good import, records the error on the owner's My list card, and the daily job retries. If Amazon changes its page markup the parser will need a tweak: `test/amazon.test.ts` holds the fixture it was built against.

```
npm run test   # parser + sync tests, in-memory database
```

## Layout

```
api/        Vercel serverless functions (login, state, items, reservations, finder, amazon, sync cron)
lib/        db (Neon in prod, PGlite locally), session cookie, visibility rules, Amazon parser
public/     the app: index.html, app.js, style.css
scripts/    local dev server
```

Costs: Vercel Hobby and Neon free tiers cover a family easily. Each gift-finder run is roughly 5 to 10 cents of Anthropic API usage (web search is $10 per 1,000 searches plus tokens).
