// Fixture local, sem Supabase e sem compras reais. Não é uma rota do jogo.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { BlackMiticLabShop } from "../../src/components/BlackMiticLabShop";
import type { BlackMiticLabEgg, BlackMiticLabSpecies } from "../../src/game/blackMiticLab";
import { assetUrlFromJson } from "../../src/lib/assetUrl";
import charizardGif from "../../src/assets/charizard.gif";
import dragoniteGif from "../../src/assets/dragonite.gif";
import raichuAsset from "../../src/assets/raichu.gif.asset.json";
import laprasAsset from "../../src/assets/lapras.gif.asset.json";
import blastoiseAsset from "../../src/assets/blastoise.gif.asset.json";
import gengarSheet from "../../src/assets/Gengar.png";
import charizardSheet from "../../src/ambiente/mascara colisao/mapa original/pok-orange/Charizard.png";
import charizardShinySheet from "../../src/ambiente/map/zonas/charizard_shiny.png";

const gifMap = {
  charizard: charizardGif,
  dragonite: dragoniteGif,
  raichu: assetUrlFromJson(raichuAsset),
  lapras: assetUrlFromJson(laprasAsset),
  blastoise: assetUrlFromJson(blastoiseAsset),
};
const sheetMap = {
  charizard: charizardSheet,
  charizard_shiny: charizardShinySheet,
  gengar: gengarSheet,
};
const initialEggs: BlackMiticLabEgg[] = [
  { id: "egg-lapras", species: "lapras" },
  { id: "egg-legacy-venusaur", species: "venusaur" },
];

function ShopPreview({ compact = false }: { compact?: boolean }) {
  const [tickets, setTickets] = useState(3);
  const [red, setRed] = useState(6_000);
  const [message, setMessage] = useState("");
  const [purchased, setPurchased] = useState(compact ? 30 : 2);
  const [eggs, setEggs] = useState<BlackMiticLabEgg[]>(compact ? [] : initialEggs);
  const buy = () => {
    if (red < 3_000) return setMessage("Saldo insuficiente para o pacote.");
    setRed(value => value - 3_000);
    setTickets(value => value + 2);
    setMessage("Prévia: 2 tickets adicionados (sem chamada ao servidor).");
  };
  const choose = (species: BlackMiticLabSpecies) => {
    if (tickets < 1) return setMessage("Prévia: compre tickets primeiro.");
    setTickets(value => value - 1);
    setPurchased(value => value + 1);
    setEggs(value => [...value, { id: `egg-${Date.now()}`, species }]);
    setMessage(`Prévia: ovo de ${species} adicionado (sem chamada ao servidor).`);
  };
  const activate = (id: string) => {
    setEggs(value => value.filter(egg => egg.id !== id));
    setMessage("Prévia: ovo ativado (sem chamada ao servidor).");
  };
  return (
    <BlackMiticLabShop
      redCrystals={red} tickets={tickets} eggs={eggs} purchased={purchased} busy={false} ready
      message={compact ? "" : message} gifMap={gifMap} sheetMap={sheetMap}
      onBuyTicket={buy} onChoose={choose} onActivate={activate}
    />
  );
}

createRoot(document.getElementById("shop-full")!).render(<ShopPreview />);
createRoot(document.getElementById("shop-compact")!).render(<ShopPreview compact />);
