// Local-only marketplace fixture: no auth, save, RPC or real listing.
import { createRoot } from "react-dom/client";
import { MarketplacePanel } from "../../src/components/marketplace/MarketplacePanel";
import type { MarketplaceData } from "../../src/components/marketplace/marketplaceModel";
import potion from "../../src/assets/items/icon-potion.webp";

const now = new Date().toISOString();
const data: MarketplaceData = {
  total: 2,
  listings: [
    { id: "preview-red", seller_id: "other", seller_name: "Aurora", kind: "item", item_id: "potion", qty: 5, price: 25, currency: "redcrystal", created_at: now, pet_data: null },
    { id: "preview-gold", seller_id: "other", seller_name: "Bento", kind: "item", item_id: "potion", qty: 2, price: 300, currency: "gold", created_at: now, pet_data: null },
  ],
  mine: [], payouts: [],
};
const ok = async () => true;
createRoot(document.getElementById("root")!).render(<MarketplacePanel
  userId="preview"
  items={{ cr_red: 37, potion: 8 }}
  bank={{ gold: 1250, crystals: 40 }}
  pets={[]} activeUids={[]} restingUids={[]}
  pokemonImages={{}} sheetImages={{}}
  itemImages={{ potion }}
  npcPrices={{ potion: 40 }}
  initialData={data}
  load={async () => data}
  onClose={() => undefined}
  onListItem={ok} onListPokemon={ok} onBuy={ok} onCancel={ok} onClaim={ok}
  onNpcSell={() => undefined}
/>);
