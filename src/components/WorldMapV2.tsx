import { useState } from "react";
import { Bug, Clock, Droplets, Feather, Flame, Heart, Leaf, LockKeyhole, MapPin, Menu, Mountain, Swords, X, Zap } from "lucide-react";
import mundiBg from "@/ambiente/mundi/mundi-bg.jpg";
import kantoThumb from "@/ambiente/mundi/kanto-thumb.jpg";
import mapIcon from "@/ambiente/aba/men ic/Mapa.webp";
import medalIcon from "@/ambiente/aba/men ic/Reward.webp";
import meadowImg from "@/assets/worldmap-meadow.webp";
import blossomImg from "@/assets/worldmap-blossom.webp";
import iceImg from "@/assets/worldmap-ice.webp";
import caveImg from "@/assets/worldmap-cave.webp";
import ruinsImg from "@/assets/worldmap-ruins.webp";
import hiveImg from "@/assets/worldmap-hive.webp";
import ballImg from "@/assets/items/icon-pokeball.webp";
import coinImg from "@/assets/emerald-coin.webp";
import eggImg from "@/assets/egg-dragonite-shiny.webp";
import bookImg from "@/assets/icons/book-exp.webp";
import crystalImg from "@/ambiente/aba/men ic/nhuni/10_Icones/gem_azul.png";
import { NISSAN_KLOW_MAPS, NISSAN_KLOW_VISIBLE_MAPS } from "@/game/nissanKlowMaps";
import { canSeeNissanKlowMaps, canSeeTestMaps } from "@/game/mapAccess";
import "./worldmap-v2.css";
import bossLineArt from "@/BOSSS LINE.png";
import redLineArt from "@/RED LINE.png";

export type WorldMapDestination = {
  id: string;
  name: string;
  diff: string;
  minLevel: number;
  maxLevel?: number;
  element?: string;
  stars?: number;
  bg?: string;
};

type Region = {
  id: string;
  name: string;
  sub: string;
  image: string;
  x: number;
  y: number;
  locked: boolean;
};

const REGIONS: Region[] = [
  { id: "kanto", name: "Kanto", sub: "Temporada Atual", image: meadowImg, x: 23, y: 70, locked: false },
  { id: "johto", name: "Johto", sub: "Em breve", image: blossomImg, x: 19, y: 15, locked: true },
  { id: "sinnoh", name: "Sinnoh", sub: "Temporada 03", image: iceImg, x: 39, y: 16, locked: true },
  { id: "hoenn", name: "Hoenn", sub: "Temporada 02", image: caveImg, x: 61, y: 47, locked: true },
  { id: "ancestral", name: "Ilha Ancestral", sub: "Evento Especial", image: ruinsImg, x: 79, y: 14, locked: true },
  { id: "paldea", name: "Paldea", sub: "Em breve", image: hiveImg, x: 73, y: 74, locked: true },
];

const NISSAN_KLOW_REGION: Region = {
  id: "nissan_klow",
  name: "Rotas Continental",
  sub: "Teleporte · 5.000 ouro",
  image: NISSAN_KLOW_VISIBLE_MAPS[0]?.thumb ?? NISSAN_KLOW_MAPS[0]?.thumb ?? "",
  x: 11,
  y: 48,
  locked: false,
};

const BADGES = [
  { label: "Pedra", Icon: Mountain },
  { label: "Cascata", Icon: Droplets },
  { label: "Trovão", Icon: Zap },
  { label: "Arco-íris", Icon: Leaf },
  { label: "Alma", Icon: Heart },
  { label: "Pântano", Icon: Bug },
  { label: "Vulcão", Icon: Flame },
  { label: "Terra", Icon: Feather },
];
const REWARDS = [
  { label: "Pokébolas", image: ballImg },
  { label: "Cristais", image: crystalImg },
  { label: "Moedas", image: coinImg },
  { label: "Ovos", image: eggImg },
  { label: "Livros de XP", image: bookImg },
];
const TABS = ["Campanha", "Ginásios", "Temporada", "Recompensas"] as const;

type SeasonMode = "hunters" | "tower";
type SeasonMap = { name: string; image: string; level: string; tag: string };
const SEASON_MODES: Record<SeasonMode, {
  label: string;
  kicker: string;
  desc: string;
  count: string;
  art: string;
  maps: SeasonMap[];
}> = {
  hunters: {
    label: "HUNTERS",
    kicker: "Caçadas da temporada",
    desc: "Mapas abertos com rastros, emboscadas e criaturas velozes.",
    count: "3 mapas",
    art: meadowImg,
    maps: [
      { name: "Bosque dos Caçadores", image: meadowImg, level: "Nv. 15 – 20", tag: "Caçada" },
      { name: "Vale Florido", image: blossomImg, level: "Nv. 22 – 28", tag: "Caçada" },
      { name: "Ruínas Ancestrais", image: ruinsImg, level: "Nv. 30 – 36", tag: "Caçada" },
    ],
  },
  tower: {
    label: "TORRE",
    kicker: "Andares da temporada",
    desc: "Subidas curtas com guardiões de cristal e um chefe no topo.",
    count: "3 andares",
    art: iceImg,
    maps: [
      { name: "Torre de Gelo", image: iceImg, level: "Andar 1 · Nv. 25 – 30", tag: "Torre" },
      { name: "Caverna de Cristal", image: caveImg, level: "Andar 2 · Nv. 32 – 38", tag: "Torre" },
      { name: "Colmeia Prismática", image: hiveImg, level: "Andar 3 · Nv. 40 – 48", tag: "Torre" },
    ],
  },
};

export function WorldMapV2({ onClose, onTravel, onTravelTo, identityId, onRaid }: {
  onRaid?: () => void;
  onClose: () => void;
  onTravel: () => void;
  /** Viaja direto para um mapa (usado pelos pontos de rota). */
  onTravelTo?: (mapId: string) => void;
  identityId?: string | null;
}) {
  const [selectedId, setSelectedId] = useState("kanto");
  const [tab, setTab] = useState<(typeof TABS)[number]>("Campanha");
  const [seasonMode, setSeasonMode] = useState<SeasonMode>("hunters");
  const [notice, setNotice] = useState<string | null>(null);
  const preview = canSeeTestMaps(identityId);
  const [atlasSeason, setAtlasSeason] = useState(true);
  // Painel lateral sempre visível (fecha só se o jogador quiser ver o mapa inteiro).
  const [panelOpen, setPanelOpen] = useState(true);
  const canSeePrivateMaps = canSeeNissanKlowMaps(identityId);
  const visibleRegions = canSeePrivateMaps ? [...REGIONS, NISSAN_KLOW_REGION] : REGIONS;
  const selected = visibleRegions.find((region) => region.id === selectedId) ?? visibleRegions[0];

  const flashNotice = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(null), 2200);
  };

  const pick = (region: Region) => {
    if (region.locked) {
      flashNotice(`🔒 ${region.name} — ${region.sub}`);
      return;
    }
    setSelectedId(region.id);
    setAtlasSeason(false);
    setPanelOpen(true);
  };

  return <div className="wm2-backdrop" onClick={onClose}>
    <div className={`wm2${canSeeTestMaps(identityId) ? " wm2-preview" : ""}`} onClick={(event) => event.stopPropagation()}>
      <header className="wm2-head">
        <div className="wm2-logo"><b>POKE</b><span>EMERALD</span><em>SAGA</em></div>
        <div className="wm2-title"><img src={mapIcon} alt="" draggable={false} /> Mapa Mundial</div>
        {onRaid && <button className="wm2-raid" onClick={onRaid}>❄ Boss Natalino</button>}
        <button type="button" className="wm2-close" onClick={onClose} aria-label="Fechar mapa"><X aria-hidden="true" /></button>
      </header>

      <div className="wm2-stage">
        <img className="wm2-bg" src={mundiBg} alt="" draggable={false} />
        <div className="wm2-vignette" />
        {preview && <button className="wm2-raid wm2-raid-pin" onClick={()=>{setAtlasSeason(true);setPanelOpen(true);}}>🎄 Ilha dos Boss<br/><small>Temporada de Natal</small></button>}

        {visibleRegions.map((region) => (
          <button
            type="button"
            key={region.id}
            className={`wm2-pin ${region.locked ? "is-locked" : ""} ${selectedId === region.id ? "is-active" : ""} ${region.id === "nissan_klow" ? "is-neon" : ""}`}
            style={{ left: `${region.x}%`, top: `${region.y}%` }}
            onClick={() => pick(region)}
          >
            <span className="wm2-pin__badge">
              <img src={region.image} alt="" draggable={false} />
              {region.locked && <span className="wm2-pin__lock" aria-hidden="true"><LockKeyhole /></span>}
            </span>
            <span className="wm2-pin__name">{region.name}</span>
            <span className="wm2-pin__sub">{region.locked ? `${region.sub} · bloqueado` : region.sub}</span>
          </button>
        ))}

        {onTravelTo && (
          <button type="button" className="wm2-route" style={{ left: "30%", top: "82%" }} onClick={() => onTravelTo("rota1")}>
            <span className="wm2-route__icon"><img src={meadowImg} alt="" draggable={false} /></span> Rota 1
          </button>
        )}
        {notice && <div className="wm2-toast">{notice}</div>}

        {!panelOpen && <button type="button" className="wm2-openpanel" onClick={() => setPanelOpen(true)}><Menu aria-hidden="true" /> Regiões</button>}
        {preview && panelOpen && atlasSeason ? <aside className="wm2-panel xr-atlas">
          <div className="xr-atlas-hero" style={{backgroundImage:`linear-gradient(0deg,#171027,transparent),url("${bossLineArt}")`}}>
            <small>PRÉVIA NISSAN KLOW · TEMPORADA 01</small><h2>O despertar ancestral</h2><span>Ilha dos Boss Natalinos</span>
          </div>
          <p>Reúna seu time. Atravesse a Red Line e enfrente o guardião da ilha antes que outro treinador recolha o tesouro.</p>
          <div className="xr-atlas-routes">{[[iceImg,"I · Geada","Incubação e primeira onda"],[redLineArt,"II · Red Line","Chance de Black Mítico"],[bossLineArt,"III · Boss Line","Mewtwo Ancestral"]].map(([art,title,text])=><div key={title}><img src={art} alt=""/><span><b>{title}</b><small>{text}</small></span></div>)}</div>
          <button className="wm2-go" onClick={onRaid}>Ver evento e entrada</button>
          <button className="wm2-raid" onClick={()=>setAtlasSeason(false)}>Explorar destinos do atlas</button>
        </aside> : panelOpen && <aside className={`wm2-panel${tab === "Temporada" ? " wm2-panel--season" : ""}`}>
          <header className="wm2-panel__head">
            <span className="wm2-panel__ball" />
            <strong>{selected.id === "nissan_klow" ? "Rotas Continental" : `Região de ${selected.name}`}</strong>
            <button type="button" className="wm2-panel__x" onClick={() => setPanelOpen(false)} aria-label="Fechar detalhes"><X aria-hidden="true" /></button>
          </header>
          <p className="wm2-panel__tag">{selected.id === "nissan_klow" ? "Teleporte especial · 5.000 de ouro" : tab === "Temporada" ? "Hunters · Torre · 30 minutos" : "A Jornada das Insígnias"}</p>

          <div className="wm2-hero">
            <img
              src={selected.id === "nissan_klow" ? (NISSAN_KLOW_VISIBLE_MAPS[0]?.thumb ?? selected.image) : kantoThumb}
              alt={`Mapa de ${selected.name}`}
              draggable={false}
            />
          </div>

          {selected.id !== "nissan_klow" && (
            <>
              <nav className="wm2-tabs">
                {TABS.map((item) => (
                  <button type="button" key={item} className={tab === item ? "is-on" : ""} onClick={() => setTab(item)}>{item}</button>
                ))}
                {onTravelTo && (
                  <button
                    type="button"
                    className="wm2-revo"
                    onClick={() => onTravelTo("land_revo")}
                    title="Ir para Land Revo"
                    aria-label="Ir para Land Revo"
                  >
                    <MapPin aria-hidden="true" /> Land Revo
                  </button>
                )}
              </nav>
              {canSeePrivateMaps && (
                <button
                  type="button"
                  className="wm2-private-shortcut"
                  onClick={() => { setSelectedId("nissan_klow"); setPanelOpen(true); }}
                >
                  <MapPin aria-hidden="true" /> Rotas Continental
                </button>
              )}
            </>
          )}

          {selected.id === "nissan_klow" ? (
            <div className="wm2-private">
              <div className="wm2-private__head">
                <strong>Rotas Continental</strong>
                <small>Nível dos Pokémon no mato · teleporte 5.000 de ouro.</small>
              </div>
              <div className="wm2-private__grid">
                {NISSAN_KLOW_VISIBLE_MAPS.map((map) => (
                  <button
                    type="button"
                    key={map.id}
                    className="wm2-private__map"
                    onClick={() => onTravelTo?.(map.id)}
                  >
                    <span className="wm2-private__thumb">
                      <img src={map.thumb} alt="" loading="lazy" draggable={false} />
                    </span>
                    <strong>{map.displayName ?? map.name}</strong>
                    {map.levelMin != null && map.levelMax != null && (
                      <small className="wm2-private__level">Nv. {map.levelMin}–{map.levelMax}</small>
                    )}
                    <small>5.000 ouro</small>
                  </button>
                ))}
              </div>
              <p className="wm2-soon">Toque em um mapa para viajar. Custo: 5.000 de ouro por teleporte.</p>
            </div>
          ) : tab === "Campanha" ? <>
            <div className="wm2-card">
              <div className="wm2-card__thumb"><img src={kantoThumb} alt="" draggable={false} /></div>
              <div className="wm2-card__info">
                <h4>Cidade de Pewter</h4>
                <p>O primeiro desafio da Liga! Derrote Brock e conquiste a Insígnia de Pedra!</p>
                <span className="wm2-card__req"><Swords aria-hidden="true" /> Nível recomendado: 12 – 18</span>
              </div>
            </div>

            <div className="wm2-block">
              <div className="wm2-block__head"><strong>Progresso da Região</strong><b>1/8 Insígnias</b></div>
              <div className="wm2-badges">
                {BADGES.map(({ label, Icon }, index) => (
                  <span key={label} title={`Insígnia de ${label}${index === 0 ? " · conquistada" : " · bloqueada"}`} className={`wm2-badge ${index === 0 ? "is-on" : ""}`}><Icon aria-label={`Insígnia de ${label}`} /></span>
                ))}
              </div>
            </div>

            <div className="wm2-block">
              <div className="wm2-block__head"><strong>Recompensas da Conquista</strong></div>
              <div className="wm2-rewards">
                {REWARDS.map((reward) => <span key={reward.label} title={reward.label}><img src={reward.image} alt={reward.label} draggable={false} /></span>)}
              </div>
            </div>
          </> : tab === "Temporada" ? <div className="wm2-season-tab">
            <div className="wm2-season-modes" role="group" aria-label="Escolha a temporada">
              {(Object.keys(SEASON_MODES) as SeasonMode[]).map((mode) => {
                const data = SEASON_MODES[mode];
                return <button
                  type="button"
                  key={mode}
                  className={`wm2-season-mode${seasonMode === mode ? " is-on" : ""}`}
                  aria-pressed={seasonMode === mode}
                  onClick={() => setSeasonMode(mode)}
                >
                  <span className="wm2-season-mode__art"><img src={data.art} alt="" draggable={false} /></span>
                  <span className="wm2-season-mode__copy">
                    <b>{data.label}</b>
                    <small>{data.kicker}</small>
                  </span>
                  <em>{data.count}</em>
                </button>;
              })}
            </div>

            <div className="wm2-season-brief">
              <span><Clock aria-hidden="true" /> 30 min de acesso</span>
              <span><Zap aria-hidden="true" /> 20 de energia</span>
              <span><LockKeyhole aria-hidden="true" /> Entrada em breve</span>
            </div>

            <p className="wm2-season-desc">{SEASON_MODES[seasonMode].desc}</p>

            <div className="wm2-season-maps">
              {SEASON_MODES[seasonMode].maps.map((map) => (
                <button
                  type="button"
                  key={map.name}
                  className="wm2-season-map"
                  onClick={() => flashNotice(`🔒 ${map.name} — a entrada será liberada em breve.`)}
                  title={`${map.name} · entrada em breve`}
                >
                  <span className="wm2-season-map__thumb"><img src={map.image} alt="" loading="lazy" draggable={false} /></span>
                  <span className="wm2-season-map__copy">
                    <strong>{map.name}</strong>
                    <small>{map.tag} · {map.level}</small>
                  </span>
                  <span className="wm2-season-map__lock"><LockKeyhole aria-hidden="true" /></span>
                </button>
              ))}
            </div>

            <div className="wm2-season-exchange">
              <span className="wm2-season-exchange__gem"><img src={crystalImg} alt="" draggable={false} /></span>
              <div>
                <strong>1 Cristal <i>→</i> 800 Ouro</strong>
                <small>Câmbio do Banco · prévia da Temporada</small>
              </div>
              <button type="button" disabled onClick={() => flashNotice("Conversão de cristais em ouro — em breve.")}>EM BREVE</button>
            </div>

            <p className="wm2-soon">Prévia visual: escolha Hunters ou Torre para ver os mapas. O acesso de 30 minutos por 20 de energia será liberado em breve.</p>
          </div> : <p className="wm2-soon">{tab} — em breve.</p>}

          {selected.id === "nissan_klow" ? (
            <button
              type="button"
              className="wm2-go"
              onClick={() => { const first = NISSAN_KLOW_VISIBLE_MAPS[0]; if (first) onTravelTo?.(first.id); }}
            >
              <Swords aria-hidden="true" /> Entrar em Rotas Continental
            </button>
          ) : tab === "Temporada" ? (
            <button type="button" className="wm2-go" disabled title="Entrada da temporada em breve">
              <LockKeyhole aria-hidden="true" /> Temporada · em breve
            </button>
          ) : (
            <button type="button" className="wm2-go" onClick={() => (onTravelTo ? onTravelTo("rota1") : onTravel())}><Swords aria-hidden="true" /> Ir para o Mapa</button>
          )}
        </aside>}
      </div>

      <footer className="wm2-foot">
        {selected.id === "nissan_klow" ? (
          <div className="wm2-season">
            <span className="wm2-season__icon"><img src={medalIcon} alt="" draggable={false} /></span>
            <div>
              <strong>Rotas Continental</strong>
              <em>Mapas numerados</em>
              <small><MapPin aria-hidden="true" /> 10 mapas · teleporte 5.000 de ouro</small>
            </div>
          </div>
        ) : (
          <div className="wm2-season">
            <span className="wm2-season__icon"><img src={medalIcon} alt="" draggable={false} /></span>
            <div>
              <strong>Temporada 01</strong>
              <em>Liga de Kanto</em>
              <small><Clock aria-hidden="true" /> {tab === "Temporada" ? "Acesso: 30 min por 20 de energia" : "Duração: 30 dias"}</small>
            </div>
          </div>
        )}
        {selected.id !== "nissan_klow" && (
          <div className="wm2-season__rewards">
            <strong>Recompensas da Temporada</strong>
            <div>{REWARDS.map((reward) => <span key={reward.label} title={reward.label}><img src={reward.image} alt={reward.label} draggable={false} /></span>)}</div>
          </div>
        )}
      </footer>
    </div>
  </div>;
}
