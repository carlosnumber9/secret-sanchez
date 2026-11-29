import { registeredAdmin } from "@/db/admin-access";
import { observe } from "@/lib/logger";
import { and, eq, sql } from "drizzle-orm";
import { db, tracedTransaction } from "@/db/client";
import { drawEditions, families } from "@/db/schema";
import { AppError } from "@/lib/errors";

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function lockOwnedEdition(tx: Transaction, adminId: string, editionId: string) {
  return observe("db.lock.edition", { editionId }, async () => {
    const [reference] = await tx.select({ familyId: drawEditions.familyId }).from(drawEditions)
      .where(eq(drawEditions.id, editionId)).limit(1);
    if (!reference) throw new AppError(404, "EDITION_NOT_FOUND", "No se ha encontrado la edición.");
    const [family] = await tx.select().from(families)
      .where(and(eq(families.id, reference.familyId), registeredAdmin(adminId))).for("update").limit(1);
    if (!family) throw new AppError(404, "EDITION_NOT_FOUND", "No se ha encontrado la edición.");
    const [edition] = await tx.select().from(drawEditions)
      .where(and(eq(drawEditions.id, editionId), eq(drawEditions.familyId, family.id))).for("update").limit(1);
    if (!edition) throw new AppError(404, "EDITION_NOT_FOUND", "No se ha encontrado la edición.");
    return { family, edition };

  }, undefined, { debug: true });
}

export async function withEditableEdition<T>(adminId: string, editionId: string, work: (tx: Transaction, owned: Awaited<ReturnType<typeof lockOwnedEdition>>) => Promise<T>) {
  return observe("db.edition.edit", { editionId }, async () => {
    return tracedTransaction(async (tx) => {
      const [owned] = await tx.select({ edition: drawEditions, family: families }).from(drawEditions)
        .innerJoin(families, eq(drawEditions.familyId, families.id))
        .where(and(eq(drawEditions.id, editionId), registeredAdmin(adminId))).for("update", { of: families }).limit(1);
      if (!owned) throw new AppError(404, "EDITION_NOT_FOUND", "No se ha encontrado la edición.");
      const [state] = await tx.select({
        edition: drawEditions,
        hasCurrentDraw: sql<boolean>`exists (select 1 from draws where draws.edition_id = ${drawEditions.id} and draws.status <> 'revoked')`
      }).from(drawEditions).where(eq(drawEditions.id, editionId)).for("update").limit(1);
      if (!state) throw new AppError(404, "EDITION_NOT_FOUND", "No se ha encontrado la edición.");
      owned.edition = state.edition;
      if (state.hasCurrentDraw || owned.edition.status === "archived") throw new AppError(409, "EDITION_LOCKED", "Revoca el reparto vigente antes de cambiar una edición activa; las archivadas no se pueden editar.");
      return work(tx, owned);
    });

  }, undefined, { debug: true });
}

export async function lockOwnedFamily(tx: Transaction, adminId: string, familyId: string) {
  return observe("db.lock.family", { familyId }, async () => {
    const [family] = await tx.select().from(families)
      .where(and(eq(families.id, familyId), registeredAdmin(adminId))).for("update").limit(1);
    if (!family) throw new AppError(404, "FAMILY_NOT_FOUND", "No se ha encontrado la familia.");
    return family;

  }, undefined, { debug: true });
}
