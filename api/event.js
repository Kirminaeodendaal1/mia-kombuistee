import { sql, send, dbError } from "./_db.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
  try {
    const rows = await sql`select to_char(event_date, 'YYYY-MM-DD') as event_date, event_time, venue, contact_name, contact_phone from kt_event where id = 1`;
    send(res, 200, { settings: rows[0] || null });
  } catch (err) {
    dbError(res, err);
  }
}
