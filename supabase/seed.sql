-- DEV/DEMO ONLY. Never run against production.
-- Fictional demo cooks so the app has content. Owner accounts are placeholder auth users that cannot log in.
do $$
declare
  v_cook uuid;
  r record;
begin
  for r in select * from (values
    ('00000000-0000-4000-8000-000000000001'::uuid, 'Mai Tino''s Kitchen', 'Tino', 'Home-style sadza, stews and greens. Cooked fresh every day, big portions.', '🍲', false, true, '11:30'::time, '20:00'::time, 'Near the main gate (ask for Mai Tino)', '{CASH,ECOCASH_DIRECT}'::public.payment_method[], '{Sadza,Traditional}'::text[], '+263770000001', 0.50),
    ('00000000-0000-4000-8000-000000000002'::uuid, 'Chef Kuda (Yr 3 Hospitality)', 'Kuda', 'Hospitality student. Rice bowls, pasta and Friday burgers. Delivered to your hostel.', '🍛', true, true, '12:00'::time, '21:00'::time, 'On-campus hostels, ground floor', '{CASH,ECOCASH_DIRECT,INNBUCKS_DIRECT}'::public.payment_method[], '{Rice,Pasta,Burgers}'::text[], '+263770000002', 0.30),
    ('00000000-0000-4000-8000-000000000003'::uuid, 'Rudo Bakes', 'Rudo', 'Muffins, scones and magwinya for lectures and late study nights.', '🧁', true, false, '07:00'::time, '22:00'::time, 'Library entrance', '{CASH,ECOCASH_DIRECT}'::public.payment_method[], '{Snacks,Baked}'::text[], '+263770000003', 0.30),
    ('00000000-0000-4000-8000-000000000004'::uuid, 'Chips Spot by Tafadzwa', 'Tafadzwa', 'Chips, russians and wings. Late-night orders until 11pm.', '🍟', false, true, '16:00'::time, '23:00'::time, 'Cold Stream shops', '{CASH}'::public.payment_method[], '{"Fast food","Late night"}'::text[], '+263770000004', 0.50)
  ) as t(owner_id, display_name, first_name, bio, emoji, is_student, is_verified, serves_from, serves_until, pickup_spot, pay, tags, phone, fee)
  loop
    insert into auth.users (id, email) values (r.owner_id, 'demo-cook-' || right(r.owner_id::text, 1) || '@example.invalid') on conflict do nothing;
    v_cook := null;
    insert into public.cooks (owner_id, campus_id, display_name, owner_first_name, bio, emoji, is_student, is_verified, status, accepting_orders,
                              serves_from, serves_until, pickup_spot, payment_methods, tags, approved_at)
    values (r.owner_id, 'cut', r.display_name, r.first_name, r.bio, r.emoji, r.is_student, r.is_verified, 'APPROVED', true,
            r.serves_from, r.serves_until, r.pickup_spot, r.pay, r.tags, now())
    on conflict (owner_id) do nothing
    returning id into v_cook;
    if v_cook is null then continue; end if;
    insert into public.cook_private (cook_id, legal_name, phone, ecocash_number, innbucks_number, hygiene_pledge_at, terms_accepted_at)
    values (v_cook, r.first_name || ' (demo)', r.phone,
            case when 'ECOCASH_DIRECT' = any (r.pay) then r.phone end,
            case when 'INNBUCKS_DIRECT' = any (r.pay) then r.phone end, now(), now());
    insert into public.cook_delivery_options (cook_id, drop_spot_id, fee, eta_minutes)
    select v_cook, s.id, case when s.kind = 'ON_CAMPUS' then r.fee else r.fee + 0.50 end, case when s.kind = 'ON_CAMPUS' then 15 else 25 end
    from public.drop_spots s where s.campus_id = 'cut';
  end loop;
end $$;

insert into public.menu_items (cook_id, name, description, price, emoji, category, available, plates_left, sort)
select c.id, m.name, m.description, m.price, m.emoji, m.category::public.menu_category, m.available, m.plates_left, m.sort
from (values
  ('Mai Tino''s Kitchen', 'Sadza & beef stew', 'With covo/rape and a generous stew.', 2.50, '🍖', 'Meals', true, 12, 1),
  ('Mai Tino''s Kitchen', 'Sadza & road-runner chicken', 'Free-range chicken, slow cooked.', 3.50, '🍗', 'Meals', true, 5, 2),
  ('Mai Tino''s Kitchen', 'Sadza & matemba', 'Fried kapenta with tomato & onion.', 2.00, '🐟', 'Meals', true, 8, 3),
  ('Mai Tino''s Kitchen', 'Mazoe (500ml)', 'Orange crush, cold.', 0.50, '🧃', 'Drinks', true, null, 4),
  ('Chef Kuda (Yr 3 Hospitality)', 'Rice & chicken bowl', 'Jollof-style rice, grilled chicken, coleslaw.', 3.00, '🍛', 'Meals', true, 10, 1),
  ('Chef Kuda (Yr 3 Hospitality)', 'Beef pasta', 'Mince bolognese with spaghetti.', 2.50, '🍝', 'Meals', true, 6, 2),
  ('Chef Kuda (Yr 3 Hospitality)', 'Friday burger + chips', 'Beef patty, cheese, chips. Fridays only.', 4.00, '🍔', 'Fast food', false, 0, 3),
  ('Chef Kuda (Yr 3 Hospitality)', 'Veg rice bowl', 'Rice, beans, chakalaka.', 2.00, '🥗', 'Meals', true, 7, 4),
  ('Rudo Bakes', 'Magwinya (x4)', 'Fresh fat cakes.', 0.50, '🥯', 'Snacks', true, 30, 1),
  ('Rudo Bakes', 'Chocolate muffin', 'Big, soft, still warm in the morning.', 0.50, '🧁', 'Baked', true, 20, 2),
  ('Rudo Bakes', 'Scones (x3) + jam', 'Study-night fuel.', 1.00, '🍪', 'Baked', true, 12, 3),
  ('Chips Spot by Tafadzwa', 'Chips & russian', 'Large chips with a russian sausage.', 2.00, '🌭', 'Fast food', true, null, 1),
  ('Chips Spot by Tafadzwa', 'Chips & wings (6)', 'Peri-peri or BBQ wings.', 3.50, '🍗', 'Fast food', true, null, 2)
) as m(cook_name, name, description, price, emoji, category, available, plates_left, sort)
join public.cooks c on c.display_name = m.cook_name
where not exists (select 1 from public.menu_items x where x.cook_id = c.id and x.name = m.name);
