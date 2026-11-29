-- Um registro por conta; o mesmo checkpoint não pode gerar dois períodos.
create table private.offline_farm_claims (
  user_id uuid primary key references auth.users(id) on delete cascade,
  claimed_version bigint not null check (claimed_version >= 0),
  claimed_at timestamptz not null default now()
);
alter table private.offline_farm_claims enable row level security;
revoke all on private.offline_farm_claims from public, anon, authenticated;
