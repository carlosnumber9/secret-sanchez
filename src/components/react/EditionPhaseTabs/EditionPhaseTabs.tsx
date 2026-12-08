import { Badge } from "@/components/ui/badge";
import { getEditionStatusLabel } from "@/services/editions/status";
import type { EditionView } from "@/lib/admin-view-models";
import "./EditionPhaseTabs.css";

type Props = {
  edition: EditionView["edition"];
  phase: "participants" | "status";
  hasDraw: boolean;
};

export default function EditionPhaseTabs({ edition, phase, hasDraw }: Props) {
  return <header className="edition-phases">
    <div className="section-header edition-workspace__heading">
      <h1>{edition.name}</h1>
      <Badge className="min-h-6 px-2.5 text-muted-foreground" variant="outline">{getEditionStatusLabel(edition.status)}</Badge>
    </div>
    <nav className="edition-phases__nav" aria-label="Fases de la edición">
      <a href={`/ediciones/${edition.id}`} aria-current={phase === "participants" ? "page" : undefined}>Participantes</a>
      {hasDraw
        ? <a href={`/ediciones/${edition.id}/envios`} aria-current={phase === "status" ? "page" : undefined}>Estado del reparto</a>
        : <span aria-disabled="true" title="Disponible después de generar el reparto">Estado del reparto<small>Disponible al generar el reparto</small></span>}
    </nav>
  </header>;
}
