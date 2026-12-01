import { sql, send, dbError } from "./_db.js";

const UUID = /^[0-9a-f-]{36}$/i;

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });

  const b = req.body || {};
  const giftId = String(b.gift_id || "");
  const name = String(b.guest_name || "").trim().slice(0, 100);
  const anonymous = b.is_anonymous !== false;
  const message = b.message ? String(b.message).slice(0, 500) : null;
  const amount = b.amount === undefined || b.amount === null || b.amount === ""
    ? null : Number(b.amount);

  if (!UUID.test(giftId)) return send(res, 400, { error: "Ongeldige geskenk." });
  if (!name) return send(res, 400, { error: "Vul asseblief jou naam in." });
  if (amount !== null && (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000)) {
    return send(res, 400, { error: "Voer asseblief ’n geldige bedrag in." });
  }

  try {
    const rows = await sql`select kt_claim_gift(${giftId}::uuid, ${anonymous}::boolean, ${name}::text, ${amount}::numeric, ${message}::text) as id`;
    const id = rows[0].id;
    const [t] = await sql`select cancel_token from kt_claims where id = ${id}::uuid`;
    send(res, 200, { ok: true, id, token: t ? t.cancel_token : null });
  } catch (err) {
    dbError(res, err, "Jou versoek kon nie gestoor word nie. Probeer asseblief weer.");
  }
}
