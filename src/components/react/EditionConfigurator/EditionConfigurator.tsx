import { useBrowserDebug } from "@/lib/use-browser-debug";
import { browserDebug, debugFetch } from "@/lib/browser-debug";
import { availableDeliveryChannel } from "@/lib/contact";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import "./EditionConfigurator.css";

type DeliveryChannel = "email" | "whatsapp" | "both" | null;
type Island = { id: string; name: string; color: string | null; enabled: boolean };
type Person = {
  id: string;
  islandId: string;
  name: string;
  enabled: boolean;
  canGive: boolean;
  canReceive: boolean;
  canGiveToBabies: boolean;
  isBaby: boolean;
  preferredChannel: DeliveryChannel;
  hasEmail: boolean;
  hasPhone: boolean;
};

function channelFromChecks(email: boolean, whatsapp: boolean): DeliveryChannel {
  if (email && whatsapp) return "both";
  if (email) return "email";
  if (whatsapp) return "whatsapp";
  return null;
}

export default function EditionConfigurator({ editionId, initialIslands, initialPeople, locked, onPendingChange }: {
  editionId: string;
  initialIslands: Island[];
  initialPeople: Person[];
  locked: boolean;
  onPendingChange?: (pending: boolean) => void;
}) {
  useBrowserDebug("EditionConfigurator");
  const [islands, setIslands] = useState(initialIslands);
  const [people, setPeople] = useState(() => initialPeople.map((person) => ({
    ...person,
    preferredChannel: person.isBaby ? null : availableDeliveryChannel(person.preferredChannel, person.hasEmail, person.hasPhone)
  })));
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(new Set<string>());
  const pendingRef = useRef(new Set<string>());
  const pendingFocusRef = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    onPendingChange?.(pending.size > 0);
  }, [pending, onPendingChange]);
  useEffect(() => {
    return () => onPendingChange?.(false);
  }, [onPendingChange]);
  useEffect(() => {
    for (const [key, control] of pendingFocusRef.current) {
      if (pending.has(key)) continue;
      if (document.activeElement === document.body && control.isConnected && !control.matches(":disabled")) {
        control.focus({ preventScroll: true });
      }
      pendingFocusRef.current.delete(key);
    }
  }, [pending]);
  const peopleByIsland = useMemo(() => {
    const grouped = new Map<string, Person[]>();
    for (const person of people) {
      const members = grouped.get(person.islandId) ?? [];
      members.push(person);
      grouped.set(person.islandId, members);
    }
    return grouped;
  }, [people]);
  const enabledPeople = useMemo(() => {
    const enabled = new Set(islands.filter(island => island.enabled).map(island => island.id));
    return people.filter(person => person.enabled && enabled.has(person.islandId));
  }, [people, islands]);
  const adults = enabledPeople.filter((person) => !person.isBaby);
  const babies = enabledPeople.filter((person) => person.isBaby);
  const giverCount = adults.filter((person) => person.canGive).length;
  const receiverCount = adults.filter((person) => person.canReceive).length;
  const babyGiverCount = adults.filter((person) => person.canGiveToBabies).length;
  const expectedBabyGiverCount = babies.length * 2;
  const enabledIslandCount = islands.filter((island) => island.enabled).length;

  async function patch(key: string, url: string, body: unknown) {
    if (pendingRef.current.has(key)) return false;
    pendingRef.current.add(key);
    if (document.activeElement instanceof HTMLElement && document.activeElement.closest(`[data-island-id="${key}"]`)) {
      pendingFocusRef.current.set(key, document.activeElement);
    }
    browserDebug("action.started", { component: "EditionConfigurator", action: "patch" });
    setPending(new Set(pendingRef.current));
    setMessage("");
    try {
      const response = await debugFetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response.json() as { message?: string };
      if (!response.ok) throw new Error(payload.message);
      setMessage("Configuración guardada.");
      return true;
    } catch (error) {
      browserDebug("action.failed", { component: "EditionConfigurator" });
      setMessage(error instanceof Error && error.message ? error.message : "No se pudo guardar.");
      return false;
    } finally {
      pendingRef.current.delete(key);
      setPending(new Set(pendingRef.current));
    }
  }

  async function changeIsland(island: Island, changes: Partial<Island>) {
    if (pendingRef.current.has(island.id)) return;
    browserDebug("action.started", { component: "EditionConfigurator", action: "changeIsland" });
    setIslands(current => current.map(item => item.id === island.id ? { ...item, ...changes } : item));
    if (!await patch(island.id, `/api/admin/editions/${editionId}/islands/${island.id}`, changes)) {
      setIslands(current => current.map(item => item.id === island.id ? island : item));
    }
  }

  async function changePerson(person: Person, changes: Partial<Person>) {
    if (pendingRef.current.has(person.islandId)) return;
    browserDebug("action.started", { component: "EditionConfigurator", action: "changePerson" });
    const next = { ...person, ...changes };
    if (next.enabled && !next.isBaby && !next.canGive && !next.canReceive && !next.canGiveToBabies) {
      setMessage("Una persona adulta activa debe tener al menos un rol de regalo o recepción.");
      return;
    }
    const body = Object.fromEntries(
      (["enabled", "canGive", "canReceive", "canGiveToBabies", "preferredChannel"] as const)
        .filter(key => next[key] !== person[key]).map(key => [key, next[key]])
    );
    if (!Object.keys(body).length) return;
    setPeople(current => current.map(item => item.id === person.id ? next : item));
    if (!await patch(person.islandId, `/api/admin/editions/${editionId}/participants/${person.id}`, body)) {
      setPeople(current => current.map(item => item.id === person.id ? person : item));
    }
  }

  return <section className="stack edition-configurator">
    <div className="edition-configurator__summary">
      <strong>{adults.length} adultos</strong>
      <span>{babies.length} bebés</span>
      <span>{giverCount} regaladores</span>
      <span>{receiverCount} receptores adultos</span>
      <span>{enabledIslandCount} unidades activas</span>
      <span>{babyGiverCount}/{expectedBabyGiverCount} personas adultas seleccionadas para regalar a bebés</span>
      {giverCount !== receiverCount && <strong className="text-destructive">El reparto adulto está desequilibrado</strong>}
      {babyGiverCount !== expectedBabyGiverCount && <strong className="text-destructive">Selecciona exactamente dos personas adultas por cada bebé para completar el reparto infantil.</strong>}
    </div>
    <p>Los roles «Regala a adultos» y «Recibe de adultos» preparan el sorteo adulto. «Regala a bebés» es independiente: cada bebé necesita dos regalos, y cada persona adulta seleccionada aporta un regalo a un bebé. Los dos regalos de cada bebé proceden de unidades distintas; nadie regala a un bebé de su propia unidad.</p>
    {locked && <p>Revoca el reparto vigente para modificar esta configuración.</p>}
    {islands.map((island) => {
      const islandDisabled = !island.enabled;
      const members = peopleByIsland.get(island.id) ?? [];
      const islandBusy = pending.has(island.id);
      return <Fragment key={island.id}>
      <article className="edition-configurator__island" data-island-id={island.id} aria-busy={islandBusy} style={{ borderTopColor: island.color ?? "#d6a84f" }}>
        <div className="cluster cluster--actions">
          <h2>{island.name}</h2>
          <Button variant={island.enabled ? "default" : "secondary"} size="sm" disabled={locked || islandBusy} onClick={() => changeIsland(island, { enabled: !island.enabled })}>{island.enabled ? "Unidad activa" : "Unidad desactivada"}</Button>
        </div>
        <div className="edition-configurator__table-scroll" role="region" aria-label={`Participantes de ${island.name}`} tabIndex={0}>
          <table className="edition-configurator__table">
            <thead><tr>
              <th scope="col">Nombre</th>
              <th scope="col">Participa</th>
              <th scope="col">Regala a adultos</th>
              <th scope="col">Recibe de adultos</th>
              <th scope="col">Regala a bebés</th>
              <th scope="col">Email</th>
              <th scope="col">WhatsApp</th>
            </tr></thead>
            <tbody>
          {members.map((person) => {
            const usesEmail = person.preferredChannel === "email" || person.preferredChannel === "both";
            const usesWhatsapp = person.preferredChannel === "whatsapp" || person.preferredChannel === "both";
            return <tr key={person.id}>
              <th scope="row"><div className="edition-configurator__person">
                <strong>{person.name}</strong>
                {person.isBaby && <Badge variant="secondary">Bebé</Badge>}
                {!person.isBaby && !person.hasEmail && !person.hasPhone && <Badge variant="outline">Sin contacto</Badge>}
              </div></th>
              <td><input type="checkbox" aria-label={`Participa: ${person.name}`} checked={person.enabled} disabled={locked || islandBusy || islandDisabled} onChange={(event) => changePerson(person, { enabled: event.target.checked })} /></td>
              <td><input type="checkbox" aria-label={`Regala a adultos: ${person.name}`} checked={person.canGive} disabled={locked || islandBusy || islandDisabled || !person.enabled || person.isBaby} onChange={(event) => changePerson(person, { canGive: event.target.checked })} /></td>
              <td><input type="checkbox" aria-label={`Recibe de adultos: ${person.name}`} checked={person.canReceive} disabled={locked || islandBusy || islandDisabled || !person.enabled || person.isBaby} onChange={(event) => changePerson(person, { canReceive: event.target.checked })} /></td>
              <td><input type="checkbox" aria-label={`Regala a bebés: ${person.name}`} checked={person.canGiveToBabies} disabled={locked || islandBusy || islandDisabled || !person.enabled || person.isBaby} onChange={(event) => changePerson(person, { canGiveToBabies: event.target.checked })} /></td>
              <td title={!person.hasEmail ? "Añade el email en Familia" : undefined}><input type="checkbox" aria-label={`Email: ${person.name}`} checked={usesEmail} disabled={locked || islandBusy || islandDisabled || !person.enabled || person.isBaby || !person.hasEmail} onChange={(event) => changePerson(person, { preferredChannel: channelFromChecks(event.target.checked, usesWhatsapp) })} /></td>
              <td title={!person.hasPhone ? "Añade el teléfono en Familia" : undefined}><input type="checkbox" aria-label={`WhatsApp: ${person.name}`} checked={usesWhatsapp} disabled={locked || islandBusy || islandDisabled || !person.enabled || person.isBaby || !person.hasPhone} onChange={(event) => changePerson(person, { preferredChannel: channelFromChecks(usesEmail, event.target.checked) })} /></td>
            </tr>;
          })}
            </tbody>
          </table>
        </div>
        {islandBusy && <div className="edition-configurator__saving-veil" aria-hidden="true" />}
      </article>
      <span className="sr-only" role="status">{islandBusy ? `Guardando ${island.name}.` : ""}</span>
      </Fragment>;
    })}
    {message && <p role="status">{message}</p>}
  </section>;
}
