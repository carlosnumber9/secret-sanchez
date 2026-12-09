import { browserDebug } from "@/lib/browser-debug";
import { useBrowserDebug } from "@/lib/use-browser-debug";
import { Button } from "@/components/ui/button";
import { useCallback, useEffect, useRef, useState } from "react";
import { requestReveal, RevealRequestError, type RevealPreparation } from "@/lib/reveal-client";
import { revealMemory } from "@/lib/reveal-memory";
import { createRevealRequests } from "@/lib/reveal-requests";
import RevealPresentation from "./RevealPresentation";

type RevealState =
  | { status: "loading" }
  | { status: "invalid"; message: string }
  | { status: "ready" | "opening"; details: RevealPreparation }
  | { status: "open"; details: RevealPreparation; receiverName: string }
  | { status: "error"; phase: "resolve"; message: string }
  | { status: "error"; phase: "open"; details: RevealPreparation; message: string };

export default function RevealGift() {
  useBrowserDebug("RevealGift");
  const [state, setState] = useState<RevealState>({ status: "loading" });
  useEffect(() => { browserDebug("reveal.state", { status: state.status }); }, [state.status]);
  const token = useRef<string | null>(null);
  const generation = useRef(0);
  const requests = useRef(createRevealRequests(() => ({
    token: token.current, entry: window.history.state?.index,
    path: window.location.pathname, search: window.location.search
  })));

  const perform = useCallback(async (phase: "resolve" | "open", details?: RevealPreparation): Promise<{ receiverName: string; isCurrent: () => boolean } | null> => {
    const operationGeneration = generation.current;
    const request = requests.current.begin();
    if (!request) { setState({ status: "invalid", message: "Este enlace no parece válido." }); return null; }
    const timeout = window.setTimeout(request.abort, 12_000);
    setState(phase === "resolve" ? { status: "loading" } : { status: "opening", details: details! });
    try {
      if (phase === "resolve") {
        const data = await requestReveal("resolve", request.token, request.signal);
        if (request.isCurrent()) setState({ status: "ready", details: data });
        return null;
      } else {
        const data = await requestReveal("open", request.token, request.signal);
        return request.isCurrent() ? {
          receiverName: data.receiverName,
          isCurrent: () => generation.current === operationGeneration &&
            token.current === request.token
        } : null;
      }
    } catch (error) {
      browserDebug("action.failed", { component: "RevealGift" });
      if (!request.isCurrent()) return null;
      if (error instanceof RevealRequestError && error.invalid) {
        token.current = null;
        revealMemory.forget(typeof request.entry === "number" ? request.entry : undefined);
        setState({ status: "invalid", message: error.message });
      } else {
        const message = error instanceof RevealRequestError ? error.message : "No se pudo conectar. Puedes volver a intentarlo.";
        if (phase === "resolve") setState({ status: "error", phase, message });
        else setState({ status: "error", phase, details: details!, message });
      }
      return null;
    } finally {
      window.clearTimeout(timeout);
      request.finish();
    }
  }, []);

  useEffect(() => {
    let entry: number | undefined;
    const prepare = () => {
      if (!/^\/r\/?$/.test(window.location.pathname)) return;
      const index = window.history.state?.index as number | undefined;
      if (!window.location.hash && entry === index && token.current !== null) return;
      entry = index;
      generation.current += 1;
      token.current = revealMemory.consume(index, window.location.hash);
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      void perform("resolve");
    };
    const suspend = () => {
      generation.current += 1;
      requests.current.stop();
      token.current = null;
      setState({ status: "invalid", message: "Vuelve a abrir tu enlace secreto para consultar el regalo." });
    };
    prepare();
    window.addEventListener("hashchange", prepare);
    window.addEventListener("popstate", prepare);
    window.addEventListener("reveal:navigation", prepare);
    window.addEventListener("pagehide", suspend);
    return () => {
      generation.current += 1;
      window.removeEventListener("hashchange", prepare);
      window.removeEventListener("popstate", prepare);
      window.removeEventListener("reveal:navigation", prepare);
      window.removeEventListener("pagehide", suspend);
      requests.current.stop();
      token.current = null;
    };
  }, [perform]);

  if (state.status === "loading") return <section className="reveal-gift reveal-gift--message" data-reveal-loading><p role="status">Preparando tu regalo...</p></section>;
  if (state.status === "invalid") return <section className="reveal-gift reveal-gift--message"><h1>{state.message}</h1></section>;
  if (state.status === "error" && state.phase === "resolve") return <section className="reveal-gift reveal-gift--message">
    <p role="alert">{state.message}</p><Button onClick={() => void perform("resolve")}>Reintentar</Button>
  </section>;

  const { details } = state;
  return <RevealPresentation
    giverName={details.giverName}
    kind={details.kind}
    opened={state.status === "open"}
    receiverName={state.status === "open" ? state.receiverName : undefined}
    opening={state.status === "opening"}
    error={state.status === "error" ? state.message : undefined}
    onOpen={() => perform("open", details)}
    onOpened={(result) => {
      if (result.isCurrent()) setState({ status: "open", details, receiverName: result.receiverName });
    }}
  />;
}
