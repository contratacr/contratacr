-- Stage 4 of the reviews of professionals (src/lib/datos/resenas_pro, docs/infra/puerta-de-datos.md): deleting an account looks for the reviews that name one of its bookings and for the ones that it
-- decided about as part of the team. Without these, each deletion would go through every review.
create index datos_reviews_booking on datos_reviews(booking_id) where booking_id is not null;
create index datos_reviews_moderated_by on datos_reviews(moderated_by) where moderated_by is not null;
