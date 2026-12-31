-- Undoes 0076 of D1. Before: `first:listings` in 0 and nothing of `listings` in `sealed_writes` of the encrypted base.
delete from copy_state where area='inventario';
drop table listing_states;
drop table listing_photo_states;
drop table listing_sellers;
drop table listing_models;
