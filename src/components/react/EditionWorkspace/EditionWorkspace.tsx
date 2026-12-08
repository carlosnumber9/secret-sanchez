import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import EditionConfigurator from "../EditionConfigurator/EditionConfigurator";
import RevokeDraw from "../RevokeDraw/RevokeDraw";
import { refreshData } from "@/lib/refresh-data";
import type { EditionView } from "@/lib/admin-view-models";
import { getEditionStatusLabel } from "@/services/editions/status";
import "./EditionWorkspace.css";

export default function EditionWorkspace({ initialState }: { initialState: EditionView }) {
  const [state, setState] = useState(initialState);
  const [version, setVersion] = useState(0);
  const { edition, currentDraw } = state;
  const locked = Boolean(currentDraw) || edition.status === "archived";
  async function refresh() {
    setState(await refreshData<EditionView>(`/api/admin/editions/${edition.id}`));
    setVersion(value => value + 1);
  }
  return <>
    <div className="section-header edition-workspace__heading"><h1>{edition.name}</h1><div className="cluster">
      <Badge className="min-h-6 px-2.5 text-muted-foreground" variant="outline">{getEditionStatusLabel(edition.status)}</Badge>
    </div></div>
    <div className="cluster cluster--actions edition-workspace__actions"><a className={buttonVariants({ size: "lg" })} href={`/ediciones/${edition.id}/sorteo`}>{currentDraw ? "Ver reparto" : "Ir al reparto"}</a>
      {currentDraw && <a className={buttonVariants({ variant: "secondary" })} href={`/ediciones/${edition.id}/envios`}>Ver envíos</a>}</div>
    <Card className="edition-workspace__card"><CardContent className="edition-workspace__content"><div className="stack edition-workspace__section"><h2>Participantes y roles</h2><p>Los núcleos desactivados prevalecen sobre la configuración individual.</p>
      <EditionConfigurator key={`people-${version}`} editionId={edition.id} initialIslands={state.islands} initialPeople={state.people} locked={locked} />
    </div></CardContent></Card>
    {currentDraw && <Card className="edition-workspace__card bg-[var(--glass-secondary)]"><CardContent className="edition-workspace__content edition-workspace__content--inset"><div className="stack"><h2>Revertir intento {currentDraw.attemptNumber}</h2>
      <RevokeDraw editionId={edition.id} drawId={currentDraw.id} exposure={state.exposure} onRevoked={refresh} />
    </div></CardContent></Card>}
    {state.revokedAttempts.length > 0 && <Card className="edition-workspace__card"><CardContent className="edition-workspace__content edition-workspace__content--inset"><div className="stack"><h2>Intentos anulados</h2>
      {state.revokedAttempts.map(attempt => <p key={attempt.id}>Intento {attempt.attemptNumber} · anulado</p>)}
    </div></CardContent></Card>}
  </>;
}
