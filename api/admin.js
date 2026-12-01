import { sql, send, dbError, isAdmin, isHttps } from "./_db.js";

const UUID = /^[0-9a-f-]{36}$/i;
const txt = (v, max = 500) => {
  const s = v === undefined || v === null ? "" : String(v).trim();
  return s ? s.slice(0, max) : null;
};
const num = v => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

export default async function handler(req, res) {
  if (!isAdmin(req)) return send(res, 401, { error: "Wrong password." });

  try {
    if (req.method === "GET") {
      const [event] = await sql`select to_char(event_date,'YYYY-MM-DD') as event_date, event_time, venue, contact_name, contact_phone from kt_event where id = 1`;
      const gifts = await sql`
        select g.*,
          (select count(*)::int from kt_claims c where c.gift_id = g.id and not c.cancelled) as giver_count,
          (select coalesce(sum(c.amount),0) from kt_claims c where c.gift_id = g.id and not c.cancelled) as raised
        from kt_gifts g order by g.sort_order, g.title`;
      const claims = await sql`
        select c.*, g.title as gift_title, g.gift_type
        from kt_claims c join kt_gifts g on g.id = c.gift_id
        order by c.created_at desc`;
      const recipes = await sql`select * from kt_recipes order by created_at desc`;
      return send(res, 200, { event: event || {}, gifts, claims, recipes });
    }

    if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
    const b = req.body || {};

    switch (b.action) {
      case "claim_update": {
        if (!UUID.test(b.id)) return send(res, 400, { error: "Bad id" });
        if (typeof b.received === "boolean") {
          await sql`update kt_claims set received = ${b.received},
                    received_at = case when ${b.received} then now() else null end
                    where id = ${b.id}::uuid`;
        }
                if (typeof b.thanked === "boolean") {
          await sql`update kt_claims set thanked = ${b.thanked} where id = ${b.id}::uuid`;
        }
        if (typeof b.cancelled === "boolean") {
          await sql`update kt_claims set cancelled = ${b.cancelled} where id = ${b.id}::uuid`;
        }
        return send(res, 200, { ok: true });
      }

      case "claim_delete": {
        if (!UUID.test(b.id)) return send(res, 400, { error: "Bad id" });
        await sql`delete from kt_claims where id = ${b.id}::uuid`;
        return send(res, 200, { ok: true });
      }

      case "claim_add": { // a guest told you in person / on WhatsApp
        if (!UUID.test(b.gift_id)) return send(res, 400, { error: "Choose a gift" });
        await sql`select kt_claim_gift(${b.gift_id}::uuid, ${b.is_anonymous !== false}::boolean,
                  ${txt(b.guest_name, 100)}::text, ${num(b.amount)}::numeric, ${txt(b.message)}::text)`;
        return send(res, 200, { ok: true });
      }

      case "gift_save": {
        const g = b.gift || {};
        const type = ["single", "group", "open"].includes(g.gift_type) ? g.gift_type : "single";
        const links = Array.isArray(g.voucher_links)
          ? g.voucher_links
              .filter(l => l && txt(l.label, 60) && isHttps(l.url))
              .map(l => ({ label: txt(l.label, 60), url: String(l.url).trim() }))
          : [];
        const vals = {
          title: txt(g.title, 150),
          description: txt(g.description, 1000),
          category: txt(g.category, 80),
          price: num(g.price),
          target: num(g.target),
          image_url: isHttps(g.image_url) ? g.image_url.trim() : null,
          shopping_url: isHttps(g.shopping_url) ? g.shopping_url.trim() : null,
          sort_order: Number.isInteger(Number(g.sort_order)) ? Number(g.sort_order) : 0,
          active: g.active !== false
        };
        if (!vals.title) return send(res, 400, { error: "A gift needs a title." });
        if (type === "group" && !(vals.target > 0) && !(vals.price > 0)) {
          return send(res, 400, { error: "A group gift needs a target amount (or price)." });
        }
        const linksJson = JSON.stringify(links);

        if (g.id) {
          if (!UUID.test(g.id)) return send(res, 400, { error: "Bad id" });
          await sql`update kt_gifts set
            title=${vals.title}, description=${vals.description}, category=${vals.category},
            price=${vals.price}, gift_type=${type}, target=${vals.target},
            image_url=${vals.image_url}, shopping_url=${vals.shopping_url},
            voucher_links=${linksJson}::jsonb, sort_order=${vals.sort_order}, active=${vals.active}
            where id=${g.id}::uuid`;
        } else {
          await sql`insert into kt_gifts
            (title, description, category, price, gift_type, target, image_url, shopping_url, voucher_links, sort_order, active)
            values (${vals.title}, ${vals.description}, ${vals.category}, ${vals.price}, ${type}, ${vals.target},
                    ${vals.image_url}, ${vals.shopping_url}, ${linksJson}::jsonb, ${vals.sort_order}, ${vals.active})`;
        }
        return send(res, 200, { ok: true });
      }

      case "gift_delete": {
        if (!UUID.test(b.id)) return send(res, 400, { error: "Bad id" });
        await sql`delete from kt_gifts where id = ${b.id}::uuid`;
        return send(res, 200, { ok: true });
      }

      case "event_save": {
        const e = b.event || {};
        const date = /^\d{4}-\d{2}-\d{2}$/.test(e.event_date || "") ? e.event_date : null;
        const phone = txt(e.contact_phone, 30);
        if (phone && !/^[+\d][\d\s()-]{6,}$/.test(phone)) return send(res, 400, { error: "That phone number doesn't look right." });
        await sql`insert into kt_event (id, event_date, event_time, venue, contact_name, contact_phone)
                  values (1, ${date}::date, ${txt(e.event_time, 40)}, ${txt(e.venue, 200)}, ${txt(e.contact_name, 80)}, ${phone})
                  on conflict (id) do update set event_date = excluded.event_date,
                    event_time = excluded.event_time, venue = excluded.venue,
                    contact_name = excluded.contact_name, contact_phone = excluded.contact_phone`;
        return send(res, 200, { ok: true });
      }

      case "recipe_delete": {
        if (!UUID.test(b.id)) return send(res, 400, { error: "Bad id" });
        await sql`delete from kt_recipes where id = ${b.id}::uuid`;
        return send(res, 200, { ok: true });
      }

      default:
        return send(res, 400, { error: "Unknown action" });
    }
  } catch (err) {
    dbError(res, err, "Database error – check the Vercel logs.");
  }
}
