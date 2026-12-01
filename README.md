# Mia se Kombuistee – gift registry

- `index.html`: the guest page (Afrikaans). Guests reserve gifts, chip in to group gifts, or say they're giving a voucher.
- `admin.html`: your private tracker. See who chose what, tick off gifts as they arrive, cancel entries, edit the gift list and event details, and export to CSV.
- `api/`: small serverless functions that talk to Neon.
- `schema.sql`: run once in Neon.

## Setup (about 10 minutes)

1. **Neon**: open your project, go to **SQL Editor**, paste all of `schema.sql`, and click **Run**.
   It's safe to run again later because it won't overwrite anything. The tables are named `kt_…`, so they won't clash with your existing tables.
2. **GitHub**: put this folder in a repo, or use the Vercel CLI (`npx vercel`) from inside the folder.
3. **Vercel**: create a new project from the repo, then go to **Settings, then Environment Variables** and add:
   - `DATABASE_URL`: the Neon connection string (Neon dashboard, then **Connect**, the one with `sslmode=require`)
   - `ADMIN_PASSWORD`: any long password you like. You'll use it to open `/admin.html`.
   
   Then redeploy.
4. Open `https://your-site.vercel.app/admin.html`, log in, and add the gifts under **Gift list**.
5. Send guests `https://your-site.vercel.app/`.

> Using Netlify instead of Vercel? The `api/` files use the Vercel format. Ask and I'll convert them.

## Gift types

| Type   | Use for | Behaviour |
|--------|---------|-----------|
| Single | A kettle, a pot set | The first guest reserves it and it's locked for everyone else |
| Group  | A fridge, a mixer   | Guests chip in until the target is reached, and over-paying is blocked |
| Open   | Vouchers            | Any number of guests can give it, and you can see who |

## Privacy
Guests always give their name, so you know who to thank. If they choose "anonymous", other guests only see "Reeds gereserveer". The admin page always shows you the real name and any message.

## Looking at the data directly
You don't need to, because `admin.html` covers everything. If you want raw SQL anyway, Neon's built-in **SQL Editor** or **Tables** view works. On desktop, **TablePlus** or **DBeaver** (free) can connect with the same `DATABASE_URL`. Handy query:

```sql
select c.guest_name, g.title, c.amount, c.received, c.created_at
from kt_claims c join kt_gifts g on g.id = c.gift_id
where not c.cancelled order by c.created_at desc;
```
