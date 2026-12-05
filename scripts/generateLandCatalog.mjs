import { readFileSync, writeFileSync } from "node:fs";
import ts from "typescript";
function objectLiteral(file, exportName) {
  const source = readFileSync(file, "utf8");
  const start = source.indexOf(`export const ${exportName}`);
  if (start < 0) throw new Error(`missing ${exportName}`);
  const brace = source.indexOf("{", source.indexOf("=", start));
  let depth = 0, quote = "", esc = false;
  for (let i = brace; i < source.length; i++) {
    const c = source[i];
    if (quote) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === quote) quote = ""; continue; }
    if (c === '"' || c === "'" || c === "`") { quote = c; continue; }
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) {
      const literal = source.slice(brace, i + 1);
      const js = ts.transpileModule(`return (${literal});`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
      return new Function(js)();
    }
  }
  throw new Error(`unclosed ${exportName}`);
}
const base = objectLiteral("src/game/systems.tsx", "SPECIES_BASE");
const elems = objectLiteral("src/game/synergies.ts", "SPECIES_ELEMENTS");
const mapType = { Normal:"normal", Fogo:"fogo", Agua:"agua", Planta:"planta", Eletrico:"eletrico", Gelo:"gelo", Lutador:"lutador", Veneno:"veneno", Terra:"pedra", Voador:"voador", Psiquico:"psiquico", Inseto:"inseto", Pedra:"pedra", Fantasma:"fantasma", Dragao:"dragao", Sombrio:"normal", Aco:"normal", Fada:"fada" };
const movesets = readFileSync("src/game/movesets.ts", "utf8");
const dexTypes = Object.fromEntries([...movesets.matchAll(/^\s{2}([a-z0-9_]+):\s*\{\s*types:\s*\[([^\]]+)\]/gm)].map(([, species, raw]) => [species, [...raw.matchAll(/"([^"]+)"/g)].map(m => mapType[m[1]]).filter(Boolean)]));
const overrides = {
  abomasnow:["planta","gelo"], alakazam:["psiquico"], beedrill_shiny:["inseto","veneno"],
  charizard_mega_x:["fogo","dragao"], cloyster:["agua","gelo"], cloyster_shiny:["agua","gelo"],
  cresselia:["psiquico"], dialga:["dragao"], ditto_shiny:["normal"], dragonite_ancestral:["dragao","voador"],
  dragonite_mg:["dragao","voador"], dratini_shiny:["dragao"], feraligatr:["agua"], giratina:["fantasma","dragao"],
  groudon_shiny:["pedra","fogo"], heracross:["inseto","lutador"], heracross_shiny:["inseto","lutador"],
  hitmonchan_shiny:["lutador"], infernape:["fogo","lutador"], ivysaur_shiny:["planta","veneno"],
  kadabra_shiny:["psiquico"], kangaskhan:["normal"], kangaskhan_shiny:["normal"], kyurem:["dragao","gelo"],
  latias_ancestral:["dragao","psiquico"], latios_ancestral:["dragao","psiquico"], lickitung:["normal"],
  lugia_m_shiny:["psiquico","voador"], lugia_shiny_ancestral:["psiquico","voador"], machoke_shiny:["lutador"],
  magmar_shiny:["fogo"], mega_charizard:["fogo","dragao"], mega_lugia_ancestral:["psiquico","voador"],
  meganium:["planta"], meganium_shiny:["planta"], mewtwo_ancestral:["psiquico"], mewtwo_event:["psiquico"],
  moltres_shiny:["fogo","voador"], nidoking_shiny:["veneno","pedra"], nidorina_shiny:["veneno"],
  onix_shiny:["pedra"], rapidash:["fogo"], rayquaza:["dragao","voador"], rayquaza_shiny:["dragao","voador"],
  reshiram:["dragao","fogo"], rhydon_shiny:["pedra"], riolu:["lutador"], scyther_shiny:["inseto","voador"],
  snorlax:["normal"], snorlax_mythic:["normal"], starmie_shiny:["agua","psiquico"], tyranitar:["pedra"],
  ursaring:["normal"], venomoth_shiny:["inseto","veneno"], venusaur_shiny:["planta","veneno"], zekrom:["dragao","eletrico"],
};
const rows = Object.keys(base).sort().map(s => {
  const types = [...new Set([...(elems[s] ?? []), ...(dexTypes[s] ?? []), ...(overrides[s] ?? [])].filter(Boolean))];
  return { species: s, rarity: base[s].rarity, elements: types.length ? types : ["normal"], shiny: s.includes("_shiny") };
});
const esc = s => s.replaceAll("'", "''");
const values = rows.map(r => ` ('${esc(r.species)}','${r.rarity}','{${r.elements.join(",")}}',${r.shiny ? "true" : "false"})`).join(",\n");
// Catalog identity is independent of instance rarity: a captured rare individual
// of a normally common species can mine gold. land_pet_class still gates work.
writeFileSync(process.argv[2] ?? "scripts/landSpeciesCatalog.generated.sql", `-- Generated from systems.tsx, synergies.ts, movesets.ts and the explicit overrides in generateLandCatalog.mjs.\n-- Identity catalog only: eligibility is checked using the individual Pokemon.\ninsert into private.land_species_catalog(species,base_rarity,elements,shiny) values\n${values}\non conflict (species) do update set base_rarity=excluded.base_rarity,elements=excluded.elements,shiny=excluded.shiny;\n`, "utf8");
console.log({ count: rows.length, withTypes: rows.filter(r => r.elements[0] !== "normal" || r.elements.length > 1).length });
