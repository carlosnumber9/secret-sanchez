import type { APIRoute } from "astro";
import { createOwnedEdition, listOwnedEditions } from "@/actions/editionData";
import { handleApiError } from "@/lib/api";
import { editionCreateSchema } from "@/lib/edition-contract";

export const GET: APIRoute = async ({ locals }) => Response.json({ ok: true, data: await listOwnedEditions(locals.admin.id) });

export const POST: APIRoute = async ({ locals, request }) => {
  try {
    const input = editionCreateSchema.parse(await request.json().catch(() => null));
    return Response.json({ ok: true, data: await createOwnedEdition(locals.admin.id, input) }, { status: 201 });
  } catch (error) {
    return handleApiError("edition.create_failed", error);
  }
};
