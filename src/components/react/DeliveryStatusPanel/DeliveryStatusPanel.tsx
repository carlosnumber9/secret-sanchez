import { refreshData } from "@/lib/refresh-data";
import { useBrowserDebug } from "@/lib/use-browser-debug";
import { browserDebug, debugFetch } from "@/lib/browser-debug";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Copy, Eye, EyeOff, Mail, MessageCircle, RefreshCw, Send } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createAsyncLifetime } from "@/lib/async-lifetime";
import { deliveryOperation, runDeliveryBatches } from "@/lib/delivery-operation";
import { registerNavigationGuard } from "@/lib/navigation-guard";
import { assignmentKindLabel, toggleAssignmentVisibility } from "@/lib/assignment-presentation";
import "./DeliveryStatusPanel.css";

type DeliveryStatus = "sent" | "pending" | "failed" | "delivered" | "read" | "missing" | "skipped" | "unknown";
type Delivery = {
  id: string;
  name: string;
  kind: "adult" | "baby";
  receiverName: string;
  preferredChannel: "email" | "whatsapp" | "both" | null;
  emailStatus: DeliveryStatus;
  whatsappStatus: DeliveryStatus;
  legacyToken: boolean;
  opened: boolean;
};
type Props = { deliveries: Delivery[]; editionId: string; safeDelivery: boolean };

const labels: Record<DeliveryStatus, string> = {
  sent: "Enviado", pending: "Pendiente", failed: "Error", delivered: "Entregado",
  read: "Leído", missing: "Falta contacto", skipped: "No usado", unknown: "Resultado incierto"
};

export default function DeliveryStatusPanel({ deliveries: initialDeliveries, editionId, safeDelivery }: Props) {
  useBrowserDebug("DeliveryStatusPanel");
  const [deliveries, setDeliveries] = useState(initialDeliveries);
  const [hasDraw, setHasDraw] = useState(true);
  const [refreshFailed, setRefreshError] = useState(false);
  const busyRef = useRef(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [visibleAssignments, setVisibleAssignments] = useState<Set<string>>(() => new Set());
  const [message, setMessage] = useState("");
  const [localBusy, setBusy] = useState(false);
  const operation = deliveryOperation(editionId);
  const { busy: sharedBusy, needsRefresh } = useSyncExternalStore(operation.subscribe, operation.snapshot, operation.serverSnapshot);
  const busy = localBusy || sharedBusy;
  const refreshError = refreshFailed || needsRefresh;
  const attempt = operation.attempt;
  const lifetime = useRef(createAsyncLifetime());
  const workspaceRef = useRef<HTMLElement>(null);
  const [receiverWidth, setReceiverWidth] = useState<number>();

  useEffect(() => {
    const receiver = workspaceRef.current?.querySelector<HTMLElement>(".delivery-panel__receiver");
    const table = receiver?.closest("table");
    const text = receiver?.querySelector("span");
    const button = receiver?.querySelector("button");
    const context = document.createElement("canvas").getContext("2d");
    if (!table || !receiver || !text || !button || !context) return;
    let active = true;
    const measure = () => {
      if (!active) return;
      const style = getComputedStyle(text);
      context.font = style.font || `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const letterSpacing = Number.parseFloat(style.letterSpacing) || 0;
      const textWidth = Math.max(...["Oculto", ...deliveries.map(delivery => delivery.receiverName)].map(name =>
        context.measureText(name).width + Array.from(name).length * letterSpacing
      ));
      const gap = Number.parseFloat(getComputedStyle(receiver).columnGap) || 0;
      setReceiverWidth(Math.ceil(textWidth + gap + button.getBoundingClientRect().width));
    };
    measure();
    void document.fonts.ready.then(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(table.parentElement ?? table);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [deliveries]);

  useEffect(() => {
    lifetime.current.activate();
    const unregister = registerNavigationGuard(operation.isBusy);
    const stop = () => {
      lifetime.current.dispose();
      if (operation.isBusy()) operation.interrupt();
    };
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      if (!operation.isBusy()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("pagehide", stop);
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => {
      unregister();
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("beforeunload", warnBeforeLeaving);
      stop();
    };
  }, [operation]);

  async function refresh() {
    const completion = lifetime.current.capture();
    try {
      const data = await refreshData<{ deliveries: Delivery[]; drawId: string | null }>(`/api/admin/editions/${editionId}/deliveries`);
      if (!completion.isCurrent()) return;
      if (!data.drawId || (attempt.current?.drawId && attempt.current.drawId !== data.drawId)) attempt.current = null;
      setDeliveries(data.deliveries);
      setHasDraw(Boolean(data.drawId));
      setSelected(current => current.filter(id => data.deliveries.some(delivery => delivery.id === id)));
      setRefreshError(false);
      operation.refreshed();
      browserDebug("notification.refreshed", { count: data.deliveries.length });
    } catch {
      if (!completion.isCurrent()) return;
      setRefreshError(true);
      browserDebug("notification.refresh_failed");
    }
  }

  async function refreshOnly() {
    if (busyRef.current || operation.isBusy()) return;
    const completion = lifetime.current.capture();
    busyRef.current = true;
    setBusy(true);
    try { await refresh(); }
    finally { if (completion.isCurrent()) { busyRef.current = false; setBusy(false); } }
  }

  async function send(mode: "pending" | "failed" | "force", scope: "all" | "selected" = "all") {
    if (busyRef.current || operation.isBusy() || refreshError || !hasDraw) return;
    const completion = lifetime.current.capture();
    browserDebug("action.started", { component: "DeliveryStatusPanel", action: "send" });
    if (scope === "selected" && !selected.length) { setMessage("Selecciona al menos una entrega."); return; }
    const uncertainSelection = mode === "force" && deliveries.some(delivery => selected.includes(delivery.id) && (delivery.emailStatus === "unknown" || delivery.whatsappStatus === "unknown"));
    const warning = (safeDelivery
      ? "El entorno no productivo redirigirá los mensajes al destinatario seguro configurado. ¿Continuar?"
      : "Esto enviará mensajes reales a la familia. ¿Quieres continuar?")
      + (uncertainSelection ? "\nHay envíos con resultado incierto que podrían haber llegado. Reenviarlos puede duplicar mensajes. ¿Has comprobado su estado antes de continuar?" : "");
    if (!window.confirm(warning)) { browserDebug("notification.cancelled"); return; }
    const release = operation.acquire();
    if (!release || !completion.isCurrent()) { release?.(); return; }
    browserDebug("notification.confirmed", { mode, scope, selectedCount: selected.length, safeDelivery });
    const signature = JSON.stringify({ mode, scope, selected: [...selected].sort() });
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID(), cursor: 0 };
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    try {
      let totals = { sent: 0, failed: 0, unknown: 0, skipped: 0 };
      let throttles = 0;
      const completed = await runDeliveryBatches(completion, async () => {
        const response = await debugFetch(`/api/admin/editions/${editionId}/notifications/send`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode, scope, assignmentIds: scope === "selected" ? selected : undefined, confirmed: true, idempotencyKey: attempt.current!.key, cursor: attempt.current!.cursor, drawId: attempt.current!.drawId })
        });
        const payload = await response.json() as { message?: string; data?: { sent: number; failed: number; skipped: number; unknown: number; drawId: string; nextCursor: number | null; retryAfterSeconds: number; processed: number; total: number } };
        if (!completion.isCurrent()) return null;
        if (!response.ok || !payload.data) throw new Error(payload.message);
        const data = payload.data;
        browserDebug("notification.batch", { sent: data.sent, failed: data.failed, unknown: data.unknown, skipped: data.skipped, processed: data.processed, total: data.total, retryAfterSeconds: data.retryAfterSeconds });
        attempt.current!.drawId = data.drawId;
        totals = { sent: totals.sent + data.sent, failed: totals.failed + data.failed, unknown: totals.unknown + data.unknown, skipped: totals.skipped + data.skipped };
        setMessage(`Procesadas ${data.processed}/${data.total} entregas. ${totals.sent} enviadas.`);
        if (data.nextCursor === null) return null;
        attempt.current!.cursor = data.nextCursor;
        if (data.retryAfterSeconds) {
          if (++throttles > 3) throw new Error("El proveedor sigue limitando envíos. Espera y vuelve a intentar la misma operación.");
          return data.retryAfterSeconds * 1000;
        }
        return 0;
      });
      if (!completed) return;
      browserDebug("notification.completed", totals);
      attempt.current = null;
      setMessage(`${totals.sent} enviados, ${totals.failed} fallidos, ${totals.unknown} con resultado incierto y ${totals.skipped} omitidos.`);
    } catch (error) {
      if (!completion.isCurrent()) return;
      browserDebug("action.failed", { component: "DeliveryStatusPanel" });
      setMessage(error instanceof Error && error.message ? error.message : "No se pudieron procesar los envíos.");
    } finally {
      try {
        if (completion.isCurrent()) await refresh();
      } finally {
        release();
        if (completion.isCurrent()) {
          busyRef.current = false;
          setBusy(false);
        }
      }
    }
  }

  async function copyLink(delivery: Delivery) {
    if (busyRef.current || operation.isBusy()) return;
    const completion = lifetime.current.capture();
    browserDebug("action.started", { component: "DeliveryStatusPanel", action: "copyLink" });
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    try {
      const response = await debugFetch("/api/admin/notifications/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignmentId: delivery.id })
      });
      const payload = await response.json() as { ok: boolean; message?: string; data?: { revealUrl: string } };
      if (!completion.isCurrent()) return;
      if (!response.ok || !payload.data) throw new Error(payload.message);
      await navigator.clipboard.writeText(payload.data.revealUrl);
      if (!completion.isCurrent()) return;
      browserDebug("notification.link_copied");
      setMessage(`Enlace de ${delivery.name} copiado.`);
    } catch {
      if (!completion.isCurrent()) return;
      browserDebug("action.failed", { component: "DeliveryStatusPanel" });
      setMessage("No se pudo preparar o copiar el enlace.");
    }
    finally { if (completion.isCurrent()) { busyRef.current = false; setBusy(false); } }
  }

  return <section className="stack delivery-workspace" ref={workspaceRef}>
    {safeDelivery && <p><strong>Entorno no productivo:</strong> los mensajes se redirigen obligatoriamente a los destinatarios seguros configurados; no se envían a los contactos guardados de la edición.</p>}
    <p>En email, «Enviado» confirma que el correo fue aceptado para envío. La apertura del enlace se muestra por separado.</p>
    {deliveries.some(delivery => delivery.emailStatus === "unknown" || delivery.whatsappStatus === "unknown") && <p>Los envíos con resultado incierto requieren revisión antes de usar «Reenviar seleccionados». No se reintentan automáticamente.</p>}
    {!hasDraw && <p role="status">Ya no hay un reparto vigente. Vuelve a la edición para preparar uno nuevo.</p>}
    {refreshFailed && <p role="alert">No se pudieron actualizar los estados. Actualiza los datos antes de iniciar otro envío.</p>}
    {needsRefresh && <p role="status">La operación anterior se detuvo al salir de la página. El lote ya enviado al servidor puede seguir procesándose. Espera a que termine y actualiza los estados antes de continuar; no se reanuda automáticamente.</p>}
    <div className="cluster cluster--actions">
      <Button disabled={busy || refreshError || !hasDraw} type="button" onClick={() => send("pending")}><Send size={18} />Enviar pendientes</Button>
      <Button disabled={busy || refreshError || !hasDraw} variant="secondary" type="button" onClick={() => send("failed")}><RefreshCw size={18} />Reintentar fallidos</Button>
      <Button disabled={busy || refreshError || !hasDraw || !selected.length} variant="outline" type="button" onClick={() => send("force", "selected")}><RefreshCw size={18} />Reenviar seleccionados</Button>
    </div>
    <Button disabled={busy} variant="outline" type="button" onClick={() => void refreshOnly()}>Actualizar estados</Button>
    {message && <p role="status">{message}</p>}
    {(["adult", "baby"] as const).map(kind => {
      const title = kind === "adult" ? "Sorteo principal" : "Sorteo para bebés";
      const groupDeliveries = deliveries.filter(delivery => delivery.kind === kind);
      const receiverLabel = kind === "baby" ? "Bebé asignado" : "Familiar asignado";
      const allSelected = groupDeliveries.length > 0 && groupDeliveries.every(delivery => selected.includes(delivery.id));
      const partiallySelected = !allSelected && groupDeliveries.some(delivery => selected.includes(delivery.id));
      return <section className="stack delivery-group" key={kind} aria-label={title}>
      <h2>{title}</h2>
    <div className="delivery-panel" role="region" aria-label={`${title}: asignaciones y estado de los mensajes`} tabIndex={0}>
      <table className="delivery-panel__table">
        <thead><tr><th scope="col" className="delivery-panel__name">Nombre</th><th scope="col">Seleccionar</th><th scope="col" className="delivery-panel__receiver-column">{receiverLabel}</th><th scope="col">Email</th><th scope="col">WhatsApp</th><th scope="col">Enlace</th><th scope="col">Copia de respaldo</th></tr></thead>
        <tbody>
          <tr>
            <td className="delivery-panel__name"></td>
            <td><input
              type="checkbox"
              disabled={busy || !groupDeliveries.length}
              checked={allSelected}
              ref={input => { if (input) input.indeterminate = partiallySelected; }}
              onChange={event => {
                const checked = event.target.checked;
                const groupIds = new Set(groupDeliveries.map(delivery => delivery.id));
                setSelected(current => checked
                  ? [...new Set([...current, ...groupIds])]
                  : current.filter(id => !groupIds.has(id)));
              }}
              aria-label={`Seleccionar todos los encargos de ${title}`}
            /></td>
            <td colSpan={5}></td>
          </tr>
      {groupDeliveries.map((delivery) => <tr key={delivery.id}>
        <th scope="row" className="delivery-panel__name">{delivery.name}</th>
        <td><input type="checkbox" disabled={busy} checked={selected.includes(delivery.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, delivery.id] : current.filter((id) => id !== delivery.id))} aria-label={`Seleccionar ${delivery.name}, ${assignmentKindLabel(delivery.kind)}`} /></td>
        <td className="delivery-panel__receiver-column"><div className="delivery-panel__receiver" style={{ minWidth: receiverWidth }}>
          <span>{visibleAssignments.has(delivery.id) ? delivery.receiverName : "Oculto"}</span>
          <Button variant="outline" className="size-10" size="icon-lg" type="button" onClick={() => setVisibleAssignments(current => toggleAssignmentVisibility(current, delivery.id))} aria-label={`${visibleAssignments.has(delivery.id) ? "Ocultar" : "Mostrar"} ${receiverLabel.toLowerCase()} de ${delivery.name}, ${assignmentKindLabel(delivery.kind)}`} aria-pressed={visibleAssignments.has(delivery.id)}><span className="sr-only">{`${visibleAssignments.has(delivery.id) ? "Ocultar" : "Mostrar"} ${receiverLabel.toLowerCase()}`}</span>{visibleAssignments.has(delivery.id) ? <EyeOff size={19} /> : <Eye size={19} />}</Button>
        </div></td>
        <td><Badge className="delivery-panel__status" variant={delivery.emailStatus === "failed" ? "destructive" : "outline"}><Mail size={18} />{delivery.emailStatus === "pending" ? "Pendiente de enviar" : labels[delivery.emailStatus]}</Badge></td>
        <td><Badge className="delivery-panel__status" variant={delivery.whatsappStatus === "failed" ? "destructive" : "outline"}><MessageCircle size={18} />{labels[delivery.whatsappStatus]}</Badge></td>
        <td>{delivery.opened ? "Enlace abierto" : delivery.legacyToken ? "Enlace antiguo no recuperable" : "Sin abrir"}</td>
        <td><Button variant="outline" className="size-10" size="icon-lg" type="button" disabled={busy || delivery.legacyToken} onClick={() => copyLink(delivery)} aria-label={`Copiar enlace de ${delivery.name}, ${assignmentKindLabel(delivery.kind)}`}><Copy size={19} /></Button></td>
      </tr>)}
        </tbody>
      </table>
      {!groupDeliveries.length && <p>No hay entregas en este sorteo.</p>}
    </div>
      </section>;
    })}
  </section>;
}
