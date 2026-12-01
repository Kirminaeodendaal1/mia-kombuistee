-- =====================================================================
-- Mia se Kombuistee – geskenklys databasis (Neon / Postgres)
-- Run once: Neon console → SQL Editor → paste this whole file → Run.
-- Tables are prefixed kt_ so they don't clash with anything you already have.
-- =====================================================================

create table if not exists kt_event (
  id          int primary key default 1 check (id = 1),
  event_date  date,
  event_time  text,
  venue       text
);

create table if not exists kt_gifts (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  description   text,
  category      text,
  price         numeric(10,2),
  -- single = one guest reserves it
  -- group  = many guests chip in towards target
  -- open   = any number of guests can give it (e.g. vouchers)
  gift_type     text not null default 'single' check (gift_type in ('single','group','open')),
  target        numeric(10,2),
  image_url     text,
  shopping_url  text,
  voucher_links jsonb not null default '[]'::jsonb,   -- [{"label":"Woolworths","url":"https://..."}]
  sort_order    int not null default 0,
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table if not exists kt_claims (
  id            uuid primary key default gen_random_uuid(),
  gift_id       uuid not null references kt_gifts(id) on delete cascade,
  guest_name    text not null,                    -- always stored, so you know who it was
  is_anonymous  boolean not null default true,    -- only hides the name from other guests
  amount        numeric(10,2),
  message       text,
  received      boolean not null default false,
  received_at   timestamptz,
  cancelled     boolean not null default false,
  created_at    timestamptz not null default now()
);

create index if not exists kt_claims_gift_idx on kt_claims(gift_id) where not cancelled;

-- ---------- What guests see ------------------------------------------

create or replace function kt_public_gifts()
returns table (
  id uuid, title text, description text, category text, price numeric,
  gift_type text, target numeric, image_url text, shopping_url text,
  voucher_links jsonb, sort_order int,
  is_reserved boolean, raised numeric, giver_count int, reserved_by text
)
language sql stable as $$
  select
    g.id, g.title, g.description, g.category, g.price, g.gift_type,
    coalesce(g.target, g.price),
    g.image_url, g.shopping_url, g.voucher_links, g.sort_order,
    (g.gift_type = 'single'
       and exists (select 1 from kt_claims c where c.gift_id = g.id and not c.cancelled)),
    case when g.gift_type = 'group'
         then coalesce((select sum(c.amount) from kt_claims c
                        where c.gift_id = g.id and not c.cancelled), 0)
         else 0 end,
    (select count(*)::int from kt_claims c where c.gift_id = g.id and not c.cancelled),
    (select c.guest_name from kt_claims c
      where c.gift_id = g.id and not c.cancelled and not c.is_anonymous
        and g.gift_type = 'single'
      order by c.created_at limit 1)
  from kt_gifts g
  where g.active
  order by g.sort_order, g.title;
$$;

-- ---------- Reserve / contribute (with locking) ------------------------
-- The row lock stops two guests grabbing the same gift at the same moment,
-- and stops a group gift going over its target.

create or replace function kt_claim_gift(
  p_gift_id   uuid,
  p_anonymous boolean,
  p_name      text,
  p_amount    numeric default null,
  p_message   text default null
)
returns uuid language plpgsql as $$
declare
  g        kt_gifts;
  v_name   text := nullif(trim(coalesce(p_name, '')), '');
  v_msg    text := left(nullif(trim(coalesce(p_message, '')), ''), 500);
  v_target numeric;
  v_raised numeric;
  v_id     uuid;
begin
  if v_name is null then
    raise exception 'Vul asseblief jou naam in. As jy anoniem kies, sien net Mia dit.';
  end if;
  if length(v_name) > 100 then
    raise exception 'Jou naam is te lank.';
  end if;

  select * into g from kt_gifts where id = p_gift_id and active for update;
  if not found then
    raise exception 'Hierdie geskenk is nie meer op die lys nie.';
  end if;

  if g.gift_type = 'open' then
    insert into kt_claims (gift_id, guest_name, is_anonymous, amount, message)
    values (g.id, v_name, coalesce(p_anonymous, true),
            case when p_amount > 0 then round(p_amount, 2) end, v_msg)
    returning id into v_id;

  elsif g.gift_type = 'single' then
    if exists (select 1 from kt_claims where gift_id = g.id and not cancelled) then
      raise exception 'Jammer, iemand het hierdie geskenk pas gereserveer.';
    end if;
    insert into kt_claims (gift_id, guest_name, is_anonymous, message)
    values (g.id, v_name, coalesce(p_anonymous, true), v_msg)
    returning id into v_id;

  else -- group
    v_target := coalesce(g.target, g.price);
    if v_target is null or v_target <= 0 then
      raise exception 'Die teikenbedrag vir hierdie geskenk ontbreek nog.';
    end if;
    if p_amount is null or p_amount <= 0 then
      raise exception 'Voer asseblief ’n bedrag groter as nul in.';
    end if;
    select coalesce(sum(amount), 0) into v_raised
      from kt_claims where gift_id = g.id and not cancelled;
    if v_raised >= v_target then
      raise exception 'Hierdie geskenk is reeds ten volle befonds. Baie dankie!';
    end if;
    if p_amount > v_target - v_raised then
      raise exception 'Daar word net R% meer benodig vir hierdie geskenk.',
        to_char(v_target - v_raised, 'FM999999990.00');
    end if;
    insert into kt_claims (gift_id, guest_name, is_anonymous, amount, message)
    values (g.id, v_name, coalesce(p_anonymous, true), round(p_amount, 2), v_msg)
    returning id into v_id;
  end if;

  return v_id;
end;
$$;

-- ---------- Starting data ---------------------------------------------

insert into kt_event (id, event_date, event_time, venue)
values (1, '2027-02-06', '10:00–13:00', null)
on conflict (id) do nothing;

insert into kt_gifts (title, description, category, gift_type, sort_order, voucher_links)
select 'Huis- en dekor-geskenkbewys',
       'Help Mia om haar nuwe huis in te rig met ’n geskenkbewys van een van hierdie winkels.',
       'Geskenkbewyse', 'open', 90,
       '[{"label":"Volpes","url":"https://www.volpes.co.za/"},
         {"label":"Mr Price Home","url":"https://www.mrphome.com/en_za/gift-voucher-mrphome/"},
         {"label":"H&M","url":"https://www2.hm.com/en_za/customer-service/gift-card.html"},
         {"label":"Superbalist","url":"https://superbalist.com/e-gifts"},
         {"label":"Decofurn","url":"https://decofurnsa.co.za/"},
         {"label":"Woolworths","url":"https://www.woolworths.co.za/cat/Gift-Cards/_/N-1crqbxv"}]'::jsonb
where not exists (select 1 from kt_gifts where title = 'Huis- en dekor-geskenkbewys');

insert into kt_gifts (title, description, category, gift_type, sort_order, voucher_links)
select 'Makro-geskenkbewys',
       'Vir die groter kombuistoestelle en alles tussenin.',
       'Geskenkbewyse', 'open', 91,
       '[{"label":"Makro","url":"https://www.makro.co.za/"}]'::jsonb
where not exists (select 1 from kt_gifts where title = 'Makro-geskenkbewys');
