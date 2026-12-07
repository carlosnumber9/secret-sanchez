export type EditionConfiguredParticipant = {
  id: string;
  familyIslandId: string;
  enabled: boolean;
  islandEnabled: boolean;
  canGive: boolean;
  canReceive: boolean;
  canGiveToBabies: boolean;
  isBaby: boolean;
};

export function resolveEditionParticipants<T extends EditionConfiguredParticipant>(participants: T[]) {
  return participants.filter((participant) => participant.enabled && participant.islandEnabled);
}

export function validateEditionRoles(participants: EditionConfiguredParticipant[]) {
  const enabled = resolveEditionParticipants(participants);
  if (!enabled.length) return "Activa al menos una persona para realizar el sorteo.";
  if (enabled.some((participant) => participant.isBaby && (participant.canGive || participant.canGiveToBabies || !participant.canReceive))) {
    return "Los bebés activos reciben regalo, pero no pueden regalar.";
  }
  const adults = enabled.filter((participant) => !participant.isBaby);
  if (adults.some((participant) => !participant.canGive && !participant.canReceive && !participant.canGiveToBabies)) {
    return "Una persona activa debe regalar, recibir o ambas cosas.";
  }
  const giverCount = adults.filter((participant) => participant.canGive).length;
  const receiverCount = adults.filter((participant) => participant.canReceive).length;
  if (giverCount === 0 && receiverCount === 0) return null;
  if (giverCount < 2) return "Se necesitan al menos dos personas que regalen.";
  if (giverCount !== receiverCount) return "El número de personas que regalan y reciben debe coincidir.";
  return null;
}

export function nextAttemptNumber(attemptNumbers: number[], lastUsed = 0) {
  return Math.max(lastUsed, 0, ...attemptNumbers) + 1;
}
