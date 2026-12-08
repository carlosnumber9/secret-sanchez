import { Button } from "@/components/ui/button";
import { Gift } from "lucide-react";
import { assignmentKindLabel } from "@/lib/assignment-presentation";
import "./RevealGift.css";

type Props = {
  giverName: string;
  receiverName?: string;
  kind: "adult" | "baby";
  opened: boolean;
  opening?: boolean;
  error?: string;
  onOpen?: () => void;
};

export default function RevealPresentation({ giverName, receiverName, kind, opened, opening = false, error, onOpen }: Props) {
  return <section className="reveal-gift">
    <div className={`reveal-gift__box ${opened ? "reveal-gift__box--open" : ""}`} aria-hidden="true"><Gift size={86} /></div>
    <div className="reveal-gift__copy">
      <p>Hola {giverName}</p>
      <p><strong>{assignmentKindLabel(kind)}</strong></p>
      <h1>{opened ? kind === "baby" ? "Regalas a un bebé..." : "Regalas a..." : "Tu Amigo Invisible de Reyes está preparado"}</h1>
      {error && <p role="alert">{error}</p>}
      {opened ? <strong className="reveal-gift__name animate-pop">{receiverName}</strong> :
        <Button className="min-h-11 px-6" size="lg" variant="secondary" type="button" disabled={opening || !onOpen} onClick={onOpen}>
          {opening ? "Abriendo..." : error ? "Reintentar apertura" : "Abrir regalo"}
        </Button>}
    </div>
  </section>;
}
