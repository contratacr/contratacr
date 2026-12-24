/**
 * The columns of a promotion and of a job that a browser session reads.
 *
 * `contact_whatsapp` is not among them: the number of a publication is read by the server only, which hands it to its
 * owner (publication-contact-server.ts) and answers everybody else with a flag or through /api/contact/whatsapp-link.
 * The database grants the browser roles exactly these columns (migration 802), so `select("*")` on these two tables
 * does not work with a session: name the columns with these constants.
 */
export const OFFER_COLUMNS = "id, professional_id, service_category_id, title, description, offer_type, service_label, image_urls, price_now, price_before, currency, price_unit, location_label, valid_until, quantity_available, status, created_at, updated_at";

export const JOB_COLUMNS = "id, employer_id, service_category_id, duration_label, experience_level, title, description, responsibilities, requirements, benefits, employment_type, workplace_type, provincia_id, canton_id, location_label, salary_min, salary_max, salary_period, currency, show_salary, openings, application_deadline, status, created_at, updated_at, screening_questions";

/** Jobs published by client accounts (migration 775); add only where `empleosDeClientesDisponibles()` says the columns exist. */
export const JOB_CLIENT_EMPLOYER_COLUMNS = "employer_profile_id, approved_at, review_note";

/** The applications an employer sees next to each of their jobs. */
export const JOB_APPLICATIONS_EMBED = "job_applications(id,status,created_at,cover_letter,note,answers,cv_source,letter_source,conversation_id,profiles(full_name))";
