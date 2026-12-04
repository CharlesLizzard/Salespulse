-- =====================================================================
-- 销绩通 SalesPulse — 阶段 3 Supabase PostgreSQL 建表与 RLS 安全策略
-- 使用方式：登录 Supabase Dashboard -> SQL Editor -> New query -> 整段粘贴并点击 Run
-- 说明：本脚本可重复执行（幂等），已内置外键约束、索引、注册触发器与严格 RLS 隔离
-- =====================================================================

-- 1. 创建不暴露给 Data API 的私有 schema（存放权限辅助函数与触发器函数）
create schema if not exists private;

-- 2. 创建 5 张核心业务表
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null unique,
  role text not null default 'sales' check (role in ('admin', 'sales')),
  team text not null default '华东直销一组',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.commission_tiers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  min_amount numeric(12, 2) not null check (min_amount >= 0),
  max_amount numeric(12, 2) null check (max_amount is null or max_amount > min_amount),
  rate numeric(5, 4) not null check (rate > 0 and rate <= 1),
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.shift_schedules (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles(id) on delete cascade,
  shift_date date not null,
  shift_type text not null check (shift_type in ('morning', 'evening', 'full', 'off')),
  updated_by uuid null references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (employee_id, shift_date)
);

create table if not exists public.sales_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  employee_id uuid not null references public.profiles(id) on delete restrict,
  customer_name text not null,
  amount numeric(12, 2) not null check (amount > 0),
  order_date date not null,
  tier_id uuid null references public.commission_tiers(id) on delete set null,
  tier_name text not null,
  commission_rate numeric(5, 4) not null check (commission_rate > 0 and commission_rate <= 1),
  commission_amount numeric(12, 2) not null check (commission_amount >= 0),
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_id uuid null references public.profiles(id) on delete set null,
  actor_name text not null,
  actor_role text not null check (actor_role in ('admin', 'sales')),
  action text not null,
  target text not null,
  detail text not null
);

-- 3. 创建高频查询索引（避免全表扫描）
create index if not exists idx_shift_schedules_date
  on public.shift_schedules (shift_date);

create index if not exists idx_sales_orders_employee_date
  on public.sales_orders (employee_id, order_date desc);

create index if not exists idx_sales_orders_date
  on public.sales_orders (order_date desc);

create index if not exists idx_audit_logs_created_at
  on public.audit_logs (created_at desc);

-- 4. 私有辅助函数：判断当前登录用户是否为在职管理员
-- 放在 private schema 且显式限制调用权限，防止未授权角色调用
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
      and active = true
  );
$$;

revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated;

-- 5. 新用户注册同步触发器：第一个注册账号自动成为管理员，其余默认为普通销售
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_first_user boolean;
  display_name text;
begin
  select not exists (select 1 from public.profiles) into is_first_user;

  display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1)
  );

  insert into public.profiles (id, name, email, role, team, active)
  values (
    new.id,
    display_name,
    coalesce(new.email, ''),
    case when is_first_user then 'admin' else 'sales' end,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'team'), ''), '华东直销一组'),
    true
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- 6. 显式配置 Data API 角色权限（禁止未登录 anon 访问任何业务表）
revoke all on public.profiles, public.commission_tiers, public.shift_schedules, public.sales_orders, public.audit_logs from anon;
grant select, insert, update, delete on public.profiles, public.commission_tiers, public.shift_schedules, public.sales_orders, public.audit_logs to authenticated;

-- 7. 强制开启全部 5 张表的行级安全（RLS）
alter table public.profiles enable row level security;
alter table public.commission_tiers enable row level security;
alter table public.shift_schedules enable row level security;
alter table public.sales_orders enable row level security;
alter table public.audit_logs enable row level security;

-- 7.1 profiles：本人可查自己；管理员可查改全员
drop policy if exists "profiles_select_self_or_admin" on public.profiles;
create policy "profiles_select_self_or_admin"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id or private.is_admin());

drop policy if exists "profiles_insert_admin_only" on public.profiles;
create policy "profiles_insert_admin_only"
  on public.profiles for insert
  to authenticated
  with check (private.is_admin());

drop policy if exists "profiles_update_admin_only" on public.profiles;
create policy "profiles_update_admin_only"
  on public.profiles for update
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

drop policy if exists "profiles_delete_admin_only" on public.profiles;
create policy "profiles_delete_admin_only"
  on public.profiles for delete
  to authenticated
  using (private.is_admin());

-- 7.2 commission_tiers：已登录员工可查看档位规则；仅管理员可增删改
drop policy if exists "commission_tiers_select_authenticated" on public.commission_tiers;
create policy "commission_tiers_select_authenticated"
  on public.commission_tiers for select
  to authenticated
  using (true);

drop policy if exists "commission_tiers_insert_admin_only" on public.commission_tiers;
create policy "commission_tiers_insert_admin_only"
  on public.commission_tiers for insert
  to authenticated
  with check (private.is_admin());

drop policy if exists "commission_tiers_update_admin_only" on public.commission_tiers;
create policy "commission_tiers_update_admin_only"
  on public.commission_tiers for update
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

drop policy if exists "commission_tiers_delete_admin_only" on public.commission_tiers;
create policy "commission_tiers_delete_admin_only"
  on public.commission_tiers for delete
  to authenticated
  using (private.is_admin());

-- 7.3 shift_schedules：普通销售仅可看本人班表；仅管理员可看全队并编辑
drop policy if exists "shift_schedules_select_self_or_admin" on public.shift_schedules;
create policy "shift_schedules_select_self_or_admin"
  on public.shift_schedules for select
  to authenticated
  using ((select auth.uid()) = employee_id or private.is_admin());

drop policy if exists "shift_schedules_insert_admin_only" on public.shift_schedules;
create policy "shift_schedules_insert_admin_only"
  on public.shift_schedules for insert
  to authenticated
  with check (private.is_admin());

drop policy if exists "shift_schedules_update_admin_only" on public.shift_schedules;
create policy "shift_schedules_update_admin_only"
  on public.shift_schedules for update
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

drop policy if exists "shift_schedules_delete_admin_only" on public.shift_schedules;
create policy "shift_schedules_delete_admin_only"
  on public.shift_schedules for delete
  to authenticated
  using (private.is_admin());

-- 7.4 sales_orders：普通销售仅可看本人订单；仅管理员可看全队并录改删
drop policy if exists "sales_orders_select_self_or_admin" on public.sales_orders;
create policy "sales_orders_select_self_or_admin"
  on public.sales_orders for select
  to authenticated
  using ((select auth.uid()) = employee_id or private.is_admin());

drop policy if exists "sales_orders_insert_admin_only" on public.sales_orders;
create policy "sales_orders_insert_admin_only"
  on public.sales_orders for insert
  to authenticated
  with check (private.is_admin());

drop policy if exists "sales_orders_update_admin_only" on public.sales_orders;
create policy "sales_orders_update_admin_only"
  on public.sales_orders for update
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

drop policy if exists "sales_orders_delete_admin_only" on public.sales_orders;
create policy "sales_orders_delete_admin_only"
  on public.sales_orders for delete
  to authenticated
  using (private.is_admin());

-- 7.5 audit_logs：仅管理员可查看和写入操作审计日志
drop policy if exists "audit_logs_select_admin_only" on public.audit_logs;
create policy "audit_logs_select_admin_only"
  on public.audit_logs for select
  to authenticated
  using (private.is_admin());

drop policy if exists "audit_logs_insert_admin_only" on public.audit_logs;
create policy "audit_logs_insert_admin_only"
  on public.audit_logs for insert
  to authenticated
  with check (private.is_admin());

-- 8. 预置默认 3 档提成规则（仅在表为空时插入，避免重复）
insert into public.commission_tiers (name, min_amount, max_amount, rate, sort_order)
select v.name, v.min_amount, v.max_amount, v.rate, v.sort_order
from (
  values
    ('基础档', 0::numeric, 5000::numeric, 0.05::numeric, 1),
    ('成长档', 5000::numeric, 20000::numeric, 0.08::numeric, 2),
    ('大单档', 20000::numeric, null::numeric, 0.12::numeric, 3)
) as v(name, min_amount, max_amount, rate, sort_order)
where not exists (select 1 from public.commission_tiers);
