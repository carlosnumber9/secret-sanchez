import { useBrowserDebug } from "@/lib/use-browser-debug";
import { browserDebug, debugFetch } from "@/lib/browser-debug";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Gift, Send } from "lucide-react";
import { useState } from "react";
import "./DrawGenerator.css";

type Props = {
  editionId: string;
  participantCount: number;
};

type DrawState = "idle" | "loading" | "done" | "error";

export default function DrawGenerator({ editionId, participantCount }: Props) {
  useBrowserDebug("DrawGenerator");
  const [state, setState] = useState<DrawState>("idle");
  const [message, setMessage] = useState("Listo para repartir cuando Juan lo vea claro.");

  async function generateDraw() {
    browserDebug("action.started", { component: "DrawGenerator", action: "generateDraw" });
    if (!window.confirm("¿Confirmas el reparto de esta edición? Podrás revertirlo, pero los enlaces que alguien abra no pueden olvidarse.")) {
      return;
    }
    setState("loading");
    setMessage("Buscando un reparto válido...");
    try {
      const response = await debugFetch(`/api/admin/editions/${editionId}/draws/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmed: true })
      });
      const payload = (await response.json()) as { ok: boolean; message: string };
      setState(payload.ok ? "done" : "error");
      setMessage(payload.message);
    } catch {
      browserDebug("action.failed", { component: "DrawGenerator" });
      setState("error");
      setMessage("No se pudo generar el sorteo. Revisa la conexión y vuelve a intentarlo.");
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
        <p className="draw-generator__count">{participantCount} participantes activos preparados</p>
      </div>
      <div className="draw-generator__actions">
        <Button
          className="min-h-11"
          size="lg"
          disabled={state === "loading"}
          type="button"
          onClick={generateDraw}
        >
          <Gift size={22} />
          {state === "loading" ? "Repartiendo..." : "Realizar reparto"}
        </Button>
        {state === "done" && (
          <a
            className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "min-h-11")}
            href={`/ediciones/${editionId}/envios`}
          >
            <Send size={20} />
            Ver estado de envíos
          </a>
        )}
      </div>
    </section>
  );
}
