import type { CSSProperties } from "react";
import { SPECIES_BASE, type Species } from "@/game/systems";
import {
  BLACK_MITIC_LAB_CATALOG, BLACK_MITIC_LAB_LIMIT, BLACK_MITIC_LEADER_BONUS_PCT,
  BLACK_MITIC_TICKET_PRICE, BLACK_MITIC_TICKET_QUANTITY,
  blackMiticLabSpeciesLabel, type BlackMiticLabEgg, type BlackMiticLabSpecies,
} from "@/game/blackMiticLab";
import eggImage from "@/assets/black-mitic-lab/black-mitic-egg.webp";
import ultraBallImage from "@/assets/black-mitic-lab/ball-ultra.webp";
import "./BlackMiticLabShop.css";

type Props = {
  redCrystals: number;
  tickets: number;
  eggs: BlackMiticLabEgg[];
  purchased: number;
  busy: boolean;
  ready: boolean;
  message?: string;
  gifMap: Partial<Record<Species, string>>;
  sheetMap?: Partial<Record<Species, string>>;
  onBuyTicket: () => void;
  onChoose: (species: BlackMiticLabSpecies) => void;
  onActivate: (id: string) => void;
};

const ACCENTS: Record<BlackMiticLabSpecies, string> = {
  charizard: "#f9a35c", charizard_shiny: "#c6a0ff", raichu: "#ffdc78",
  dragonite: "#8fdcb8", lapras: "#7ed6f4", gengar: "#cba1ff", blastoise: "#83bdf5",
};

export function BlackMiticLabShop(props: Props) {
  const disabled = props.busy || !props.ready;
  const limitReached = props.purchased >= BLACK_MITIC_LAB_LIMIT;
  const canBuyTickets = !disabled && !limitReached && props.redCrystals >= BLACK_MITIC_TICKET_PRICE;
  const canChooseEgg = !disabled && !limitReached && props.tickets >= 1 && props.eggs.length < 6;

  return (
    <div className="black-mitic-lab-shell">
    <section className="black-mitic-lab" aria-label="Loja BLACK MITIC">
      <header className="black-mitic-lab__header">
        <div className="black-mitic-lab__emblem"><img src={ultraBallImage} alt="" /></div>
        <div className="black-mitic-lab__title">
          <span className="black-mitic-lab__eyebrow">LABORATÓRIO · COLEÇÃO ESPECIAL</span>
          <h3>ESCOLHA SEU BLACK MITIC</h3>
          <p>Seu Pokémon. Seu ovo. Uma nova coleção.</p>
        </div>
        <span className="black-mitic-lab__seal">
          <img src={eggImage} alt="" /> 7 TRAITS
        </span>
      </header>

      <div className="black-mitic-lab__offer">
        <div className="black-mitic-lab__offer-art" aria-hidden="true">
          <span className="black-mitic-lab__art-ring" />
          <img src={eggImage} alt="" />
          <span>BLACK MITIC EGG</span>
        </div>
        <div className="black-mitic-lab__offer-copy">
          <span className="black-mitic-lab__eyebrow">PACOTE DE TICKETS</span>
          <h4><img src={ultraBallImage} alt="" /> {BLACK_MITIC_TICKET_QUANTITY} Tickets Black Mitic</h4>
          <p>Troque cada ticket por <b>1 ovo da espécie escolhida</b>. Limite: <b>{BLACK_MITIC_LAB_LIMIT} Black Mitic por conta</b>.</p>
          <div className="black-mitic-lab__price">
            <strong>{BLACK_MITIC_TICKET_PRICE.toLocaleString("pt-BR")}</strong>
            <span>DIAMANTES<br />VERMELHOS</span>
          </div>
          <button type="button" className="black-mitic-lab__button black-mitic-lab__button--gold"
            disabled={!canBuyTickets} onClick={props.onBuyTicket}
            aria-label={`Comprar ${BLACK_MITIC_TICKET_QUANTITY} Tickets Black Mitic por ${BLACK_MITIC_TICKET_PRICE.toLocaleString("pt-BR")} Diamantes Vermelhos`}>
            <img src={ultraBallImage} alt="" />
            {props.busy ? "PROCESSANDO…" : "COMPRAR 2 TICKETS"}
          </button>
        </div>
      </div>

      <div className="black-mitic-lab__wallet" aria-label="Seus saldos">
        <span><i className="black-mitic-lab__diamond" aria-hidden="true" /> Diamantes <b>{props.redCrystals.toLocaleString("pt-BR")}</b></span>
        <span><img src={ultraBallImage} alt="" /> Tickets <b>{props.tickets}</b></span>
        <span>Black Mitic <b>{props.purchased}/{BLACK_MITIC_LAB_LIMIT}</b></span>
      </div>
      {limitReached && (
        <p className="black-mitic-lab__status black-mitic-lab__status--limit" role="status">
          Limite de {BLACK_MITIC_LAB_LIMIT} Black Mitic por conta atingido. Ative os ovos restantes;
          novas compras estão bloqueadas.
        </p>
      )}
      <div className="black-mitic-lab__section-heading">
        <h4>POKÉMON DISPONÍVEIS</h4>
        <span className={limitReached ? "is-limit" : undefined}>{props.purchased}/{BLACK_MITIC_LAB_LIMIT} BLACK MITIC</span>
      </div>
      <p className="black-mitic-lab__hint">
        Todos são Black Mitic, Nv. 100, com <b>7 traits aleatórios</b>. Ative o ovo e receba
        na Coleção — <b>sem stone e sem espera</b>. Limite vitalício de <b>{BLACK_MITIC_LAB_LIMIT} por conta</b>,
        contando também os já ativados.
      </p>
      <p className="black-mitic-lab__hint black-mitic-lab__hint--legend">
        <b>Ouro</b> e <b>XP</b> = bônus de líder da raridade Black Mitic
        (+{BLACK_MITIC_LEADER_BONUS_PCT}% cada), antes de traits e sinergias ·
        <b> Poder</b> = soma dos atributos base.
      </p>

      <div className="black-mitic-lab__grid">
        {BLACK_MITIC_LAB_CATALOG.map((pokemon) => {
          const sheet = props.sheetMap?.[pokemon.species as Species];
          const shiny = pokemon.species.endsWith("_shiny");
          const base = SPECIES_BASE[pokemon.species as Species];
          const power = base.hp + base.atk + base.def + base.spa + base.spd + base.spe;
          return (
            <article key={pokemon.species} className="black-mitic-lab__card" data-species={pokemon.species}
              style={{ "--bm-accent": ACCENTS[pokemon.species] } as CSSProperties}>
              <span className={`black-mitic-lab__tag${shiny ? " black-mitic-lab__tag--shiny" : ""}`}>
                {shiny ? "✦ SHINY" : "BLACK MITIC"}
              </span>
              <div className="black-mitic-lab__stage">
                {sheet ? <span role="img" aria-label={pokemon.label} className="black-mitic-lab__sheet"
                  style={{ backgroundImage: `url("${sheet}")` }} />
                  : <img className="black-mitic-lab__pokemon" src={props.gifMap[pokemon.species as Species] || eggImage}
                    alt={pokemon.label} loading="lazy" />}
                <img className="black-mitic-lab__egg-mark" src={eggImage} alt="" />
              </div>
              <h5>{pokemon.label}</h5>
              <p className="black-mitic-lab__traits"><span aria-hidden="true">✦</span> 7 traits <span>· Nv. 100</span></p>
              <div className="black-mitic-lab__stats" aria-label={`Valores de referência de ${pokemon.label}`}>
                <div title="Bônus de ouro como líder Black Mitic (raridade mythic shiny)">
                  <span>OURO</span><b>+{BLACK_MITIC_LEADER_BONUS_PCT}%</b>
                </div>
                <div title="Bônus de XP como líder Black Mitic (raridade mythic shiny)">
                  <span>XP</span><b>+{BLACK_MITIC_LEADER_BONUS_PCT}%</b>
                </div>
                <div title="Poder base total da espécie">
                  <span>PODER</span><b>{power.toLocaleString("pt-BR")}</b>
                </div>
              </div>
              <button type="button" className="black-mitic-lab__button"
                disabled={!canChooseEgg} onClick={() => props.onChoose(pokemon.species)}
                aria-label={`Comprar ovo de ${pokemon.label} por 1 ticket`}>
                <img src={ultraBallImage} alt="" /><span>COMPRAR OVO <small>1 TICKET</small></span>
              </button>
            </article>
          );
        })}
      </div>

      <div className="black-mitic-lab__section-heading black-mitic-lab__section-heading--eggs">
        <h4><img src={eggImage} alt="" /> SEUS OVOS BLACK MITIC</h4><span>{props.eggs.length}/6</span>
      </div>
      {props.eggs.length === 0 ? (
        <div className="black-mitic-lab__empty"><img src={eggImage} alt="" />
          <p>Seu próximo Black Mitic começa aqui.<span>Escolha um Pokémon acima para receber seu ovo.</span></p>
        </div>
      ) : (
        <div className="black-mitic-lab__owned">
          {props.eggs.map((egg) => <div className="black-mitic-lab__owned-egg" key={egg.id}>
            <img src={eggImage} alt="Ovo Black Mitic" />
            <div><strong>{blackMiticLabSpeciesLabel(egg.species)}</strong><span>7 traits · Pronto para ativar</span></div>
            <button type="button" className="black-mitic-lab__button black-mitic-lab__button--activate"
              disabled={disabled} onClick={() => props.onActivate(egg.id)}
              aria-label={`Ativar ovo de ${blackMiticLabSpeciesLabel(egg.species)}`}>
              ATIVAR <span aria-hidden="true">→</span> COLEÇÃO
            </button>
          </div>)}
        </div>
      )}
      {!props.ready && <p className="black-mitic-lab__status" role="status">Aguarde sincronizar a loja com sua conta.</p>}
      {props.message && <p className="black-mitic-lab__status" role="status">{props.message}</p>}
    </section>
    </div>
  );
}
