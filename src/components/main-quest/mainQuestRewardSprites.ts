import pokeball from "@/assets/items/icon-pokeball.webp";
import greatball from "@/assets/items/icon-greatball.webp";
import potion from "@/assets/items/icon-potion.webp";
import revive from "@/assets/items/icon-revive.webp";
import morango from "@/assets/materials/morango.webp";
import fruit from "@/assets/comida/fruit_apple.png";
import orbMinor from "@/assets/main-quest/reward-orb-minor.webp";
import orbTeam from "@/assets/main-quest/reward-orb-team.webp";
import juice from "@/assets/main-quest/reward-juice.svg";
import meal from "@/assets/main-quest/reward-meal.svg";

// Existing item sprites, including exact local copies of the hosted orb art.
// Suco/Refeição have no dedicated bitmap in the project: small individual SVGs.
export const MAIN_QUEST_REWARD_SPRITES: Record<string, string> = {
  pokeball, greatball, potion, revive, morango, fruta: fruit,
  orb_xp_minor: orbMinor, orb_team: orbTeam, suco: juice, refeicao: meal,
};
