import { registeredAdmin } from "@/db/admin-access";
import { observe } from "@/lib/logger";
import { availableDeliveryChannel, participantPhoneIsValid, phonePattern } from "@/lib/contact";
import { lockOwnedEdition, lockOwnedFamily, withEditableEdition } from "@/db/locks";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { db, tracedTransaction } from "@/db/client";
import {
  drawEditions,
  drawRules,
  draws,
  editionIslandConfigs,
  editionParticipants,
  families,
  familyIslands,
  participants
} from "@/db/schema";
import { listDeliveryAssignmentsForDraw } from "@/db/queries/assignments";
import { getDrawExposure } from "@/db/queries/notifications";
import { AppError } from "@/lib/errors";

export type EditionKind = "test" | "final";
async function getOwnedEdition(editionId: string, adminId: string) {
  const row = await db.query.drawEditions.findFirst({
    where: and(eq(drawEditions.id, editionId), registeredAdmin(adminId)),
    with: { family: true, draws: { where: ne(draws.status, "revoked"), limit: 1 } }
  });
  if (!row) return null;
  const { family, draws: attempts, ...edition } = row;
  return { edition, family, attempts };
}

export async function listOwnedEditions(adminId: string) {
  return observe("edition.list", {}, async () => {
    return db.select({
      edition: { id: drawEditions.id, name: drawEditions.name, year: drawEditions.year, kind: drawEditions.kind, status: drawEditions.status },
      family: { id: families.id, name: families.name }
    }).from(drawEditions)
      .innerJoin(families, eq(drawEditions.familyId, families.id))
      .where(registeredAdmin(adminId))
      .orderBy(desc(drawEditions.year), desc(drawEditions.createdAt));

  }, r => ({ editionCount: r.length }));
}

export async function getEditionDrawPage(adminId: string, editionId: string) {
  const [state] = await db.select({
    edition: { id: drawEditions.id, name: drawEditions.name, kind: drawEditions.kind },
    currentDraw: { id: draws.id, attemptNumber: draws.attemptNumber },
    participantCount: sql<number>`case when ${draws.id} is not null then 0 else (
      select count(*)::int from edition_participants ep
      join participants p on p.id = ep.participant_id
      join edition_island_configs ic on ic.edition_id = ep.edition_id and ic.family_island_id = p.family_island_id
      where ep.edition_id = ${drawEditions.id} and ep.enabled and ic.enabled
    ) end`
  }).from(drawEditions)
    .leftJoin(draws, and(eq(draws.editionId, drawEditions.id), ne(draws.status, "revoked")))
    .where(and(eq(drawEditions.id, editionId), registeredAdmin(adminId))).limit(1);
  if (!state) throw new AppError(404, "EDITION_NOT_FOUND", "No se ha encontrado la edición.");
  return state;
}

export async function createOwnedEdition(adminId: string, input: { familyId: string; name: string; year: number; kind: EditionKind }) {
  return observe("edition.create", { familyId: input.familyId, kind: input.kind, year: input.year }, async () => {
    return tracedTransaction(async (tx) => {
      await lockOwnedFamily(tx, adminId, input.familyId);
      if (input.kind === "final") {
        const [existing] = await tx.select({ id: drawEditions.id }).from(drawEditions)
          .where(and(eq(drawEditions.familyId, input.familyId), eq(drawEditions.year, input.year), eq(drawEditions.kind, "final"), ne(drawEditions.status, "archived"))).limit(1);
        if (existing) throw new AppError(409, "FINAL_EDITION_EXISTS", "Ya existe una edición definitiva para este año.");
      }
      const [edition] = await tx.insert(drawEditions).values({ ...input, status: "ready", createdByAdminId: adminId }).returning();
      await tx.execute(sql`insert into edition_island_configs (edition_id, family_island_id, enabled)
        select ${edition.id}::uuid, id, true from family_islands where family_id = ${input.familyId}::uuid`);
      await tx.execute(sql`insert into edition_participants
        (edition_id, participant_id, enabled, can_give, can_receive, is_baby, preferred_channel)
        select ${edition.id}::uuid, id, true, not is_baby, true, is_baby,
          (case
            when is_baby then null
            when preferred_channel = 'both' and coalesce(email, '') <> '' and phone ~ ${phonePattern.source} then 'both'
            when preferred_channel in ('email', 'both') and coalesce(email, '') <> '' then 'email'
            when preferred_channel in ('whatsapp', 'both') and phone ~ ${phonePattern.source} then 'whatsapp'
            else null
          end)::preferred_channel
        from participants where family_id = ${input.familyId}::uuid`);
      await tx.insert(drawRules).values({ editionId: edition.id, type: "NO_SAME_ISLAND", enabled: true, config: {} });
      return edition;
    });

  }, r => ({ editionId: r.id, nextStatus: r.status }));
}

export async function updateOwnedEdition(adminId: string, editionId: string, input: { name?: string; year?: number }) {
  return observe("edition.update", { editionId, changedFields: Object.keys(input) }, async () => {
    return withEditableEdition(adminId, editionId, async (tx, owned) => {
      if (Object.entries(input).every(([key, value]) => owned.edition[key as keyof typeof input] === value)) return owned.edition;
      const [edition] = await tx.update(drawEditions).set({ ...input, updatedAt: new Date() }).where(eq(drawEditions.id, editionId)).returning();
      return edition;
    });

  }, r => ({ nextStatus: r.status }));
}

export async function deleteOwnedEdition(adminId: string, editionId: string, confirmation: boolean) {
  return observe("edition.delete", { editionId }, async () => {
    if (confirmation !== true) throw new AppError(400, "CONFIRMATION_REQUIRED", "Confirma que quieres eliminar la edición.");
    return tracedTransaction(async (tx) => {
      await lockOwnedEdition(tx, adminId, editionId);
      await tx.delete(drawEditions).where(eq(drawEditions.id, editionId));
      return { deletedEditionId: editionId };
    });
  });
}

export async function updateEditionIsland(adminId: string, editionId: string, islandId: string, input: { enabled?: boolean; representativeParticipantId?: string | null }) {
  return observe("edition.island", { editionId, islandId, changedFields: Object.keys(input), enabled: input.enabled, representativeParticipantId: input.representativeParticipantId ?? undefined }, async () => {
    return withEditableEdition(adminId, editionId, async (tx, owned) => {
      const [island] = await tx.select({
        config: editionIslandConfigs,
        representativeValid: input.representativeParticipantId ? sql<boolean>`exists (
          select 1 from participants p join edition_participants ep on ep.participant_id = p.id
          where p.id = ${input.representativeParticipantId}::uuid and p.family_island_id = ${islandId}::uuid
            and not p.is_baby and ep.edition_id = ${editionId}::uuid and ep.enabled
        )` : sql<boolean>`true`
      }).from(editionIslandConfigs)
        .innerJoin(familyIslands, eq(editionIslandConfigs.familyIslandId, familyIslands.id))
        .where(and(eq(editionIslandConfigs.editionId, editionId), eq(familyIslands.id, islandId), eq(familyIslands.familyId, owned.family.id))).limit(1);
      if (!island) throw new AppError(404, "ISLAND_NOT_FOUND", "El núcleo no pertenece a esta edición.");
      if (!island.representativeValid) throw new AppError(422, "INVALID_ISLAND_REPRESENTATIVE", "El representante debe ser un adulto activo de la unidad.");
      if (Object.entries(input).every(([key, value]) => island.config[key as keyof typeof input] === value)) return island.config;
      const [config] = await tx.update(editionIslandConfigs).set({ ...input, updatedAt: new Date() })
        .where(and(eq(editionIslandConfigs.editionId, editionId), eq(editionIslandConfigs.familyIslandId, islandId))).returning();
      if (!config) throw new AppError(404, "ISLAND_CONFIG_NOT_FOUND", "No se ha encontrado la configuración del núcleo.");
      return config;
    });

  }, undefined);
}

export async function updateEditionParticipant(adminId: string, editionId: string, participantId: string, input: Partial<{ enabled: boolean; canGive: boolean; canReceive: boolean; preferredChannel: "email" | "whatsapp" | "both" | null }>) {
  return observe("edition.participant", { editionId, participantId, changedFields: Object.keys(input), enabled: input.enabled, canGive: input.canGive, canReceive: input.canReceive, channel: input.preferredChannel ?? undefined }, async () => {
    return withEditableEdition(adminId, editionId, async (tx, owned) => {
      const [person] = await tx.select({
        isBaby: participants.isBaby,
        email: participants.email,
        phone: participants.phone,
        config: editionParticipants
      }).from(participants)
        .innerJoin(editionParticipants, and(eq(editionParticipants.participantId, participants.id), eq(editionParticipants.editionId, editionId)))
        .where(and(eq(participants.id, participantId), eq(participants.familyId, owned.family.id))).limit(1);
      if (!person) throw new AppError(404, "PARTICIPANT_NOT_FOUND", "No se ha encontrado la persona.");
      const changes = {
        ...input,
        ...(person.config.preferredChannel === "manual" && input.preferredChannel === undefined ? { preferredChannel: null } : {})
      };
      const next = { ...person.config, ...changes };
      if (person.isBaby && (next.canGive || !next.canReceive || next.preferredChannel !== null)) {
        throw new AppError(422, "INVALID_BABY_CONFIGURATION", "Un bebé activo recibe, no regala y no tiene canal de contacto.");
      }
      if (next.preferredChannel !== availableDeliveryChannel(next.preferredChannel === "manual" ? null : next.preferredChannel, Boolean(person.email), participantPhoneIsValid(person.phone ?? ""))) {
        throw new AppError(422, "MISSING_DELIVERY_CONTACT", "Ese canal no está disponible hasta que añadas el contacto en Familia.");
      }
      if (next.enabled && !next.canGive && !next.canReceive) throw new AppError(422, "PARTICIPANT_WITHOUT_ROLE", "Una persona activa debe regalar, recibir o ambas cosas.");
      if (Object.entries(changes).every(([key, value]) => person.config[key as keyof typeof changes] === value)) return person.config;
      const [config] = await tx.update(editionParticipants).set({ ...changes, updatedAt: new Date() })
        .where(and(eq(editionParticipants.editionId, editionId), eq(editionParticipants.participantId, participantId))).returning();
      if (!config) throw new AppError(404, "PARTICIPANT_CONFIG_NOT_FOUND", "La persona no pertenece a esta edición.");
      return config;
    });

  }, undefined);
}

export async function getEditionAppState(adminId: string, editionId: string, view: "configuration" | "draw" | "deliveries" = "configuration") {
  return observe("edition.state", { editionId, view }, async () => {
    if (view === "configuration") {
      const row = await db.query.drawEditions.findFirst({
        where: and(eq(drawEditions.id, editionId), registeredAdmin(adminId)),
        with: {
          family: true,
          islandConfigs: { with: { island: true } },
          participants: { with: { participant: true } },
          draws: { orderBy: desc(draws.attemptNumber) },
          rules: true,
          exclusions: true
        }
      });
      if (!row) throw new AppError(404, "EDITION_NOT_FOUND", "No se ha encontrado la edición.");
      const { family, islandConfigs, participants: people, draws: attempts, rules, exclusions, ...edition } = row;
      const currentDraw = attempts.find(attempt => attempt.status !== "revoked") ?? null;
      const exposure = currentDraw ? await getDrawExposure(currentDraw.id) : { notifications: 0, manual: null, opened: 0 };
      return {
        edition, family,
        islands: islandConfigs.map(({ island, ...config }) => ({ island, config })),
        participants: people.map(({ participant, ...config }) => ({ participant, config })),
        attempts, currentDraw, rules, exclusions, deliveries: [], exposure
      };
    }
    const owned = await getOwnedEdition(editionId, adminId);
    if (!owned) throw new AppError(404, "EDITION_NOT_FOUND", "No se ha encontrado la edición.");
    const attempts = owned.attempts;
    const [islandRows, participantRows] = await Promise.all([
      view === "deliveries" ? Promise.resolve([]) : db.select({ island: familyIslands, config: editionIslandConfigs }).from(editionIslandConfigs)
        .innerJoin(familyIslands, eq(editionIslandConfigs.familyIslandId, familyIslands.id))
        .where(eq(editionIslandConfigs.editionId, editionId)),
      view === "deliveries" ? Promise.resolve([]) : db.select({ participant: participants, config: editionParticipants }).from(editionParticipants)
        .innerJoin(participants, eq(editionParticipants.participantId, participants.id))
        .where(eq(editionParticipants.editionId, editionId))
    ]);
    const currentDraw = attempts.find((attempt) => attempt.status !== "revoked") ?? null;
    let deliveries: Array<{
      id: string;
      name: string;
      giverKind: "participant" | "familyIsland";
      preferredChannel: "email" | "whatsapp" | "both" | null;
      emailStatus: "skipped" | "pending" | "missing" | "sent" | "delivered" | "failed" | "read" | "unknown";
      whatsappStatus: "skipped" | "pending" | "missing" | "sent" | "delivered" | "failed" | "read" | "unknown";
      legacyToken: boolean;
      opened: boolean;
    }> = [];
    let exposure: { notifications: number; manual: number | null; opened: number } = { notifications: 0, manual: null, opened: 0 };
    if (currentDraw && view === "deliveries") {
      const assignmentRows = await listDeliveryAssignmentsForDraw(currentDraw.id);
      deliveries = assignmentRows.map(({ assignment, giver, giverIsland, emailLog, whatsappLog }) => {
        const latestFor = (channel: "email" | "whatsapp") => {
          const log = channel === "email" ? emailLog : whatsappLog;
          const status = log?.status;
          if (status === "pending" && log?.error?.startsWith("outcome_unknown:")) return "unknown" as const;
          return status === "sent" || status === "pending" || status === "delivered" || status === "failed" || status === "read" ? status : null;
        };
        const rawChannel = giver?.preferredChannel ?? giverIsland?.preferredChannel ?? null;
        const channel = rawChannel === "manual" ? null : rawChannel;
        const email = giver?.email ?? giverIsland?.representativeEmail ?? null;
        const phone = giver?.phone ?? giverIsland?.representativePhone ?? null;
        const usesEmail = channel === "email" || channel === "both";
        const usesWhatsapp = channel === "whatsapp" || channel === "both";
        return {
          id: assignment.id,
          name: giver?.name ?? `${giverIsland!.name} · ${giverIsland!.representativeName}`,
          giverKind: giver ? "participant" as const : "familyIsland" as const,
          preferredChannel: channel,
          emailStatus: usesEmail ? (email ? latestFor("email") ?? "pending" as const : "missing" as const) : "skipped" as const,
          whatsappStatus: usesWhatsapp ? (phone ? latestFor("whatsapp") ?? "pending" as const : "missing" as const) : "skipped" as const,
          legacyToken: !assignment.revealTokenCiphertext,
          opened: Boolean(assignment.openedAt)
        };
      });
    }
    return { ...owned, islands: islandRows, participants: participantRows, attempts, currentDraw, rules: [], exclusions: [], deliveries, exposure };

  }, r => ({ familyId: r.family.id, participantCount: r.participants.length, islandCount: r.islands.length, drawId: r.currentDraw?.id, rowCount: r.deliveries.length }));
}

export { generateEditionDraw, revokeEditionDraw } from "./drawLifecycle";
