import { sql, send, dbError } from "./_db.js";

const clean = (v, max) => {
  const s = v === undefined || v === null ? "" : String(v).trim();
  return s ? s.slice(0, max) : null;
};

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });

  const b = req.body || {};
  if (b.website) return send(res, 200, { ok: true }); // hidden spam trap

  const name = clean(b.guest_name, 100);
  const title = clean(b.title, 150);
  const ingredients = clean(b.ingredients, 4000);
  const method = clean(b.method, 8000);
  const letter = clean(b.letter, 4000);

  if (!name) return send(res, 400, { error: "Vul asseblief jou naam in." });
  if (!title) return send(res, 400, { error: "Gee asseblief jou resep ’n naam." });
  if (!method) return send(res, 400, { error: "Skryf asseblief die metode neer." });

  try {
    await sql`insert into kt_recipes (guest_name, title, ingredients, method, letter)
              values (${name}, ${title}, ${ingredients}, ${method}, ${letter})`;
    send(res, 200, { ok: true });
  } catch (err) {
    dbError(res, err, "Jou resep kon nie gestoor word nie. Probeer asseblief weer.");
  }
}
