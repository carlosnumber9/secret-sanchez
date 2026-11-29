import { eq } from "drizzle-orm";
import type { Transaction } from "@/db/locks";
import { families } from "@/db/schema";
import { AppError } from "@/lib/errors";

export async function readLockedFamilySnapshot(tx: Transaction, familyId: string) {
  const row = await tx.query.families.findFirst({
    columns: { id: true },
    where: eq(families.id, familyId),
    with: { islands: true, participants: true }
  });
  if (!row) throw new AppError(404, "FAMILY_NOT_FOUND", "No se ha encontrado la familia.");
  return row;
}
