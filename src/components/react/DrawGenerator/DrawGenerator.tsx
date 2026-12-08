import { useBrowserDebug } from "@/lib/use-browser-debug";
import { browserDebug, debugFetch } from "@/lib/browser-debug";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Gift, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createAsyncLifetime } from "@/lib/async-lifetime";
import "./DrawGenerator.css";

type Props = {
  editionId: string;
  participantCount?: number;
  onGenerated?: () => Promise<void>;
  onPendingChange?: (pending: boolean) => void;
  disabled?: boolean;
};

type DrawState = "idle" | "loading" | "done" | "error";

export default function DrawGenerator({ editionId, participantCount, onGenerated, onPendingChange, disabled = false }: Props) {
  useBrowserDebug("DrawGenerator");
  const [state, setState] = useState<DrawState>("idle");
  const [message, setMessage] = useState("Listo para repartir cuando Juan lo vea claro.");
  const [refreshError, setRefreshError] = useState(false);
  const [reading, setReading] = useState(false);
  const busyRef = useRef(false);
  const lifetime = useRef(createAsyncLifetime());
  useEffect(() => {
    lifetime.current.activate();
    return () => lifetime.current.dispose();
  }, []);

  async function refreshEdition() {
    const completion = lifetime.current.capture();
    setRefreshError(false);
    try { await onGenerated?.(); }
    catch {
      if (!completion.isCurrent()) return;
      setRefreshError(true);
      setMessage("El reparto se generó, pero no se pudieron actualizar los datos. Reintenta solo la lectura; no vuelvas a generar.");
    }
  }

  async function retryRead() {
    if (busyRef.current) return;
    const completion = lifetime.current.capture();
    busyRef.current = true;
    setReading(true);
    try { await refreshEdition(); }
    finally {
      if (completion.isCurrent()) { busyRef.current = false; setReading(false); }
    }
  }

  async function generateDraw() {
    if (disabled || busyRef.current || state === "done") return;
    const completion = lifetime.current.capture();
    browserDebug("action.started", { component: "DrawGenerator", action: "generateDraw" });
    if (!window.confirm("¿Confirmas el reparto de esta edición? Podrás revertirlo, pero los enlaces que alguien abra no pueden olvidarse.")) {
      return;
    }
    setState("loading");
    busyRef.current = true;
    onPendingChange?.(true);
    setMessage("Buscando un reparto válido...");
    try {
      const response = await debugFetch(`/api/admin/editions/${editionId}/draws/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmed: true })
      });
      const payload = (await response.json()) as { ok: boolean; message: string };
      if (!completion.isCurrent()) return;
      if (!response.ok || !payload.ok) throw new Error(payload.message);
      setState("done");
      setMessage(payload.message);
      await refreshEdition();
    } catch (error) {
      if (!completion.isCurrent()) return;
      browserDebug("action.failed", { component: "DrawGenerator" });
      setState("error");
      setMessage(error instanceof Error && error.message ? error.message : "No se pudo generar el sorteo. Revisa la conexión y vuelve a intentarlo.");
      onPendingChange?.(false);
    } finally {
      if (completion.isCurrent()) busyRef.current = false;
    }
  }

  return (
    <section className="draw-generator">
      <div className="draw-generator__gift" aria-hidden="true">
        <Gift size={42} />
      </div>
      <div className="draw-generator__content">
        <h2>Realizar reparto</h2>
        <p>Se generarán conjuntamente las asignaciones adultas y, si hay bebés, dos regalos para cada bebé de personas adultas de unidades distintas. Generar el reparto no envía mensajes; los envíos se preparan y confirman por separado.</p>
        <p role="status" aria-live="polite">{message}</p>
        {disabled && <p role="status">Espera a que se guarden los cambios.</p>}
        {participantCount !== undefined && <p className="draw-generator__count">{participantCount} participantes activos preparados</p>}
      </div>
      <div className="draw-generator__actions">
        <Button
          className="min-h-11"
          size="lg"
          disabled={disabled || state === "loading" || state === "done"}
          type="button"
          onClick={generateDraw}
        >
          <Gift size={22} />
          {state === "loading" ? "Repartiendo..." : "Realizar reparto"}
        </Button>
        {reading && <p role="status">Actualizando datos (solo lectura)...</p>}
        {refreshError && <Button variant="secondary" disabled={reading} onClick={() => void retryRead()}>Actualizar datos (solo lectura)</Button>}
        {state === "done" && (
          <a
            className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "min-h-11")}
            href={`/ediciones/${editionId}/envios`}
          >
            <Send size={20} />
            Ver estado del reparto
          </a>
        )}
      </div>
    </section>
  );
}
