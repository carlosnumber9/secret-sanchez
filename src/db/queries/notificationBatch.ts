import { sql } from "drizzle-orm";
import { db } from "@/db/client";

type Channel = "email" | "whatsapp";
type Contact = { name: string; email: string | null; phone: string | null };
type IslandContact = { representativeName: string; representativeEmail: string | null; representativePhone: string | null };
type Job = {
  row: {
    assignment: { id: string; revealTokenCiphertext: string | null };
    giver: Contact | null;
    giverIsland: IslandContact | null;
  };
  deliveryChannel: Channel;
};

export async function readNotificationBatch(drawId: string, selectedIds: string[] | undefined, cursor: number) {
  const [result] = await db.execute<{ total: number; selectedCount: number; batch: Job[] }>(sql`
    with candidates as materialized (
      select a.id, a.reveal_token_ciphertext, coalesce(p.preferred_channel, i.preferred_channel) as channel,
        case when p.id is null then null else jsonb_build_object('name', p.name, 'email', p.email, 'phone', p.phone) end as giver,
        case when i.id is null then null else jsonb_build_object('representativeName', i.representative_name,
          'representativeEmail', i.representative_email, 'representativePhone', i.representative_phone) end as island
      from assignments a left join draw_participants p on p.id = a.giver_id left join draw_islands i on i.id = a.giver_island_id
      where a.draw_id = ${drawId}::uuid ${selectedIds ? sql`and a.id in (select jsonb_array_elements_text(${JSON.stringify(selectedIds)}::jsonb)::uuid)` : sql``}
    ), jobs as materialized (
      select c.*, ch.channel as delivery_channel from candidates c
      cross join lateral unnest(case c.channel when 'both' then array['email','whatsapp']
        when 'email' then array['email'] when 'whatsapp' then array['whatsapp'] else array[]::text[] end) ch(channel)
    ), totals as (select count(*)::int as total from jobs)
    select total, (select count(*)::int from candidates) as "selectedCount",
      coalesce((select jsonb_agg(jsonb_build_object(
        'row', jsonb_build_object('assignment', jsonb_build_object('id', j.id, 'revealTokenCiphertext', j.reveal_token_ciphertext),
          'giver', j.giver, 'giverIsland', j.island), 'deliveryChannel', j.delivery_channel
      ) order by j.id, j.delivery_channel) from (
        select * from jobs order by id, delivery_channel offset least(${cursor}, totals.total) limit 4
      ) j), '[]'::jsonb) as batch
    from totals
  `);
  return result;
}

export async function hasNotificationCoverage(drawId: string) {
  const [result] = await db.execute<{ covered: boolean }>(sql`
    select exists (select 1 from assignments where draw_id = ${drawId}::uuid)
      and not exists (
        select 1 from assignments a where a.draw_id = ${drawId}::uuid and not exists (
          select 1 from (
            select distinct on (n.channel) n.status from notification_logs n
            where n.assignment_id = a.id and n.channel in ('email', 'whatsapp')
            order by n.channel, n.created_at desc, n.id desc
          ) latest where latest.status in ('sent', 'delivered', 'read', 'opened')
        )
      ) as covered
  `);
  return result.covered;
}
