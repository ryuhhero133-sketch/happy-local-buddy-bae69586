import { useCallback, useEffect, useRef, useState } from "react";
import { CLIENT_BUILD, isClientOutdated, parseVersionFile } from "@/lib/clientBuild";

const AUTO_RELOAD_GUARD_KEY = "rubym.clientUpdate.lastAutoReloadAt";
const AUTO_RELOAD_GUARD_MS = 5 * 60_000;
const CHECK_INTERVAL_MS = 10 * 60_000;
const VISIBILITY_THROTTLE_MS = 60_000;
const VERSION_TIMEOUT_MS = 5_000;

type ClientVersionState = {
  outdated: boolean;
  minBuild: number | null;
};

/**
 * Consulta /version.json (arquivo estático, sem banco) no máximo a cada
 * 10 min e ao voltar para a aba. Não cria consultas por heartbeat.
 */
export function useClientVersion(enabled: boolean) {
  const [state, setState] = useState<ClientVersionState>({ outdated: false, minBuild: null });
  const lastAttemptRef = useRef(0);
  const inFlightRef = useRef(false);

  const check = useCallback(async () => {
    if (!enabled || typeof window === "undefined" || inFlightRef.current) return;
    inFlightRef.current = true;
    lastAttemptRef.current = Date.now();
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeout = controller
      ? window.setTimeout(() => controller.abort(), VERSION_TIMEOUT_MS)
      : 0;
    try {
      const response = await fetch("/version.json", {
        cache: "no-store",
        headers: { Accept: "application/json" },
        signal: controller?.signal,
      });
      if (!response.ok) return;
      const parsed = parseVersionFile(await response.json());
      if (!parsed) return;
      setState({ outdated: isClientOutdated(parsed.minBuild), minBuild: parsed.minBuild });
    } catch {
      // Offline / deploy sem version.json: tenta de novo no próximo ciclo.
    } finally {
      if (timeout) window.clearTimeout(timeout);
      inFlightRef.current = false;
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    void check();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, CHECK_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastAttemptRef.current < VISIBILITY_THROTTLE_MS) return;
      void check();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onVisibility);
    };
  }, [enabled, check]);

  return { ...state, check };
}

function readLastAutoReload(): number {
  try {
    const value = Number(sessionStorage.getItem(AUTO_RELOAD_GUARD_KEY) ?? 0);
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}

function markAutoReload(): void {
  try {
    sessionStorage.setItem(AUTO_RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
}

type Props = {
  enabled: boolean;
  /** Liga o mesmo fluxo do GameRestartPrompt (salva, confirma e recarrega). */
  onRequestUpdate: (version: number) => void;
};

/**
 * Versionamento obrigatório do cliente.
 *
 * - Se o minBuild do /version.json for maior que CLIENT_BUILD, dispara uma
 *   única atualização automática (o GameRestartPrompt salva antes de recarregar).
 * - Se a página voltar ainda desatualizada, NÃO entra em loop: mostra um
 *   aviso manual e deixa o jogador decidir quando recarregar.
 * - O servidor também rejeita heartbeats de builds antigos, então uma aba
 *   esquecida não gera WAL/fan-out para sempre.
 */
export function ClientUpdateGate({ enabled, onRequestUpdate }: Props) {
  const { outdated, minBuild } = useClientVersion(enabled);
  const [manualRequired, setManualRequired] = useState(false);
  const requestedRef = useRef(false);
  const manualAttemptRef = useRef(0);
  const requestRef = useRef(onRequestUpdate);
  requestRef.current = onRequestUpdate;

  useEffect(() => {
    if (!enabled || !outdated || minBuild === null) {
      setManualRequired(false);
      return;
    }
    if (requestedRef.current) return;
    requestedRef.current = true;

    const last = readLastAutoReload();
    if (Date.now() - last < AUTO_RELOAD_GUARD_MS) {
      // Já tentamos recarregar há pouco e o bundle ainda é antigo:
      // não recarrega de novo sozinho para não criar loop.
      setManualRequired(true);
      return;
    }
    markAutoReload();
    requestRef.current(minBuild);
  }, [enabled, outdated, minBuild]);

  if (!enabled || !outdated || minBuild === null || !manualRequired) return null;

  return (
    <div
      role="alert"
      data-client-update
      style={{
        position: "fixed",
        left: "50%",
        bottom: 18,
        transform: "translateX(-50%)",
        zIndex: 40000,
        width: "min(560px, calc(100vw - 24px))",
        padding: "14px 16px",
        borderRadius: 14,
        border: "2px solid #f5cf6b",
        background: "linear-gradient(160deg, #1b2435, #0f1420)",
        color: "#fff",
        boxShadow: "0 18px 50px rgba(0,0,0,.55)",
        display: "flex",
        gap: 12,
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
      }}
    >
      <div style={{ flex: "1 1 260px", lineHeight: 1.45 }}>
        <strong style={{ display: "block", color: "#ffe18b", fontSize: 15 }}>
          Atualização necessária
        </strong>
        <span style={{ fontSize: 13, color: "#d9e2f2" }}>
          Seu jogo está em uma versão antiga. Salve e recarregue para continuar jogando com
          segurança.
        </span>
        <small style={{ display: "block", marginTop: 4, color: "#8fa3bf", fontSize: 11 }}>
          build {CLIENT_BUILD} · mínimo {minBuild}
        </small>
      </div>
      <button
        type="button"
        onClick={() => {
          manualAttemptRef.current += 1;
          setManualRequired(false);
          requestRef.current(minBuild + manualAttemptRef.current);
        }}
        style={{
          minHeight: 44,
          padding: "8px 18px",
          borderRadius: 10,
          border: "1px solid #a4cbb5",
          background: "#e4f2e8",
          color: "#32634d",
          fontWeight: 900,
          cursor: "pointer",
        }}
      >
        Atualizar agora
      </button>
    </div>
  );
}
