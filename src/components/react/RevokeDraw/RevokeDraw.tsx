import { useBrowserDebug } from "@/lib/use-browser-debug";
import { browserDebug, debugFetch } from "@/lib/browser-debug";
import { Button } from "@/components/ui/button";
import { createAsyncLifetime } from "@/lib/async-lifetime";
import { useEffect, useRef, useState } from "react";
import CreateDialog from "../CreateDialog/CreateDialog";

export default function RevokeDraw({ editionId, drawId, onRevoked }: { editionId: string; drawId: string; onRevoked: () => Promise<void> }) {
  useBrowserDebug("RevokeDraw");
  const [revoked, setRevoked] = useState(false);
  const [refreshError, setRefreshError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);
  const revokedRef = useRef(false);
  const lifetime = useRef(createAsyncLifetime());

  useEffect(() => {
    lifetime.current.activate();
    return () => lifetime.current.dispose();
  }, []);

  function openDialog() {
    if (inFlight.current) return;
    if (!revokedRef.current) setMessage("");
    dialogRef.current?.showModal();
  }

  async function refreshEdition() {
    const completion = lifetime.current.capture();
    setRefreshError(false);
    try {
      await onRevoked();
      if (completion.isCurrent()) dialogRef.current?.close();
    } catch {
      if (!completion.isCurrent()) return;
      setRefreshError(true);
      setMessage("El reparto se ha revertido, pero no se pudieron actualizar los datos. Puedes reintentar la lectura sin volver a revertirlo.");
    }
  }

  async function retryRead() {
    if (inFlight.current || !revokedRef.current) return;
    const completion = lifetime.current.capture();
    inFlight.current = true;
    setBusy(true);
    try { await refreshEdition(); }
    finally {
      if (completion.isCurrent()) { inFlight.current = false; setBusy(false); }
    }
  }

  async function revoke() {
    if (inFlight.current || revokedRef.current || !dialogRef.current?.open) return;
    const completion = lifetime.current.capture();
    inFlight.current = true;
    browserDebug("action.started", { component: "RevokeDraw", action: "revoke" });
    setBusy(true);
    setMessage("");
    try {
      const response = await debugFetch(`/api/admin/editions/${editionId}/draws/${drawId}/revoke`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmation: "ANULAR REPARTO" }) });
      const payload = await response.json() as { ok?: boolean; message?: string };
      if (!completion.isCurrent()) return;
      if (!response.ok || !payload.ok) throw new Error(payload.message);
      revokedRef.current = true;
      setRevoked(true);
      setMessage("Reparto revertido. Actualizando datos…");
      await refreshEdition();
    } catch (error) {
      if (!completion.isCurrent()) return;
      browserDebug("action.failed", { component: "RevokeDraw" });
      setMessage(error instanceof Error && error.message ? error.message : "No se pudo revertir el reparto.");
    } finally {
      if (completion.isCurrent()) { inFlight.current = false; setBusy(false); }
    }
  }
  return <>
    <Button type="button" variant="outline" disabled={busy} onClick={openDialog}>{revoked ? "Actualizar datos (solo lectura)" : "Revertir reparto"}</Button>
    <CreateDialog ref={dialogRef} title="Revertir reparto" description="Los enlaces anteriores dejarán de funcionar y podrás volver a editar los participantes de esta edición." busy={busy}>
      <div className="stack">
        {!revoked && <p>Lo que alguien ya haya visto no cambia.</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <Button type="button" variant="secondary" autoFocus disabled={busy} onClick={() => dialogRef.current?.close()}>Cancelar</Button>
          {!revoked && <Button type="button" disabled={busy} onClick={() => void revoke()}>{busy ? "Revirtiendo…" : "Revertir"}</Button>}
          {refreshError && <Button type="button" disabled={busy} onClick={() => void retryRead()}>Actualizar datos (solo lectura)</Button>}
        </div>
        {busy && <p role="status">{revoked ? "Actualizando datos (solo lectura)…" : "Revirtiendo reparto…"}</p>}
        {message && <p role={busy ? "status" : "alert"}>{message}</p>}
      </div>
    </CreateDialog>
  </>;
}
