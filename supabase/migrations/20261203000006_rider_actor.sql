-- Zimbo Eats: riders become an order actor. Separate migration because a new enum value
-- can't be used in the same transaction that adds it (see 0007).
alter type public.actor_kind add value if not exists 'RIDER';
