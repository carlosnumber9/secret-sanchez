import { useState } from "react";
import RevealPresentation from "./RevealPresentation";
import type { SimulationPair } from "@/services/draw/simulation";

type Props = { pair: SimulationPair | null; error: string | null };

export default function SimulationReveal({ pair, error }: Props) {
  const [opened, setOpened] = useState(false);
  if (!pair) return <section className="reveal-gift"><h1 role={error ? "alert" : undefined}>{error}</h1></section>;
  return <RevealPresentation
    giverName={pair.giverName}
    kind={pair.kind}
    opened={opened}
    receiverName={opened ? pair.receiverName : undefined}
    onOpen={() => setOpened(true)}
  />;
}
