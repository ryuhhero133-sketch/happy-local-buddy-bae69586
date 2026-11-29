import { useCallback, useEffect, useState } from "react";
import bannerImage from "@/ambiente/Login e reload/w.jpg";

const DISMISS_KEY = "rubym.christmasEventBanner.dismissed.v1";

type Props = {
  enabled: boolean;
};

/**
 * Banner de entrada do evento de Natal.
 *
 * - aparece depois que o jogador já entrou e escolheu o inicial;
 * - o fechamento vale para a sessão da aba (sessionStorage), sem reaparecer
 *   a cada troca de mapa ou re-render;
 * - fecha por clique no botão do canto direito, no fundo ou Esc.
 */
export function ChristmasEventBanner({ enabled }: Props) {
  const [open, setOpen] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return sessionStorage.getItem(DISMISS_KEY) !== "1";
    } catch {
      return true;
    }
  });

  const close = useCallback(() => {
    setOpen(false);
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* armazenamento indisponível */
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, close]);

  if (!enabled || !open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Christmas Season — evento iniciado"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 32000,
        display: "grid",
        placeItems: "center",
        padding: 18,
        background: "rgba(3, 6, 15, .78)",
        backdropFilter: "blur(5px)",
      }}
      onClick={close}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        style={{
          position: "relative",
          width: "min(1000px, 96vw)",
          borderRadius: 18,
          overflow: "hidden",
          border: "2px solid #f5cf6b",
          boxShadow: "0 24px 80px rgba(0,0,0,.72), 0 0 45px rgba(245,207,107,.25)",
          background: "#0b1020",
        }}
      >
        <img
          src={bannerImage}
          alt="Christmas Season — evento iniciado, dia 01"
          style={{ display: "block", width: "100%", height: "auto" }}
        />
        <button
          type="button"
          onClick={close}
          aria-label="Fechar banner de Natal"
          style={{
            position: "absolute",
            top: 10,
            right: 10,
            minHeight: 38,
            padding: "0 14px",
            borderRadius: 999,
            border: "1px solid rgba(255,255,255,.55)",
            background: "rgba(8,10,18,.78)",
            color: "#fff",
            fontWeight: 900,
            fontSize: 12,
            letterSpacing: 1,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 8,
            backdropFilter: "blur(6px)",
          }}
        >
          FECHAR <span aria-hidden>✕</span>
        </button>
      </div>
    </div>
  );
}
