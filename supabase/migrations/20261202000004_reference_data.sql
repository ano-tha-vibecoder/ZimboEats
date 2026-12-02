-- Campuses and CUT drop spots. CUT is live; others collect waitlist demand.
-- NOTE (D-24): CUT drop-spot names are generic placeholders. Replace them with real hostel and area names before launch.
insert into public.campuses (id, short_name, name, town, is_live) values
  ('cut', 'CUT', 'Chinhoyi University of Technology', 'Chinhoyi', true),
  ('msu', 'MSU', 'Midlands State University', 'Gweru', false),
  ('uz', 'UZ', 'University of Zimbabwe', 'Harare', false),
  ('buse', 'BUSE', 'Bindura University of Science Education', 'Bindura', false),
  ('nust', 'NUST', 'National University of Science and Technology', 'Bulawayo', false),
  ('hit', 'HIT', 'Harare Institute of Technology', 'Harare', false),
  ('gzu', 'GZU', 'Great Zimbabwe University', 'Masvingo', false),
  ('muast', 'MUAST', 'Marondera University of Agricultural Sciences and Technology', 'Marondera', false)
on conflict (id) do nothing;

insert into public.drop_spots (id, campus_id, name, kind, sort) values
  ('cut-gate', 'cut', 'Main gate', 'ON_CAMPUS', 1),
  ('cut-library', 'cut', 'Library entrance', 'ON_CAMPUS', 2),
  ('cut-hostels', 'cut', 'On-campus hostels', 'ON_CAMPUS', 3),
  ('cut-lecture', 'cut', 'Lecture theatres', 'ON_CAMPUS', 4),
  ('cut-sports', 'cut', 'Sports grounds', 'ON_CAMPUS', 5),
  ('chi-coldstream', 'cut', 'Cold Stream (off-campus)', 'OFF_CAMPUS', 6),
  ('chi-orangegrove', 'cut', 'Orange Grove (off-campus)', 'OFF_CAMPUS', 7),
  ('chi-cbd', 'cut', 'Chinhoyi CBD', 'OFF_CAMPUS', 8)
on conflict (id) do nothing;
