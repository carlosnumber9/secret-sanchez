import { randomInt } from "node:crypto";
import { logger } from "@/lib/logger";

export type SimulationParticipant = { name: string; isBaby: boolean };
export type SimulationKind = "adult" | "baby";
export type SimulationPair = { giverName: string; receiverName: string; kind: SimulationKind };
export type SimulationLoadResult = { pair: SimulationPair | null; error: string | null; status: number };

type SimulationDependencies = {
  getFamily: (adminId: string) => Promise<{ id: string } | null>;
  getParticipants: (familyId: string) => Promise<SimulationParticipant[]>;
  randomIndex: (length: number) => number;
  logFailure: (error: unknown) => void;
};

const dependencies: SimulationDependencies = {
  getFamily: async (adminId) => {
    const { getActiveFamilyGroupForAdmin } = await import("@/db/queries/familyGroups");
    return getActiveFamilyGroupForAdmin(adminId);
  },
  getParticipants: async (familyId) => {
    const { listParticipants } = await import("@/db/queries/participants");
    return listParticipants(familyId);
  },
  randomIndex: randomInt,
  logFailure: (error) => { logger.error("admin.state.failed", error); }
};

export function selectSimulationPair(
  participants: SimulationParticipant[],
  kind: SimulationKind,
  randomIndex: (length: number) => number
): SimulationPair | null {
  const adults = participants.filter((participant) => !participant.isBaby);
  const receivers = kind === "baby" ? participants.filter((participant) => participant.isBaby) : adults;
  if (adults.length === 0 || receivers.length === 0 || (kind === "adult" && adults.length < 2)) return null;

  const giverIndex = randomIndex(adults.length);
  const eligibleReceivers = receivers.filter((_, index) => kind === "baby" || index !== giverIndex);
  if (eligibleReceivers.length === 0) return null;
  const receiverName = eligibleReceivers[randomIndex(eligibleReceivers.length)].name;
  return {
    giverName: adults[giverIndex].name,
    receiverName: kind === "baby" ? `${receiverName} - Regalo ${randomIndex(2) + 1}` : receiverName,
    kind
  };
}

export async function loadSimulation(
  adminId: string,
  kind: SimulationKind,
  overrides: Partial<SimulationDependencies> = {}
): Promise<SimulationLoadResult> {
  const deps = { ...dependencies, ...overrides };
  try {
    const family = await deps.getFamily(adminId);
    const participants = family ? await deps.getParticipants(family.id) : [];
    const pair = selectSimulationPair(participants, kind, deps.randomIndex);
    const error = pair ? null : kind === "adult"
      ? "Se necesitan al menos dos participantes adultos para simular una asignación."
      : "Se necesitan participantes adultos y al menos un bebé para simular una asignación.";
    return { pair, error, status: 200 };
  } catch (error) {
    deps.logFailure(error);
    return {
      pair: null,
      error: "No se pudo cargar la simulación. Inténtalo de nuevo más tarde.",
      status: 503
    };
  }
}
