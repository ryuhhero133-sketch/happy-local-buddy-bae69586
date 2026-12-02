// Overlay de STATUS do treinador — perfil, livros e bônus ativos.
// Não grava nada: ativação chama o mesmo useItem da mochila.
import { useState, type CSSProperties, type ReactNode } from "react";
import { BookGlyph, CloseGlyph, CrestGlyph, DiamondGlyph, HourglassGlyph, MoonGlyph, ShieldGlyph, StarGlyph, SwordGlyph } from "@/components/StatusGlyph";
import "./status-overlay.css";

type Buffs = {
  atk: number;
  def: number;
  expMult: number;
  expMultUntil?: number;
  orbMult?: number;
  orbUntil?: number;
  honeyUntil?: number;
  honeyRareUntil?: number;
};

type Farm = {
  active: boolean;
  busy: boolean;
  canActivate: boolean;
  hasReport: boolean;
  onToggle: () => void;
  onOpenReport: () => void;
};

export type StatusOverlayProps = {
  name: string;
  level: number;
  stars: number;
  xp: number;
  xpNeed: number;
  avatar: string;
  guildName?: string | null;
  guildImage?: string | null;
  items: Record<string, number>;
  buffs: Buffs;
  stats: { attack: number; resistance: number };
  welcomeUntil?: number;
  farm: Farm;
  onActivateBook: (id: string, qty?: number) => void;
  onClose: () => void;
};

const pct = (value: number | undefined) => Math.round((value ?? 0) * 100);
const owned = (items: Record<string, number>, id: string) => items[id] ?? 0;

function remaining(until: number | undefined, now: number) {
  const ms = (until ?? 0) - now;
  if (ms <= 0) return "";
  const totalMinutes = Math.ceil(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes.toString().padStart(2, "0")}min` : `${minutes}min`;
}

type BookCardData = {
  id: string;
  name: string;
  desc: string;
  color: string;
  per: number;
  level?: string;
  material?: boolean;
  negative?: boolean;
};

const ATTACK_BOOKS: BookCardData[] = [
  { id: "book_atk", name: "Livro de Ataque", desc: "Aumenta o dano total em +10% ao ativar.", color: "#ff8a8a", per: 10 },
  { id: "book_atk_purple", name: "Livro de Ataque Arcano", desc: "Aumenta o dano total em +8% ao ativar.", color: "#c9a0ff", per: 8, level: "Arcano", material: true },
  { id: "book_atk_gold", name: "Tratado de Guerra Real", desc: "Aumenta o dano total em +15% ao ativar.", color: "#ffe08a", per: 15, level: "Real", material: true },
];

const DEFENSE_BOOKS: BookCardData[] = [
  { id: "book_def", name: "Livro de Defesa", desc: "Reduz o dano recebido em 10% ao ativar.", color: "#8fd0ff", per: 10, negative: true },
  { id: "book_def_purple", name: "Livro de Defesa Arcana", desc: "Reduz o dano recebido em 8% ao ativar.", color: "#c9a0ff", per: 8, level: "Arcano", material: true, negative: true },
  { id: "book_def_gold", name: "Tratado de Defesa Real", desc: "Reduz o dano recebido em 15% ao ativar.", color: "#ffe08a", per: 15, level: "Real", material: true, negative: true },
];

const EXP_BOOKS = [
  { id: "book_exp", name: "Livro de EXP", desc: "+30% de EXP em batalhas por 1 hora.", color: "#9bf0b0", per: 30 },
  { id: "book_exp_big", name: "Livro de EXP Raro", desc: "+50% de EXP em batalhas por 1 hora.", color: "#7fe3ff", per: 50 },
  { id: "book_exp_max", name: "Livro de EXP Lendário", desc: "+100% de EXP em batalhas por 1 hora.", color: "#ffe08a", per: 100 },
];

export function StatusOverlay(p: StatusOverlayProps) {
  const [tab, setTab] = useState<"perfil" | "livros">("perfil");
  const now = Date.now();
  const atkBookPct = pct(p.buffs.atk);
  const defBookPct = pct(p.buffs.def);
  const statAtkPct = Math.round((p.stats.attack ?? 0) * 5);
  const statDefPct = Math.round((p.stats.resistance ?? 0) * 3);
  const welcomePct = (p.welcomeUntil ?? 0) > now ? 100 : 0;
  const totalAtkPct = atkBookPct + statAtkPct + welcomePct;
  const rawDefPct = defBookPct + statDefPct + welcomePct;
  const totalDefPct = Math.min(90, rawDefPct);
  const expBookActive = (p.buffs.expMultUntil ?? 0) > now;
  const expBookPct = expBookActive ? pct(p.buffs.expMult) : 0;
  const activeExpId = expBookActive ? (Math.abs((p.buffs.expMult ?? 0) - 0.30) < 0.001 ? "book_exp" : Math.abs((p.buffs.expMult ?? 0) - 0.50) < 0.001 ? "book_exp_big" : "book_exp_max") : null;
  const orbPct = (p.buffs.orbUntil ?? 0) > now ? pct(p.buffs.orbMult) : 0;
  const honeyPct = (p.buffs.honeyRareUntil ?? 0) > now ? 20 : (p.buffs.honeyUntil ?? 0) > now ? 10 : 0;
  const totalExpPct = expBookPct + orbPct + honeyPct;
  const expRemaining = remaining(p.buffs.expMultUntil, now);
  const expParts: string[] = [];
  if (expBookActive) expParts.push(`Livro +${expBookPct}%`);
  if (orbPct) expParts.push(`Orb +${orbPct}%`);
  if (honeyPct) expParts.push(`Mel +${honeyPct}%`);
  const expDetail = expParts.length
    ? `${expParts.join(" · ")}${expBookActive ? ` · ${expRemaining}` : ""}`
    : "Nenhum livro de EXP ativo";
  const atkOwned = ATTACK_BOOKS.reduce((sum, book) => sum + owned(p.items, book.id), 0);
  const defOwned = DEFENSE_BOOKS.reduce((sum, book) => sum + owned(p.items, book.id), 0);
  const expOwned = EXP_BOOKS.reduce((sum, book) => sum + owned(p.items, book.id), 0);
  const ownedBookTotal = atkOwned + defOwned + expOwned;
  const xpPct = Math.max(0, Math.min(100, (p.xp / Math.max(1, p.xpNeed)) * 100));
  const missing = Math.max(0, p.xpNeed - p.xp);

  const activate = (id: string, qty = 1) => {
    if (owned(p.items, id) <= 0) return;
    p.onActivateBook(id, qty);
  };

  return <div className="status-backdrop" onClick={(event) => { if (event.target === event.currentTarget) p.onClose(); }}>
    <section className="status-window" role="dialog" aria-modal="true" aria-label="Status do treinador">
      <header className="status-head">
        <div className="status-head__title"><span className="status-head__mark"><CrestGlyph size={34} /></span><div><small>IDLEMON REVO</small><strong>STATUS DO TREINADOR</strong></div></div>
        <button type="button" className="status-close" onClick={p.onClose} aria-label="Fechar status"><CloseGlyph size={18} /></button>
      </header>

      <nav className="status-tabs" aria-label="Seções do status">
        <button type="button" className={tab === "perfil" ? "is-on" : ""} aria-pressed={tab === "perfil"} onClick={() => setTab("perfil")}>
          <CrestGlyph size={15} /> PERFIL
        </button>
        <button type="button" className={tab === "livros" ? "is-on" : ""} aria-pressed={tab === "livros"} onClick={() => setTab("livros")}>
          <BookGlyph size={15} tone="#f3d38a" /> LIVROS <b>{ownedBookTotal}</b>
        </button>
      </nav>

      <div className="status-body">
        {tab === "perfil" ? <>
          <div className="status-identity">
            <div className="status-avatar"><img src={p.avatar} alt="Treinador" /></div>
            <div className="status-identity__copy">
              <h2>{p.name}</h2>
              <p>{p.guildName ? <>{p.guildImage && <img src={p.guildImage} alt="" />} {p.guildName}</> : "Viajante de Revo Emerald"}</p>
              <div className="status-level-row">
                <span className="status-level">Nível {p.level}</span>
                {p.stars > 0 && <span className="status-stars" title="Estrelas permanentes da jornada">{"★".repeat(Math.min(7, p.stars))}</span>}
                <div className="status-xp">
                  <span>XP {p.xp.toLocaleString("pt-BR")} / {p.xpNeed.toLocaleString("pt-BR")}</span>
                  <div><i style={{ width: `${xpPct}%` }} /></div>
                </div>
              </div>
              <small className="status-next">{missing > 0 ? `Faltam ${missing.toLocaleString("pt-BR")} XP para o Nv. ${p.level + 1}` : "Pronto para subir de nível!"}</small>
            </div>
          </div>

          <div className="status-stat-grid">
            <article className="status-stat" style={{ "--stat-color": "#ff8a8a" } as CSSProperties}>
              <span className="status-stat__glyph"><SwordGlyph size={26} tone="#ff8a8a" /></span><small>ATAQUE TOTAL</small><strong>+{totalAtkPct}%</strong>
              <em>Livros +{atkBookPct}% · Stats +{statAtkPct}%{welcomePct ? " · Boas-vindas +100%" : ""}</em>
            </article>
            <article className="status-stat" style={{ "--stat-color": "#8fd0ff" } as CSSProperties}>
              <span className="status-stat__glyph"><ShieldGlyph size={26} tone="#8fd0ff" /></span><small>DEFESA TOTAL</small><strong>-{totalDefPct}%</strong>
              <em>Livros -{defBookPct}% · Stats -{statDefPct}%{welcomePct ? " · Boas-vindas +100%" : ""} · máx. 90%</em>
            </article>
            <article className="status-stat" style={{ "--stat-color": "#9bf0b0" } as CSSProperties}>
              <span className="status-stat__glyph"><StarGlyph size={26} tone="#9bf0b0" /></span><small>EXP ATIVO</small><strong>+{totalExpPct}%</strong>
              <em>{expDetail}</em>
            </article>
          </div>

          <div className="status-book-summary">
            <button type="button" onClick={() => setTab("livros")}>
              <span className="status-book-summary__glyph"><BookGlyph size={32} tone="#ff8a8a" /></span>
              <span><strong>Livros de Ataque</strong><small>{atkOwned} no inventário · +{atkBookPct}% ativo</small></span>
              <b>ABRIR</b>
            </button>
            <button type="button" onClick={() => setTab("livros")}>
              <span className="status-book-summary__glyph"><BookGlyph size={32} tone="#8fd0ff" /></span>
              <span><strong>Livros de Defesa</strong><small>{defOwned} no inventário · -{defBookPct}% ativo</small></span>
              <b>ABRIR</b>
            </button>
            <button type="button" onClick={() => setTab("livros")}>
              <span className="status-book-summary__glyph"><BookGlyph size={32} tone="#9bf0b0" /></span>
              <span><strong>Livros de EXP</strong><small>{expOwned} no inventário · {expBookActive ? `+${expBookPct}% ativo` : "nenhum ativo"}</small></span>
              <b>ABRIR</b>
            </button>
          </div>

          <section className="status-farm">
            <div className="status-farm__head"><span className="status-farm__glyph"><MoonGlyph size={24} /></span><div><strong>Farm Offline · VIP GOLD</strong><small>Até 4 horas com o jogo fechado.</small></div></div>
            <p>Batalhe por 30s para medir seu ritmo e salve antes de sair. Ao voltar, veja ouro, itens e XP do treinador e do líder.</p>
            <div className="status-farm__actions">
              <button type="button" className="status-btn status-btn--gold" disabled={p.farm.busy || (!p.farm.active && !p.farm.canActivate)} onClick={p.farm.onToggle}>
                {p.farm.busy ? "Salvando…" : p.farm.active ? "Desativar Farm Offline" : "Ativar Farm Offline"}
              </button>
              {p.farm.hasReport && <button type="button" className="status-btn status-btn--muted" onClick={p.farm.onOpenReport}>Última coleta</button>}
            </div>
          </section>
        </> : <>
          <div className="status-book-note">
            <span className="status-book-note__glyph"><BookGlyph size={24} tone="#9fd8ff" /></span>
            <p><strong>Ative seus livros</strong> para aplicar o bônus permanente. Cada ativação consome 1 livro do inventário.</p>
          </div>

          <div className="status-book-headline">
            <span><SwordGlyph size={13} tone="#ff8a8a" /> Ataque <b>+{atkBookPct}%</b></span>
            <span><ShieldGlyph size={13} tone="#8fd0ff" /> Defesa <b>-{defBookPct}%</b></span>
            <span><StarGlyph size={13} tone="#9bf0b0" /> EXP <b>+{totalExpPct}%</b></span>
          </div>

          <BookSection title="Livros de Ataque" icon={<SwordGlyph size={17} tone="#ff8a8a" />} color="#ff8a8a" sign="+" totalPct={atkBookPct} ownedTotal={atkOwned} books={ATTACK_BOOKS} items={p.items} onActivate={activate} />
          <BookSection title="Livros de Defesa" icon={<ShieldGlyph size={17} tone="#8fd0ff" />} color="#8fd0ff" sign="-" totalPct={defBookPct} ownedTotal={defOwned} books={DEFENSE_BOOKS} items={p.items} onActivate={activate} />

          <section className="status-books">
            <header className="status-books__head">
              <span className="status-books__icon" style={{ "--book-color": "#9bf0b0" } as CSSProperties}><StarGlyph size={17} tone="#9bf0b0" /></span>
              <div><strong>Livros de EXP</strong><small>{expOwned} no inventário · {expBookActive ? `+${expBookPct}% ativo por ${expRemaining}` : "nenhum ativo"}</small></div>
            </header>
            <div className="status-book-list">
              {EXP_BOOKS.map((book) => {
                const quantity = owned(p.items, book.id);
                const isActiveBook = activeExpId === book.id;
                return <article className="status-book" key={book.id} style={{ "--book-color": book.color } as CSSProperties}>
                  <span className="status-book__art"><BookGlyph size={30} tone={book.color} /></span>
                  <div className="status-book__copy">
                    <strong>{book.name}</strong>
                    <p>{book.desc}</p>
                    <div className="status-book__meta">
                      <span>Tenho <b>{quantity}</b></span>
                      <span>+{book.per}% EXP</span>
                      {isActiveBook && <span className="is-active">Ativo: +{expBookPct}%</span>}
                    </div>
                  </div>
                  <div className="status-book__actions">
                    <button type="button" className="status-btn status-btn--green" disabled={quantity < 1 || expBookActive} onClick={() => activate(book.id)}>
                      {isActiveBook ? "ATIVO" : expBookActive ? "OUTRO ATIVO" : "ATIVAR"}
                    </button>
                  </div>
                </article>;
              })}
            </div>
            {expBookActive && <p className="status-book-hint"><HourglassGlyph size={13} /> Um livro de EXP fica ativo por 1 hora. Restam {expRemaining}.</p>}
          </section>
        </>}
      </div>

      <footer className="status-foot">
        <span><DiamondGlyph size={9} /> Bônus de atributos permanentes · EXP por 1 hora</span>
        <button type="button" className={tab === "perfil" ? "is-on" : ""} onClick={() => setTab(tab === "perfil" ? "livros" : "perfil")}>
          {tab === "perfil" ? "VER LIVROS" : "VOLTAR AO PERFIL"}
        </button>
      </footer>
    </section>
  </div>;
}

function BookSection({ title, icon, color, sign, totalPct, ownedTotal, books, items, onActivate }: {
  title: string;
  icon: ReactNode;
  color: string;
  sign: "+" | "-";
  totalPct: number;
  ownedTotal: number;
  books: BookCardData[];
  items: Record<string, number>;
  onActivate: (id: string, qty?: number) => void;
}) {
  return <section className="status-books">
    <header className="status-books__head">
      <span className="status-books__icon" style={{ "--book-color": color } as CSSProperties}>{icon}</span>
      <div><strong>{title}</strong><small>{ownedTotal} no inventário · {sign}{totalPct}% ativo</small></div>
    </header>
    <div className="status-book-list">
      {books.map((book) => {
        const quantity = owned(items, book.id);
        return <article className="status-book" key={book.id} style={{ "--book-color": book.color } as CSSProperties}>
          <span className="status-book__art"><BookGlyph size={30} tone={book.color} /></span>
          <div className="status-book__copy">
            <strong>{book.name} {book.level && <em>{book.level}</em>}</strong>
            <p>{book.desc}{book.material ? " Também pode ser usado na aba Melhorias." : ""}</p>
            <div className="status-book__meta">
              <span>Tenho <b>{quantity}</b></span>
              <span>{sign}{book.per}% cada</span>
              {totalPct > 0 && <span className="is-active">Bônus ativo: {sign}{totalPct}%</span>}
            </div>
          </div>
          <div className="status-book__actions">
            <button type="button" className="status-btn status-btn--green" disabled={quantity < 1} onClick={() => onActivate(book.id, 1)}>ATIVAR 1</button>
            {quantity > 1 && <button type="button" className="status-btn status-btn--gold" onClick={() => onActivate(book.id, quantity)}>
              ATIVAR TODOS ({quantity})
            </button>}
          </div>
        </article>;
      })}
    </div>
  </section>;
}
