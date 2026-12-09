import { useState } from "react";
import RevealPresentation from "./RevealPresentation";
import type { SimulationPair } from "@/services/draw/simulation";

type Props = { pair: SimulationPair | null; error: string | null };

export default function SimulationReveal({ pair, error }: Props) {
  if (!pair) return <section className="reveal-gift reveal-gift--message"><h1 role={error ? "alert" : undefined}>{error}</h1></section>;
  return <SimulationPairReveal key={`${pair.giverName}:${pair.kind}:${pair.receiverName}`} pair={pair} />;
}

function SimulationPairReveal({ pair }: { pair: SimulationPair }) {
  const [opened, setOpened] = useState(false);
  return <RevealPresentation
    giverName={pair.giverName}
    kind={pair.kind}
    opened={opened}
    receiverName={opened ? pair.receiverName : undefined}
    onOpen={() => pair.receiverName}
    onOpened={() => setOpened(true)}
  />;
}
