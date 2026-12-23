-- Account type requests for Phase A. Customers are active by default;
-- business owners and drivers require administrator review.
create type public.requested_account_role as enum ('business_owner', 'driver');
create type public.role_request_status as enum ('pending', 'approved', 'rejected');

create table public.account_type_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  requested_role public.requested_account_role not null,
  status public.role_request_status not null default 'pending',
  note text,
  reviewer_id uuid references public.profiles(id),
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (user_id, requested_role)
);

alter table public.account_type_requests enable row level security;

create policy "role_request_owner_read"
on public.account_type_requests for select to authenticated
using (user_id = auth.uid() or public.is_admin());

create policy "role_request_owner_create"
on public.account_type_requests for insert to authenticated
with check (
  user_id = auth.uid()
  and status = 'pending'
  and reviewer_id is null
  and requested_role in ('business_owner', 'driver')
);

create policy "role_request_admin_review"
on public.account_type_requests for update to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "role_request_admin_delete"
on public.account_type_requests for delete to authenticated
using (public.is_admin());
