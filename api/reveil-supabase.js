// Fonction serverless Vercel appelée une fois par jour (voir vercel.json).
//
// Supabase met en pause les projets gratuits restés environ 7 jours sans
// activité suffisante en base. La bibliothèque étant surtout consultée, de
// temps en temps, elle peut tomber sous ce seuil : l'application n'affiche
// alors plus rien. Quelques lectures quotidiennes entretiennent l'activité.
//
// Supabase n'engage aucune garantie là-dessus : sa documentation dit
// seulement que quelques requêtes par jour suffisent « typiquement ».
//
// POURQUOI VERCEL ET NON GITHUB ACTIONS : GitHub désactive les tâches
// planifiées d'un dépôt public après 60 jours sans activité, ce qui est
// précisément la situation de ce projet.
//
// L'adresse est publique, sans conséquence : elle ne fait que lire, avec la
// clé `anon` déjà visible dans le navigateur, et ne renvoie aucune donnée.

const TABLES = ["books", "structure", "layout"];
const DELAI_MAX_MS = 8000;

// Postgres a-t-il réellement traité la requête ?
//
// Un refus de droits (42501) compte comme un succès : il est prononcé PAR la
// base. Une clé invalide, elle, est rejetée en amont et n'atteint rien.
async function baseAtteinte(reponse) {
  if (reponse.ok) return true;
  const corps = await reponse.json().catch(() => null);
  return corps?.code === "42501";
}

async function interroger(url, cle, table) {
  try {
    const reponse = await fetch(`${url}/rest/v1/${table}?select=id&limit=1`, {
      headers: { apikey: cle },
      signal: AbortSignal.timeout(DELAI_MAX_MS),
    });
    return { table, ok: await baseAtteinte(reponse), statut: reponse.status };
  } catch (e) {
    return { table, ok: false, erreur: e?.name || "erreur-reseau" };
  }
}

export default async function handler(req, res) {
  // Une réponse mise en cache ferait croire à un appel qui n'a pas eu lieu.
  res.setHeader("Cache-Control", "no-store");

  const url = (process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
  const cle = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !cle) {
    console.error("Réveil Supabase : variables d'environnement absentes");
    return res.status(500).json({ ok: false, erreur: "configuration-absente" });
  }

  const tables = await Promise.all(TABLES.map((t) => interroger(url, cle, t)));
  const ok = tables.every((t) => t.ok);

  // Le code 500 fait ressortir l'échec dans les journaux Vercel.
  if (!ok) console.error("Réveil Supabase en échec", JSON.stringify(tables));
  return res.status(ok ? 200 : 500).json({ ok, tables });
}
