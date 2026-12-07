import { useBrowserDebug } from "@/lib/use-browser-debug";
import { browserDebug, debugFetch } from "@/lib/browser-debug";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { navigatePage } from "@/lib/navigation-guard";
import { createAsyncLifetime } from "@/lib/async-lifetime";
import { CalendarPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import CreateDialog from "../CreateDialog/CreateDialog";
import "./EditionCreateForm.css";

type Props = {
  familyId: string;
  initiallyOpen?: boolean;
};

export default function EditionCreateForm({ familyId, initiallyOpen = false }: Props) {
  useBrowserDebug("EditionCreateForm");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const lifetime = useRef(createAsyncLifetime());

  useEffect(() => {
    lifetime.current.activate();
    const stop = () => lifetime.current.dispose();
    window.addEventListener("pagehide", stop);
    return () => { window.removeEventListener("pagehide", stop); stop(); };
  }, []);

  useEffect(() => {
    if (initiallyOpen && !dialogRef.current?.open) dialogRef.current?.showModal();
  }, [initiallyOpen]);

  function openDialog() {
    setMessage("");
    dialogRef.current?.showModal();
  }

  async function submit(event: React.SyntheticEvent<HTMLFormElement>) {
    browserDebug("action.started", { component: "EditionCreateForm", action: "submit" });
    event.preventDefault();
    const completion = lifetime.current.capture();
    if (!completion.isCurrent()) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await debugFetch("/api/admin/editions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ familyId, name })
      });
      const payload = await response.json() as { ok: boolean; message?: string; data?: { id: string } };
      if (!completion.isCurrent()) return;
      if (!response.ok || !payload.data) throw new Error(payload.message);
      await navigatePage(`/ediciones/${payload.data.id}`, completion.isCurrent);
    } catch (error) {
      if (!completion.isCurrent()) return;
      browserDebug("action.failed", { component: "EditionCreateForm" });
      setMessage(error instanceof Error && error.message ? error.message : "No se pudo crear la edición.");
      setBusy(false);
    }
  }

  return <div className="edition-create-form__launcher">
    <Button size="lg" type="button" onClick={openDialog}><CalendarPlus />Crear edición</Button>
    <CreateDialog
      ref={dialogRef}
      title="Crear edición"
      description="Toda la familia actual se añadirá activada."
    >
      <form className="create-dialog__form edition-create-form" onSubmit={submit}>
        <label className="form-field">
          Nombre
          <Input
            autoFocus
            className="h-10"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ej. Reyes en familia"
            required
            minLength={2}
            maxLength={180}
            disabled={busy}
          />
        </label>
        <Button className="min-h-10 w-full" size="lg" type="submit" disabled={busy || name.trim().length < 2}>{busy ? "Creando…" : "Crear edición"}</Button>
        {message && <p className="edition-create-form__status" role="status">{message}</p>}
      </form>
    </CreateDialog>
  </div>;
}
