import { z } from "zod";

export const editionCreateSchema = z.object({
  familyId: z.uuid(),
  name: z.string().trim().min(2).max(180)
}).strict();

export const editionUpdateSchema = z.object({
  name: z.string().trim().min(2).max(180).optional()
}).strict();
