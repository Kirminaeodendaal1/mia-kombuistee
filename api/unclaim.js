import { sql, send, dbError } from "./_db.js";

const UUID = /^[0-9a-f-]{36}$/i;

// A guest cancels their own reservation with the private code their phone received.
export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  const b = req.body || {};
  if (!UUID.test(String(b.id || "")) || !UUID.test(String(b.token || ""))) {
    return send(res, 400, { error: "Ongeldige versoek." });
  }
  try {
    const rows = await sql`update kt_claims set cancelled = true
                           where id = ${b.id}::uuid and cancel_token = ${b.token}::uuid
                             and not cancelled and not received
                           returning id`;
    if (!rows.length) {
      return send(res, 404, { error: "Dit kon nie gekanselleer word nie – dalk is dit reeds gekanselleer of ontvang. Kontak ons gerus." });
    }
    send(res, 200, { ok: true });
  } catch (err) {
    dbError(res, err, "Kon nie kanselleer nie. Probeer asseblief weer.");
  }
}
