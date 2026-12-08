export type AssignmentKind = "adult" | "baby";

export function assignmentKindLabel(kind: AssignmentKind): string {
  return kind === "baby" ? "Regalo para bebé" : "Regalo";
}

export function toggleAssignmentVisibility(visibleIds: Set<string>, assignmentId: string): Set<string> {
  const next = new Set(visibleIds);
  if (next.has(assignmentId)) next.delete(assignmentId);
  else next.add(assignmentId);
  return next;
}
