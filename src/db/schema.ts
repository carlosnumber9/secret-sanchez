import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar
} from "drizzle-orm/pg-core";

export const editionKind = pgEnum("edition_kind", ["test", "final"]);
export const editionStatus = pgEnum("edition_status", ["ready", "drawn", "sent", "archived"]);
export const drawStatus = pgEnum("draw_status", ["draft", "generated", "locked", "sent", "revoked"]);
export const preferredChannel = pgEnum("preferred_channel", ["email", "whatsapp", "both", "manual"]);
export const notificationChannel = pgEnum("notification_channel", ["email", "whatsapp", "manual"]);
export const notificationStatus = pgEnum("notification_status", [
  "pending",
  "sent",
  "delivered",
  "failed",
  "opened",
  "read",
  "manual"
]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
};

export const adminUsers = pgTable(
  "admin_users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    authUserId: uuid("auth_user_id"),
    email: varchar("email", { length: 320 }).notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("admin_users_email_idx").on(sql`lower(${table.email})`),
    uniqueIndex("admin_users_auth_user_id_idx").on(table.authUserId)
  ]
).enableRLS();

export const families = pgTable("families", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 180 }).notNull(),
  slug: varchar("slug", { length: 180 }).notNull().unique(),
  ownerAdminId: uuid("owner_admin_id")
    .notNull()
    .references(() => adminUsers.id),
  themeConfig: jsonb("theme_config"),
  ...timestamps
}, (table) => [index("families_owner_created_idx").on(table.ownerAdminId, table.createdAt)]).enableRLS();

export const familyIslands = pgTable("family_islands", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id")
    .notNull()
    .references(() => families.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 180 }).notNull(),
  color: varchar("color", { length: 32 }),
  description: text("description"),
  ...timestamps
}, (table) => [index("family_islands_family_created_idx").on(table.familyId, table.createdAt)]).enableRLS();

export const participants = pgTable("participants", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id")
    .notNull()
    .references(() => families.id, { onDelete: "cascade" }),
  familyIslandId: uuid("family_island_id")
    .notNull()
    .references(() => familyIslands.id),
  name: varchar("name", { length: 180 }).notNull(),
  email: varchar("email", { length: 320 }),
  phone: varchar("phone", { length: 48 }),
  avatarUrl: text("avatar_url"),
  preferredChannel: preferredChannel("preferred_channel").default("email"),
  isBaby: boolean("is_baby").default(false).notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),
  ...timestamps
}, (table) => [
    index("participants_family_layout_idx").on(table.familyId, table.familyIslandId, table.sortOrder, table.createdAt),
    index("participants_island_order_idx").on(table.familyIslandId, table.sortOrder),
  check("participants_baby_without_contact_check", sql`not ${table.isBaby} or (${table.email} is null and ${table.phone} is null and ${table.preferredChannel} is null)`)
]).enableRLS();

export const drawEditions = pgTable(
  "draw_editions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 180 }).notNull(),
    year: integer("year").notNull(),
    kind: editionKind("kind").notNull(),
    status: editionStatus("status").default("ready").notNull(),
    createdByAdminId: uuid("created_by_admin_id").references(() => adminUsers.id),
    ...timestamps
  },
  (table) => [
    index("draw_editions_family_history_idx").on(table.familyId, table.year.desc().nullsFirst(), table.createdAt.desc().nullsFirst()),
    uniqueIndex("draw_editions_one_final_per_year_idx")
      .on(table.familyId, table.year)
      .where(sql`${table.kind} = 'final' and ${table.status} <> 'archived'`)
  ]
).enableRLS();

export const editionParticipants = pgTable(
  "edition_participants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionId: uuid("edition_id")
      .notNull()
      .references(() => drawEditions.id, { onDelete: "cascade" }),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").default(true).notNull(),
    canGive: boolean("can_give").default(true).notNull(),
    canReceive: boolean("can_receive").default(true).notNull(),
    isBaby: boolean("is_baby").default(false).notNull(),
    preferredChannel: preferredChannel("preferred_channel"),
    ...timestamps
  },
  (table) => [
    index("edition_participants_person_idx").on(table.participantId),
    uniqueIndex("edition_participants_edition_participant_idx").on(table.editionId, table.participantId),
    check("edition_participants_baby_roles_check", sql`not ${table.isBaby} or (not ${table.canGive} and ${table.canReceive} and ${table.preferredChannel} is null)`)
  ]
).enableRLS();

export const editionIslandConfigs = pgTable(
  "edition_island_configs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionId: uuid("edition_id")
      .notNull()
      .references(() => drawEditions.id, { onDelete: "cascade" }),
    familyIslandId: uuid("family_island_id")
      .notNull()
      .references(() => familyIslands.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").default(true).notNull(),
    representativeParticipantId: uuid("representative_participant_id").references(() => participants.id, { onDelete: "set null" }),
    ...timestamps
  },
  (table) => [uniqueIndex("edition_island_configs_edition_island_idx").on(table.editionId, table.familyIslandId)]
).enableRLS();

export const drawRules = pgTable("draw_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  editionId: uuid("edition_id")
    .notNull()
    .references(() => drawEditions.id, { onDelete: "cascade" }),
  type: varchar("type", { length: 80 }).notNull(),
  enabled: boolean("enabled").default(true).notNull(),
  config: jsonb("config").default({}).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, (table) => [index("draw_rules_edition_idx").on(table.editionId)]).enableRLS();

export const exclusionRules = pgTable("exclusion_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  editionId: uuid("edition_id")
    .notNull()
    .references(() => drawEditions.id, { onDelete: "cascade" }),
  fromParticipantId: uuid("from_participant_id")
    .notNull()
    .references(() => participants.id, { onDelete: "cascade" }),
  toParticipantId: uuid("to_participant_id")
    .notNull()
    .references(() => participants.id, { onDelete: "cascade" }),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, (table) => [index("exclusion_rules_edition_idx").on(table.editionId)]).enableRLS();

export const draws = pgTable(
  "draws",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionId: uuid("edition_id")
      .notNull()
      .references(() => drawEditions.id, { onDelete: "cascade" }),
    attemptNumber: integer("attempt_number").notNull(),
    status: drawStatus("status").default("draft").notNull(),
    seed: varchar("seed", { length: 120 }),
    generatedByAdminId: uuid("generated_by_admin_id").references(() => adminUsers.id),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedByAdminId: uuid("revoked_by_admin_id").references(() => adminUsers.id),
    revokeReason: text("revoke_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("draws_edition_attempt_idx").on(table.editionId, table.attemptNumber),
    uniqueIndex("draws_one_current_per_edition_idx")
      .on(table.editionId)
      .where(sql`${table.status} <> 'revoked'`)
  ]
).enableRLS();

export const drawParticipants = pgTable(
  "draw_participants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    drawId: uuid("draw_id")
      .notNull()
      .references(() => draws.id, { onDelete: "cascade" }),
    sourceParticipantId: uuid("source_participant_id").references(() => participants.id, { onDelete: "set null" }),
    sourceFamilyIslandId: uuid("source_family_island_id").references(() => familyIslands.id, { onDelete: "set null" }),
    name: varchar("name", { length: 180 }).notNull(),
    email: varchar("email", { length: 320 }),
    phone: varchar("phone", { length: 48 }),
    preferredChannel: preferredChannel("preferred_channel"),
    isBaby: boolean("is_baby").default(false).notNull(),
    familyIslandName: varchar("family_island_name", { length: 180 }).notNull(),
    canGive: boolean("can_give").notNull(),
    canReceive: boolean("can_receive").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("draw_participants_source_idx").on(table.sourceParticipantId, table.drawId),uniqueIndex("draw_participants_draw_source_idx").on(table.drawId, table.sourceParticipantId)]
).enableRLS();

export const drawIslands = pgTable(
  "draw_islands",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    drawId: uuid("draw_id")
      .notNull()
      .references(() => draws.id, { onDelete: "cascade" }),
    sourceFamilyIslandId: uuid("source_family_island_id").references(() => familyIslands.id, { onDelete: "set null" }),
    name: varchar("name", { length: 180 }).notNull(),
    representativeSourceParticipantId: uuid("representative_source_participant_id").references(() => participants.id, { onDelete: "set null" }),
    representativeName: varchar("representative_name", { length: 180 }).notNull(),
    representativeEmail: varchar("representative_email", { length: 320 }),
    representativePhone: varchar("representative_phone", { length: 48 }),
    preferredChannel: preferredChannel("preferred_channel").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [uniqueIndex("draw_islands_draw_source_idx").on(table.drawId, table.sourceFamilyIslandId)]
).enableRLS();

export const assignments = pgTable(
  "assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    drawId: uuid("draw_id")
      .notNull()
      .references(() => draws.id, { onDelete: "cascade" }),
    giverId: uuid("giver_id").references(() => drawParticipants.id, { onDelete: "cascade" }),
    giverIslandId: uuid("giver_island_id").references(() => drawIslands.id, { onDelete: "cascade" }),
    receiverId: uuid("receiver_id")
      .notNull()
      .references(() => drawParticipants.id, { onDelete: "cascade" }),
    revealTokenHash: varchar("reveal_token_hash", { length: 64 }).notNull().unique(),
    revealTokenCiphertext: text("reveal_token_ciphertext"),
    tokenCreatedAt: timestamp("token_created_at", { withTimezone: true }).defaultNow().notNull(),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("assignments_draw_giver_idx").on(table.drawId, table.giverId).where(sql`${table.giverId} is not null`),
    uniqueIndex("assignments_draw_giver_island_idx").on(table.drawId, table.giverIslandId).where(sql`${table.giverIslandId} is not null`),
    uniqueIndex("assignments_draw_receiver_idx").on(table.drawId, table.receiverId),
    check("assignments_exactly_one_giver_check", sql`num_nonnulls(${table.giverId}, ${table.giverIslandId}) = 1`)
  ]
).enableRLS();

export const notificationLogs = pgTable("notification_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  assignmentId: uuid("assignment_id")
    .notNull()
    .references(() => assignments.id, { onDelete: "cascade" }),
  channel: notificationChannel("channel").notNull(),
  recipient: varchar("recipient", { length: 320 }).notNull(),
  status: notificationStatus("status").default("pending").notNull(),
  providerMessageId: text("provider_message_id"),
  error: text("error"),
  idempotencyKey: varchar("idempotency_key", { length: 128 }).unique(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, (table) => [
    index("notification_logs_assignment_history_idx").on(table.assignmentId, table.channel, table.createdAt.desc().nullsFirst(), table.id.desc().nullsFirst()),uniqueIndex("notification_logs_provider_message_idx").on(table.providerMessageId).where(sql`${table.providerMessageId} is not null`)]).enableRLS();

export const requestRateLimits = pgTable("request_rate_limits", {
  keyHash: varchar("key_hash", { length: 64 }).primaryKey(),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(),
  attempts: integer("attempts").default(1).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull()
}, (table) => [index("request_rate_limits_expiry_idx").on(table.expiresAt), check("request_rate_limits_attempts_check", sql`${table.attempts} > 0`)]).enableRLS();

export const familiesRelations = relations(families, ({ one, many }) => ({
  owner: one(adminUsers, { fields: [families.ownerAdminId], references: [adminUsers.id] }),
  islands: many(familyIslands),
  participants: many(participants),
  editions: many(drawEditions)
}));

export const drawEditionsRelations = relations(drawEditions, ({ one, many }) => ({
  family: one(families, { fields: [drawEditions.familyId], references: [families.id] }),
  islandConfigs: many(editionIslandConfigs),
  participants: many(editionParticipants),
  draws: many(draws),
  rules: many(drawRules),
  exclusions: many(exclusionRules)
}));

export const editionIslandConfigsRelations = relations(editionIslandConfigs, ({ one }) => ({
  edition: one(drawEditions, { fields: [editionIslandConfigs.editionId], references: [drawEditions.id] }),
  island: one(familyIslands, { fields: [editionIslandConfigs.familyIslandId], references: [familyIslands.id] })
}));

export const editionParticipantsRelations = relations(editionParticipants, ({ one }) => ({
  edition: one(drawEditions, { fields: [editionParticipants.editionId], references: [drawEditions.id] }),
  participant: one(participants, { fields: [editionParticipants.participantId], references: [participants.id] })
}));

export const drawRulesRelations = relations(drawRules, ({ one }) => ({
  edition: one(drawEditions, { fields: [drawRules.editionId], references: [drawEditions.id] })
}));

export const exclusionRulesRelations = relations(exclusionRules, ({ one }) => ({
  edition: one(drawEditions, { fields: [exclusionRules.editionId], references: [drawEditions.id] })
}));

export const familyIslandsRelations = relations(familyIslands, ({ one }) => ({
  family: one(families, { fields: [familyIslands.familyId], references: [families.id] })
}));

export const participantsRelations = relations(participants, ({ one }) => ({
  family: one(families, { fields: [participants.familyId], references: [families.id] })
}));

export const drawsRelations = relations(draws, ({ one, many }) => ({
  edition: one(drawEditions, { fields: [draws.editionId], references: [drawEditions.id] }),
  participants: many(drawParticipants),
  islands: many(drawIslands),
  assignments: many(assignments)
}));

export const assignmentsRelations = relations(assignments, ({ one, many }) => ({
  draw: one(draws, { fields: [assignments.drawId], references: [draws.id] }),
  giver: one(drawParticipants, { fields: [assignments.giverId], references: [drawParticipants.id], relationName: "giver" }),
  giverIsland: one(drawIslands, { fields: [assignments.giverIslandId], references: [drawIslands.id], relationName: "giverIsland" }),
  receiver: one(drawParticipants, { fields: [assignments.receiverId], references: [drawParticipants.id], relationName: "receiver" }),
  notifications: many(notificationLogs)
}));

// Audit identifiers deliberately survive deletion of application rows.
export const auditEvents = pgTable("audit_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  event: varchar("event", { length: 80 }).notNull(),
  actorAdminId: uuid("actor_admin_id").notNull(),
  editionId: uuid("edition_id").notNull(),
  drawId: uuid("draw_id").notNull(),
  assignmentId: uuid("assignment_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, (table) => [index("audit_events_draw_event_idx").on(table.drawId, table.event, table.createdAt)]).enableRLS();
