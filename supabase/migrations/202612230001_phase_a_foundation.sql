-- Phase A foundation: profiles, verification, categories and businesses.
-- Apply to a NEW Supabase project only. Does not touch the existing Firebase project.

create extension if not exists pgcrypto;

create type public.account_role as enum ('customer', 'business_owner', 'driver', 'admin');
create type public.account_status as enum ('active', 'pending_review', 'suspended', 'rejected');
create type public.business_status as enum ('draft', 'pending_review', 'approved', 'rejected', 'suspended');
create type public.document_status as enum ('pending', 'approved', 'rejected');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  phone text unique,
  display_name text,
  avatar_path text,
  role public.account_role not null default 'customer',
  status public.account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.verification_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  document_type text not null check (length(trim(document_type)) between 2 and 80),
  storage_path text not null,
  status public.document_status not null default 'pending',
  reviewer_id uuid references public.profiles(id),
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories(id) on delete restrict,
  name_ar text not null check (length(trim(name_ar)) between 2 and 100),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description_ar text,
  icon_key text,
  image_path text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  category_id uuid not null references public.categories(id) on delete restrict,
  name text not null check (length(trim(name)) between 2 and 140),
  description text,
  phone text,
  address text,
  latitude double precision,
  longitude double precision,
  status public.business_status not null default 'pending_review',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_latitude_range check (latitude is null or latitude between -90 and 90),
  constraint business_longitude_range check (longitude is null or longitude between -180 and 180)
);

create index categories_parent_sort_idx on public.categories(parent_id, sort_order);
create index businesses_category_status_idx on public.businesses(category_id, status);
create index businesses_owner_idx on public.businesses(owner_id);
create index verification_documents_user_idx on public.verification_documents(user_id, status);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, phone, role, status)
  values (new.id, new.phone, 'customer', 'active')
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Users may edit only their basic profile fields; role/status remain server controlled.
create or replace function public.guard_profile_privileges()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.status is distinct from old.status then
      raise exception 'role and account status are managed by administrators';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_guard_update
before update on public.profiles
for each row execute procedure public.guard_profile_privileges();

alter table public.profiles enable row level security;
alter table public.verification_documents enable row level security;
alter table public.categories enable row level security;
alter table public.businesses enable row level security;

create policy "profiles_select_self_or_admin"
on public.profiles for select to authenticated
using (id = auth.uid() or public.is_admin());

create policy "profiles_update_self_or_admin"
on public.profiles for update to authenticated
using (id = auth.uid() or public.is_admin())
with check (id = auth.uid() or public.is_admin());

create policy "verification_owner_read"
on public.verification_documents for select to authenticated
using (user_id = auth.uid() or public.is_admin());

create policy "verification_owner_submit"
on public.verification_documents for insert to authenticated
with check (user_id = auth.uid() and status = 'pending' and reviewer_id is null);

create policy "verification_admin_review"
on public.verification_documents for update to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "categories_public_read_active"
on public.categories for select
using (is_active = true or public.is_admin());

create policy "categories_admin_insert"
on public.categories for insert to authenticated
with check (public.is_admin());

create policy "categories_admin_update"
on public.categories for update to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "categories_admin_delete"
on public.categories for delete to authenticated
using (public.is_admin());

create policy "businesses_public_read_approved"
on public.businesses for select
using (status = 'approved' or owner_id = auth.uid() or public.is_admin());

create policy "business_owner_create_pending"
on public.businesses for insert to authenticated
with check (
  owner_id = auth.uid()
  and status = 'pending_review'
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'business_owner'
      and p.status = 'active'
  )
);

create policy "business_owner_update_own_or_admin"
on public.businesses for update to authenticated
using (owner_id = auth.uid() or public.is_admin())
with check (
  public.is_admin()
  or (
    owner_id = auth.uid()
    and status in ('draft', 'pending_review', 'approved')
  )
);

-- Only admins may change approval states; enforce this even for owner updates.
create or replace function public.guard_business_approval()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin()
     and new.status is distinct from old.status then
    raise exception 'business approval is managed by administrators';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger businesses_guard_approval
before update on public.businesses
for each row execute procedure public.guard_business_approval();

-- Seed main categories; image assets can be added in the Flutter assets phase.
insert into public.categories (name_ar, slug, icon_key, sort_order) values
('تجار الجملة', 'wholesale', 'warehouse', 1),
('محال المفرد', 'retail', 'store', 2),
('المكاتب', 'offices', 'briefcase-business', 3),
('الصحة', 'health', 'heart-pulse', 4),
('المدرسون', 'teachers', 'graduation-cap', 5),
('الملاعب', 'stadiums', 'volleyball', 6),
('التوصيل والنقل', 'delivery-transport', 'truck', 7)
on conflict (slug) do nothing;

-- Subcategories
with parents as (
  select id, slug from public.categories
)
insert into public.categories (parent_id, name_ar, slug, sort_order)
select p.id, s.name_ar, s.slug, s.sort_order
from (values
 ('wholesale','مواد غذائية','wholesale-food',1),
 ('wholesale','مواد إنشائية','wholesale-construction',2),
 ('wholesale','كهربائيات','wholesale-electrical',3),
 ('wholesale','هواتف','wholesale-phones',4),
 ('wholesale','إكسسوارات','wholesale-accessories',5),
 ('wholesale','ملابس','wholesale-clothing',6),
 ('wholesale','أثاث','wholesale-furniture',7),
 ('wholesale','قطع غيار','wholesale-parts',8),
 ('retail','أسواق','retail-markets',1),
 ('retail','مخابز','retail-bakeries',2),
 ('retail','ملابس وأحذية','retail-clothing-shoes',3),
 ('retail','هواتف','retail-phones',4),
 ('retail','أدوات منزلية','retail-home',5),
 ('retail','تجميل','retail-beauty',6),
 ('retail','قرطاسية','retail-stationery',7),
 ('offices','استنساخ وطباعة','office-printing',1),
 ('offices','تصوير','office-photography',2),
 ('offices','عقارات','office-real-estate',3),
 ('offices','صيانة هواتف','office-phone-repair',4),
 ('offices','سفر','office-travel',5),
 ('offices','خدمات إلكترونية','office-digital-services',6),
 ('health','أطباء','health-doctors',1),
 ('health','صيدليات','health-pharmacies',2),
 ('teachers','ابتدائي','teachers-primary',1),
 ('teachers','متوسط','teachers-middle',2),
 ('teachers','إعدادي','teachers-preparatory',3),
 ('teachers','جامعي','teachers-university',4),
 ('stadiums','خماسي','stadiums-five-a-side',1),
 ('stadiums','سباعي','stadiums-seven-a-side',2),
 ('stadiums','صالات مغلقة','stadiums-indoor',3),
 ('delivery-transport','توصيل طلبات','transport-delivery',1),
 ('delivery-transport','نقل بضائع','transport-freight',2),
 ('delivery-transport','تكسي','transport-taxi',3)
) as s(parent_slug,name_ar,slug,sort_order)
join parents p on p.slug = s.parent_slug
on conflict (slug) do nothing;
