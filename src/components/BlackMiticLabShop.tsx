import type { Species } from "@/game/systems";
import {
  BLACK_MITIC_LAB_CATALOG, BLACK_MITIC_TICKET_PRICE, BLACK_MITIC_TICKET_QUANTITY,
  type BlackMiticLabEgg, type BlackMiticLabSpecies,
} from "@/game/blackMiticLab";
import eggImage from "@/assets/black-mitic-egg.webp";

type Props = {
  redCrystals: number;
  tickets: number;
  eggs: BlackMiticLabEgg[];
  busy: boolean;
  ready: boolean;
  message?: string;
  gifMap: Partial<Record<Species, string>>;
  onBuyTicket: () => void;
  onChoose: (species: BlackMiticLabSpecies) => void;
  onActivate: (id: string) => void;
};

export function BlackMiticLabShop(props: Props) {
  const disabled = props.busy || !props.ready;
  const button = { padding: "9px 12px", borderRadius: 6, border: "1px solid #c58bff", background: "#322045", color: "#f1dcff", fontWeight: 900, cursor: "pointer", fontSize: 11 };
  return <section aria-label="Loja BLACK MITIC" style={{ marginTop: 16, padding: 14, border: "1px solid #a975dd", borderRadius: 10, background: "linear-gradient(135deg,#21112c,#0a1522)", color: "#efe3ff" }}>
    <h3 style={{ color: "#d6a2ff", letterSpacing: 2, fontWeight: 900 }}>✦ POKÉMON BLACK MITIC</h3>
    <p style={{ fontSize: 11, lineHeight: 1.6, margin: "7px 0 12px" }}>
      Compre o Ticket Black Mitic e escolha seu Pokémon. Cada ovo custa <b>1 ticket</b>.
      Depois é só <b>ATIVAR</b>: ele vai direto para a Coleção, Nv. 100, com <b>7 traits aleatórios</b>.
      Sem stone nem espera.
    </p>
    <div style={{ padding: 12, border: "1px dashed #e296a4", borderRadius: 8, marginBottom: 12 }}>
      <strong>🎫 PACOTE · {BLACK_MITIC_TICKET_QUANTITY} TICKETS BLACK MITIC</strong>
      <p style={{ fontSize: 11, margin: "5px 0" }}>Preço do pacote: {BLACK_MITIC_TICKET_PRICE.toLocaleString("pt-BR")} Diamantes Vermelhos · Saldo: {props.redCrystals.toLocaleString("pt-BR")}</p>
      <p style={{ fontSize: 11, margin: "5px 0 8px", color: "#a4edbd" }}>Seus tickets: {props.tickets}</p>
      <button type="button" style={button} disabled={disabled || props.redCrystals < BLACK_MITIC_TICKET_PRICE} onClick={props.onBuyTicket}>
        {props.busy ? "PROCESSANDO…" : "COMPRAR 2 TICKETS · 3.000 DIAMANTES VERMELHOS"}
      </button>
    </div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(135px,1fr))", gap: 8 }}>
      {BLACK_MITIC_LAB_CATALOG.map((pokemon) => <article key={pokemon.species} style={{ padding: 10, textAlign: "center", borderRadius: 8, background: "#0005", border: "1px solid #a975dd66" }}>
        <img src={props.gifMap[pokemon.species as Species]} alt={pokemon.label} loading="lazy" style={{ width: 70, height: 70, objectFit: "contain", imageRendering: "pixelated", margin: "0 auto" }} />
        <h4 style={{ fontSize: 12, fontWeight: 900, margin: "5px 0" }}>{pokemon.label}</h4>
        <p style={{ fontSize: 10, color: "#c9a0eb", marginBottom: 7 }}>BLACK MITIC · 7 traits</p>
        <button type="button" style={button} disabled={disabled || props.tickets < 1 || props.eggs.length >= 6}
          onClick={() => props.onChoose(pokemon.species)}>COMPRAR OVO · 1 🎫</button>
      </article>)}
    </div>
    <h4 style={{ margin: "16px 0 8px", fontSize: 12, fontWeight: 900 }}>🥚 SEUS OVOS BLACK MITIC ({props.eggs.length}/6)</h4>
    {props.eggs.length === 0 && <p style={{ color: "#9e91b1", fontSize: 11 }}>Os ovos comprados aparecem aqui, prontos para ativar.</p>}
    {props.eggs.map((egg) => <div key={egg.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 8, padding: 8, border: "1px solid #a975dd66", borderRadius: 7 }}>
      <img src={eggImage} alt="Ovo Black Mitic" style={{ width: 48, height: 48, objectFit: "contain" }} />
      <span style={{ flex: 1, fontSize: 12 }}>{BLACK_MITIC_LAB_CATALOG.find((p) => p.species === egg.species)?.label} · 7 traits</span>
      <button type="button" style={button} disabled={disabled} onClick={() => props.onActivate(egg.id)}>ATIVAR → COLEÇÃO</button>
    </div>)}
    {!props.ready && <p role="status" style={{ fontSize: 11, marginTop: 8 }}>Aguarde sincronizar a loja com sua conta.</p>}
    {props.message && <p role="status" style={{ fontSize: 12, marginTop: 10, color: "#ffe3a2" }}>{props.message}</p>}
  </section>;
}
