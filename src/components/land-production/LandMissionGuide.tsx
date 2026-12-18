import { landReqsFor, type LandReq } from "@/game/lands";
import type { MaterialsStore } from "@/components/MercadorMateriaisOverlay";
import type { Species } from "@/game/systems";
import lenhaArt from "@/assets/materials/lenha.webp";
import pedraArt from "@/assets/materials/pedra.webp";
import ferroArt from "@/material land/ferro.webp";
import fibraArt from "@/material land/fibra.webp";

type Guide = { art?: string; species: string; place: string; tip: string };
const FARM_GUIDE: Record<string, Guide> = {
  lenha: {
    art: lenhaArt,
    species: "Pinsir e Scyther",
    place: "Rotas Continental II e XX; árvores da Land Revo",
    tip: "Pinsir também corta árvores na Land Revo. Cada abate de Pinsir/Scyther pode render Lenha.",
  },
  fibra: {
    art: fibraArt,
    species: "Bulbasaur, Ivysaur e Venusaur",
    place: "Matinhos GBA das rotas, incluindo as Rotas Continental",
    tip: "Bulbasaur aparece em 1% dos encontros no mato GBA e tem 3,5% de chance de derrubar 1 Fibra. Colete o item no chão. Venusaur tem a maior chance.",
  },
  pedra: {
    art: pedraArt,
    species: "Onix, Graveler, Rhyhorn e Rhydon",
    place: "Rotas Continental VI–X (mapas de rocha)",
    tip: "Sandshrew e Sandslash também ajudam. Pedra é drop de Pokémon de rocha.",
  },
  ferro: {
    art: ferroArt,
    species: "Magnemite e Magneton",
    place: "Vale Verdejante e eventos elétricos",
    tip: "Use a busca do mapa e farme os Pokémon de aço; Ferro não cai de Pokémon de rocha.",
  },
  bug: {
    species: "Insetos diferentes",
    place: "Rota I, Rota do Pinsir e mapas de inseto",
    tip: "Caterpie, Weedle, Paras, Venonat, Pinsir e evoluções contam como espécies diferentes.",
  },
  pinsir: {
    species: "Pinsir",
    place: "Rota do Pinsir ou Rotas Continental II/XX",
    tip: "Capture um Pinsir (normal ou Shiny) para liberar a evolução da Land.",
  },
};

const guideFor = (req: LandReq) => FARM_GUIDE[req.kind === "material" ? req.mat ?? "" : req.kind] ?? FARM_GUIDE.bug;

function Requirement({ req }: { req: LandReq }) {
  const guide = guideFor(req);
  return <div className={`lp-mission-req${req.ok ? " is-done" : ""}`}>
    {guide.art ? <img src={guide.art} alt="" /> : <span className="lp-mission-req__glyph">{req.kind === "bug" ? "🐛" : "🪓"}</span>}
    <span><b>{req.label}</b><small>{guide.species}</small><small>{guide.place}</small></span>
    <strong>{req.have}/{req.need}</strong>
  </div>;
}

export function LandMissionGuide({ level, inventory, caughtSpecies, collection = [], activePets = [], onOpenEvolution }: {
  level: number;
  inventory: Record<string, number>;
  caughtSpecies: string[];
  collection?: { species: string }[];
  activePets?: { species: string }[];
  onOpenEvolution: () => void;
}) {
  const mats = inventory as unknown as MaterialsStore;
  const caught = [...new Set([
    ...caughtSpecies,
    ...collection.map(pet => pet.species),
    ...activePets.map(pet => pet.species),
  ])] as unknown as Species[];
  const level2 = landReqsFor(2, mats, caught);
  const level3 = landReqsFor(3, mats, caught);
  const isLevel2Done = level >= 2;
  const isLevel3Done = level >= 3;
  const nextTarget = isLevel3Done ? 3 : isLevel2Done ? 3 : 2;

  return <section className="lp-missions">
    <header className="lp-missions__hero">
      <span>MISSÕES DA LAND</span>
      <h2>Prepare a próxima evolução</h2>
      <p>Os materiais ficam na Mochila e são consumidos pelo servidor ao evoluir. Capture os insetos e o Pinsir antes de clicar em evoluir.</p>
    </header>

    <div className="lp-mission-grid">
      {[{ target: 2, reqs: level2, done: isLevel2Done }, { target: 3, reqs: level3, done: isLevel3Done }].map(card =>
        <article className={`lp-mission-card${card.done ? " is-complete" : ""}${nextTarget === card.target ? " is-next" : ""}`} key={card.target}>
          <header><span>NÍVEL {card.target}</span><b>{card.done ? "CONCLUÍDO" : nextTarget === card.target ? "PRÓXIMO" : "DEPOIS"}</b></header>
          {card.done
            ? <p className="lp-mission-card__done">Esta etapa já foi concluída. Continue para o próximo nível.</p>
            : card.reqs.map(req => <Requirement key={req.id} req={req} />)}
        </article>)}
    </div>

    <section className="lp-farm-guide">
      <h3>Onde farmar os materiais</h3>
      <div>
        {Object.entries(FARM_GUIDE).filter(([key]) => key !== "bug" && key !== "pinsir").map(([key, guide]) =>
          <article key={key}>
            {guide.art ? <img src={guide.art} alt="" /> : <span className="lp-mission-req__glyph">🐛</span>}
            <div><b>{guide.species}</b><small>{guide.place}</small><p>{guide.tip}</p></div>
          </article>)}
      </div>
    </section>

    <section className="lp-evolution-steps">
      <h3>Como evoluir</h3>
      <ol>
        <li>Junte os materiais na <b>Mochila</b> e capture a quantidade de insetos pedida.</li>
        <li>Capture um <b>Pinsir</b> (normal ou Shiny) — ele é obrigatório nos dois níveis.</li>
        <li><b>Pare a produção</b> e aguarde o ciclo atual terminar. A Land não evolui durante um ciclo ativo.</li>
        <li>Abra <b>Plantações e evolução</b> e confirme a evolução. O nível 2 libera 4 espaços; o nível 3 libera 6.</li>
      </ol>
      <button type="button" className="lp-button lp-button--emerald" onClick={onOpenEvolution}>Abrir plantações e evolução</button>
    </section>
  </section>;
}
