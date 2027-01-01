// Ce test vit dans src/ et non dans api/ : Vercel publierait comme fonction
// serverless tout fichier .js placé dans api/, test compris.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import handler from "../api/reveil-supabase.js";

const reponse = (status, corps) =>
  new Response(JSON.stringify(corps), { status });

async function appeler() {
  const res = {
    entetes: {},
    setHeader(nom, valeur) { this.entetes[nom] = valeur; },
    status(code) { this.code = code; return this; },
    json(corps) { this.corps = corps; return this; },
  };
  await handler({ method: "GET", headers: {} }, res);
  return res;
}

describe("réveil quotidien de Supabase", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://exemple.supabase.co/");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "cle-anon");
    vi.stubGlobal("fetch", vi.fn(async () => reponse(200, [])));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("lit les trois tables avec la clé anon", async () => {
    const res = await appeler();
    expect(res.code).toBe(200);
    expect(res.corps.ok).toBe(true);
    expect(res.entetes["Cache-Control"]).toBe("no-store");
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "https://exemple.supabase.co/rest/v1/books?select=id&limit=1",
      "https://exemple.supabase.co/rest/v1/structure?select=id&limit=1",
      "https://exemple.supabase.co/rest/v1/layout?select=id&limit=1",
    ]);
    expect(fetch.mock.calls[0][1].headers.apikey).toBe("cle-anon");
  });

  it("accepte un refus de droits, prononcé par la base elle-même", async () => {
    fetch.mockImplementation(async () => reponse(401, { code: "42501" }));
    expect((await appeler()).code).toBe(200);
  });

  it("signale une clé invalide, qui n'atteint pas la base", async () => {
    fetch.mockImplementation(async () => reponse(401, { message: "Invalid API key" }));
    expect((await appeler()).code).toBe(500);
  });

  it("signale un projet injoignable, sans planter", async () => {
    fetch.mockImplementation(async () => { throw new TypeError("fetch failed"); });
    const res = await appeler();
    expect(res.code).toBe(500);
    expect(res.corps.ok).toBe(false);
  });

  it("ne renvoie jamais le contenu des tables", async () => {
    fetch.mockImplementation(async () => reponse(200, [{ id: "secret-123" }]));
    expect(JSON.stringify((await appeler()).corps)).not.toContain("secret-123");
  });

  it("signale des variables d'environnement absentes", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    const res = await appeler();
    expect(res.code).toBe(500);
    expect(fetch).not.toHaveBeenCalled();
  });
});
