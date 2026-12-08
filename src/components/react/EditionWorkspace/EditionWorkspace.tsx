import { useEffect, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import EditionConfigurator from "../EditionConfigurator/EditionConfigurator";
import RevokeDraw from "../RevokeDraw/RevokeDraw";
import { refreshData } from "@/lib/refresh-data";
import type { EditionView } from "@/lib/admin-view-models";
import { createAsyncLifetime } from "@/lib/async-lifetime";
import EditionPhaseTabs from "../EditionPhaseTabs/EditionPhaseTabs";
import DrawGenerator from "../DrawGenerator/DrawGenerator";
import "./EditionWorkspace.css";

export default function EditionWorkspace({ initialState }: { initialState: EditionView }) {
  const [state, setState] = useState(initialState);
  const [version, setVersion] = useState(0);
  const [generationPending, setGenerationPending] = useState(false);
  const [configurationPending, setConfigurationPending] = useState(false);
  const lifetime = useRef(createAsyncLifetime());
  useEffect(() => {
    lifetime.current.activate();
    return () => lifetime.current.dispose();
  }, []);
  const { edition, currentDraw } = state;
  const locked = Boolean(currentDraw) || generationPending || edition.status === "archived";
  async function refresh() {
    const completion = lifetime.current.capture();
    const data = await refreshData<EditionView>(`/api/admin/editions/${edition.id}`);
    if (!completion.isCurrent()) return;
    setState(data);
    setGenerationPending(false);
    setVersion(value => value + 1);
  }
  return <>
    <EditionPhaseTabs edition={edition} phase="participants" hasDraw={Boolean(currentDraw)} />
    <Card className="edition-workspace__card"><CardContent className="edition-workspace__content"><div className="stack edition-workspace__section"><h2>Participantes y roles</h2><p>Los núcleos desactivados prevalecen sobre la configuración individual.</p>
      <EditionConfigurator key={`people-${version}`} editionId={edition.id} initialIslands={state.islands} initialPeople={state.people} locked={locked} onPendingChange={setConfigurationPending} />
    </div></CardContent></Card>
    {!currentDraw && edition.status !== "archived" && <DrawGenerator editionId={edition.id} onGenerated={refresh} onPendingChange={setGenerationPending} disabled={configurationPending} />}
    {currentDraw && <Card className="edition-workspace__card bg-[var(--glass-secondary)]"><CardContent className="edition-workspace__content edition-workspace__content--inset"><div className="stack"><h2>Revertir intento {currentDraw.attemptNumber}</h2>
      <RevokeDraw editionId={edition.id} drawId={currentDraw.id} exposure={state.exposure} onRevoked={refresh} />
    </div></CardContent></Card>}
    {state.revokedAttempts.length > 0 && <Card className="edition-workspace__card"><CardContent className="edition-workspace__content edition-workspace__content--inset"><div className="stack"><h2>Intentos anulados</h2>
      {state.revokedAttempts.map(attempt => <p key={attempt.id}>Intento {attempt.attemptNumber} · anulado</p>)}
    </div></CardContent></Card>}
  </>;
}
