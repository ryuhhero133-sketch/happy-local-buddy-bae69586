import sunset from "@/assets/main-quest/banner-sunset.webp";
import forest from "@/assets/main-quest/banner-forest.webp";
import guardian from "@/assets/main-quest/banner-guardian.webp";
import safari from "@/assets/main-quest/banner-safari.webp";
import ancestral from "@/assets/main-quest/banner-ancestral.webp";
import ruby from "@/assets/main-quest/banner-ruby.webp";
import type { MainQuestThemeId } from "./mainQuestPresentation";

export type MainQuestTheme = {
  title: string; subtitle: string; banner: string; bannerHeight: number; accent: string; muted: string;
};
// Art direction only. These titles do not create quests or change saga IDs.
export const MAIN_QUEST_THEMES: Record<MainQuestThemeId, MainQuestTheme> = {
  sunset: {
    title: "O Treinador que Nunca Voltou", subtitle: "Toda grande jornada começa com uma promessa.",
    banner: sunset, bannerHeight: 301, accent: "#f5bd6f", muted: "#64432c",
  },
  forest: {
    title: "A Floresta sem Memórias", subtitle: "Algumas verdades jamais devem desaparecer…",
    banner: forest, bannerHeight: 506, accent: "#a8e782", muted: "#354f46",
  },
  guardian: {
    title: "O Último Guardião", subtitle: "Até as pedras guardam aquilo que o tempo esqueceu.",
    banner: guardian, bannerHeight: 444, accent: "#e9bd9b", muted: "#544d60",
  },
  safari: {
    title: "O Segredo da Zona Safari", subtitle: "Há segredos que só a natureza sabe contar.",
    banner: safari, bannerHeight: 515, accent: "#82ead9", muted: "#285b55",
  },
  ancestral: {
    title: "A Traição Ancestral", subtitle: "Nem toda lembrança resiste à escuridão.",
    banner: ancestral, bannerHeight: 486, accent: "#dc9aff", muted: "#46285d",
  },
  ruby: {
    title: "Caverna Ruby", subtitle: "Uma luz antiga ainda pulsa sob a montanha.",
    banner: ruby, bannerHeight: 500, accent: "#ff9294", muted: "#6d3045",
  },
};
