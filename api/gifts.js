import { sql, send, dbError } from "./_db.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
  try {
    const gifts = await sql`select * from kt_public_gifts()`;
    send(res, 200, { gifts });
  } catch (err) {
    dbError(res, err, "Die geskenklys kon nie gelaai word nie.");
  }
}
