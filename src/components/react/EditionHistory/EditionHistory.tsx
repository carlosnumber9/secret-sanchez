import { useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { browserDebug, debugFetch } from "@/lib/browser-debug";
import { useBrowserDebug } from "@/lib/use-browser-debug";
import { getEditionStatusLabel, type EditionStatus } from "@/services/editions/status";
import CreateDialog from "../CreateDialog/CreateDialog";
import "./EditionHistory.css";

type Edition = {
  id: string;
  name: string;
  year: number;
  kind: "test" | "final";
  status: EditionStatus;
};

export default function EditionHistory({ initialEditions, hasFamily }: { initialEditions: Edition[]; hasFamily: boolean }) {
  useBrowserDebug("EditionHistory");
  const [editions, setEditions] = useState(initialEditions);
  const [selected, setSelected] = useState<Edition | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLElement>(null);

  function confirmDeletion(edition: Edition) {
    setSelected(edition);
    setError("");
    setMessage("");
    dialogRef.current?.showModal();
  }

  async function remove() {
    if (!selected || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    browserDebug("action.started", { component: "EditionHistory", action: "delete" });
    try {
      const response = await debugFetch(`/api/admin/editions/${selected.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: true })
      });
      const payload = await response.json() as { ok?: boolean; message?: string; code?: string };
      const alreadyDeleted = response.status === 404 && payload.code === "EDITION_NOT_FOUND";
      if (!alreadyDeleted && (!response.ok || !payload.ok)) {
        throw new Error(payload.message || "No se pudo eliminar la edición.");
      }
      setEditions((current) => current.filter(({ id }) => id !== selected.id));
      setMessage(`La edición «${selected.name}» se ha eliminado.`);
      dialogRef.current?.close();
      listRef.current?.focus();
    } catch (error) {
      browserDebug("action.failed", { component: "EditionHistory" });
      setError(error instanceof Error && error.message ? error.message : "No se pudo eliminar la edición.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <>
    <p role="status" className={message ? undefined : "sr-only"}>{message}</p>
    <section className="two-column" ref={listRef} tabIndex={-1} aria-label="Ediciones">
      {editions.map((edition) => <Card key={edition.id} className={edition.kind === "final" ? "bg-[var(--glass-card)] ring-primary/20" : "bg-[var(--glass-secondary)]"}>
        <CardContent>
          <div className="stack">
            <div className="edition-history__header">
              <div className="cluster">
                <Badge variant={edition.kind === "final" ? "secondary" : "outline"} className={edition.kind === "final" ? "min-h-6 bg-chart-2/15 px-2.5 text-chart-5" : "min-h-6 px-2.5 text-muted-foreground"}>{edition.kind === "final" ? "Definitiva" : "Prueba"}</Badge>
                <Badge variant="outline" className="min-h-6 px-2.5 text-muted-foreground">{getEditionStatusLabel(edition.status)}</Badge>
              </div>
              <Button type="button" variant="ghost" size="icon" className="edition-history__delete" aria-label={`Eliminar edición ${edition.name}`} title={`Eliminar edición ${edition.name}`} onClick={() => confirmDeletion(edition)} disabled={busy}>
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
            <h2>{edition.name}</h2><p>{edition.year}</p>
            <a href={`/ediciones/${edition.id}`} className={buttonVariants({ variant: "secondary" })}>Abrir edición</a>
          </div>
        </CardContent>
      </Card>)}
      {!editions.length && <Card><CardContent><div className="stack"><h2>Todavía no hay ediciones</h2><p>{hasFamily ? "Crea una prueba para validar el flujo sin contactar a la familia." : "Crea primero la familia que participará en las ediciones."}</p></div></CardContent></Card>}
    </section>
    <CreateDialog ref={dialogRef} title="Eliminar edición" description={`Vas a eliminar permanentemente la edición «${selected?.name ?? ""}». Esta acción afecta a todos los administradores y no se puede deshacer.`} busy={busy}>
      <div className="stack">
        <p>Se eliminarán su configuración, todos sus repartos, asignaciones e historial de envíos. Sus enlaces secretos dejarán de funcionar.</p>
        <p>La familia, sus participantes y las demás ediciones se conservarán. Los mensajes ya enviados o en curso no se pueden retirar, ni deshacer lo que alguien ya haya visto.</p>
        <div className="edition-history__actions">
          <Button type="button" variant="secondary" autoFocus disabled={busy} onClick={() => dialogRef.current?.close()}>Cancelar</Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={() => void remove()}>{busy ? "Eliminando…" : "Eliminar edición"}</Button>
        </div>
        {busy && <p role="status">Eliminando edición…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </CreateDialog>
  </>;
}
