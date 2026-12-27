// The areas and their switches (docs/infra/areas-d1.md). Apart from tables.ts because every route that reads an area carries it.
export type Area='catalogo'|'eventos'|'correo'|'auditoria'|'resenas'|'guardados'|'ficha'|'negocio'|'preguntas'|'colas'|'contactos'|'reclamos'|'anuncios'|'tableros'|'actividad'|'envios'|'costos'|'avisos'|'chat'|'solicitudes'|'empleos'|'precios'|'favoritos'|'seguimientos'|'votos'|'estadisticas'|'cotizaciones'|'soporte'|'estados'|'enlaces'|'sesiones'|'barra'|'alcance'|'personas'|'sanciones'|'respuestas'|'horarios'|'retenidos'|'propia'|'comparador'|'aparatos';
/** `sync` copies, `read` lets the pages use the copy; both must be 1 to read. `compareDays`: how often every row is compared.
 * `own`: visitors write it, so its reads look at the mark of `writeArea` (index.ts); only for pages that are never prerendered.
 * `write`: with it (and the other two) on, D1 saves first and Supabase receives it after (first.ts, docs/infra/escrituras-d1.md).
 * `also`: other variables that `write` needs in 1.
 * `needs`: areas whose tables its reads join. They must be copied too, and their copy must be as good as its own. */
export const AREAS:Record<Area,{sync:string;read:string;tables:string[];compareDays:number;own?:true;write?:string;also?:string[];needs?:Area[]}>={
 // Whether a session is still open and its account active (docs/infra/sesion-en-d1.md). Read only by src/lib/session/session-copy.ts, never by a page. First, so that a long copy
 // of another area does not make it old.
 sesiones:{sync:'SESSIONS_D1_SYNC',read:'SESSIONS_D1_READ',compareDays:1,tables:['session_accounts','session_rows']},
 catalogo:{sync:'CATALOG_D1_SYNC',read:'CATALOG_D1_READ',compareDays:1,tables:['provincias','cantones','categories','category_groups','category_suggestions','service_suggestion_requests','insurers']},
 eventos:{sync:'EVENTS_D1_SYNC',read:'EVENTS_D1_READ',compareDays:1,tables:['client_errors']},
 correo:{sync:'EMAIL_D1_SYNC',read:'EMAIL_D1_READ',compareDays:1,tables:['email_bajas']},
 // The largest table of the database: once a week.
 auditoria:{sync:'AUDIT_D1_SYNC',read:'AUDIT_D1_READ',compareDays:7,tables:['user_action_audit']},
 resenas:{sync:'REVIEWS_D1_SYNC',read:'REVIEWS_D1_READ',compareDays:1,own:true,tables:['dir_verticals','dir_places','dir_place_managers','dir_reviews','dir_review_helpful_votes','dir_review_reply_history','review_reactions']},
 // The places of the lists, and whether they are public, are those of `resenas` (docs/infra/guardados-d1.md).
 guardados:{sync:'SAVED_D1_SYNC',read:'SAVED_D1_READ',write:'SAVED_D1_WRITE',compareDays:1,own:true,needs:['resenas'],tables:['dir_saved_lists','dir_saved_list_items','dir_listing_saves','dir_listings']},
 // The rest of the page of a place (docs/infra/ficha-d1.md): photos, brand, menu, events, offers, reservations, description, order button.
 // Written first: the menu (docs/infra/menu-primero-d1.md) and what lo-del-dueno-primero-d1.md says, each part with its switch.
 ficha:{sync:'PLACE_D1_SYNC',read:'PLACE_D1_READ',write:'PLACE_D1_WRITE',compareDays:1,own:true,needs:['resenas'],tables:['dir_place_media','dir_brands','dir_place_brands','dir_reservation_settings','dir_events','dir_place_offers','dir_place_about','dir_place_order_links','pro_menu_settings','pro_menu_sections','pro_menu_items']},
 // What each business answered to its reviews, apart from what whoever wrote them says (docs/infra/lo-del-dueno-primero-d1.md, section 7). With the variables of `ficha`, but nothing happens until
 // its migration (0052) is in D1. Only src/lib/directory/d1/replies-first.ts reads it.
 respuestas:{sync:'PLACE_D1_SYNC',read:'PLACE_D1_READ',write:'PLACE_D1_WRITE',compareDays:1,own:true,needs:['resenas'],tables:['dir_place_replies']},
 // The data of a business (docs/infra/negocio-d1.md): contact, address, hours, details. Its name, section and state are in `resenas`, its photos in `ficha`.
 negocio:{sync:'BUSINESS_D1_SYNC',read:'BUSINESS_D1_READ',compareDays:7,own:true,needs:['resenas','ficha'],tables:['dir_data_sources','dir_place_details','dir_place_attribute_answers']},
 // The hours and the services of each claimed business, never its contact (docs/infra/lo-del-dueno-primero-d1.md, section 8). As `respuestas`: nothing until its migration (0053) is in D1.
 // After `negocio`, which carries the same revision with its contact. Only src/lib/directory/d1/facts-first.ts reads it.
 horarios:{sync:'PLACE_D1_SYNC',read:'PLACE_D1_READ',write:'PLACE_D1_WRITE',compareDays:1,own:true,needs:['resenas','negocio'],tables:['dir_place_facts']},
 // Questions and visits of a place, and the reports that wait for the team (docs/infra/preguntas-d1.md). Written first: only the answer of a business (lo-del-dueno-primero-d1.md, section 9).
 preguntas:{sync:'QUESTIONS_D1_SYNC',read:'QUESTIONS_D1_READ',write:'QUESTIONS_D1_WRITE',compareDays:1,own:true,needs:['resenas'],tables:['dir_questions','dir_answers','dir_place_checkins','dir_reports','dir_review_flags']},
 // The queues of the team (docs/infra/colas-d1.md): only what the four areas above do not carry. Administrators only.
 colas:{sync:'QUEUES_D1_SYNC',read:'QUEUES_D1_READ',compareDays:7,own:true,needs:['resenas','ficha','negocio','preguntas'],tables:['dir_open_reports','dir_open_review_flags','dir_open_photo_flags','dir_open_qa_flags','dir_review_decisions','dir_question_details','dir_answer_details','dir_event_details','dir_photo_details','dir_brand_details','dir_place_brand_sources','dir_place_requests','dir_moderation_log']},
 // Table reservations and conversations with a business (docs/infra/contactos-d1.md). Its places are in `resenas`, the hours for reservations in `ficha`.
 contactos:{sync:'CONTACTS_D1_SYNC',read:'CONTACTS_D1_READ',compareDays:1,own:true,needs:['resenas','ficha'],tables:['dir_reservation_book','dir_reservation_revisions','dir_place_inbox']},
 // Claims that wait and who manages a brand (docs/infra/reclamos-d1.md), without any proof, note or code. Who manages a business is in `resenas`, the brands in `ficha`.
 reclamos:{sync:'CLAIMS_D1_SYNC',read:'CLAIMS_D1_READ',compareDays:1,own:true,needs:['resenas','ficha'],tables:['dir_claim_states','dir_brand_claims_waiting','dir_brand_managers','dir_claimed_brands']},
 // Vehicles and properties that are public now, as anyone sees them (docs/infra/anuncios-d1.md). Drafts, sellers, requests and views, never.
 anuncios:{sync:'LISTINGS_D1_SYNC',read:'LISTINGS_D1_READ',compareDays:1,own:true,tables:['dir_listing_pages','dir_listing_photo_files']},
 // Jobs, promotions and requests that are on their boards now, as anyone sees them (docs/infra/tableros-d1.md). Numbers, applications and proposals, never.
 tableros:{sync:'BOARDS_D1_SYNC',read:'BOARDS_D1_READ',compareDays:1,own:true,tables:['board_jobs','board_offers','board_requests']},
 // What people did, the state of what was sent and the costs (docs/infra/actividad-d1.md). The queues are still claimed only in the
 // database: these copies are for reading in the panel. Never a message, a token or a payload.
 actividad:{sync:'ACTIVITY_D1_SYNC',read:'ACTIVITY_D1_READ',compareDays:7,tables:['interaction_events','app_journey_events','growth_conversion_events']},
 envios:{sync:'SENDS_D1_SYNC',read:'SENDS_D1_READ',compareDays:1,tables:['email_deliveries','email_delivery_suppressions','email_cuota_diaria','admin_campaign_sends']},
 costos:{sync:'COSTS_D1_SYNC',read:'COSTS_D1_READ',compareDays:7,tables:['admin_cost_services','admin_cost_entries']},
 // The notices of each person (docs/infra/avisos-d1.md). Written only in the database, where the push is born; the queue of the
 // push and the tokens of the phones are not copied.
 avisos:{sync:'NOTICES_D1_SYNC',read:'NOTICES_D1_READ',write:'NOTICES_D1_WRITE',also:['TIEMPO_REAL_AVISOS'],compareDays:1,own:true,tables:['notifications','account_states']},
 // Direct messages and blocks (docs/infra/chat-d1.md). Written only in the database, where the atomic send and the notice of
 // each message live; attachments and voice notes are files and are not copied.
 chat:{sync:'CHAT_D1_SYNC',read:'CHAT_D1_READ',compareDays:1,own:true,tables:['direct_conversations','direct_messages','user_blocks']},
 // What clients asked for, in any state, and the proposals to it (docs/infra/solicitudes-d1.md). What is on the board is `tableros`.
 solicitudes:{sync:'REQUESTS_D1_SYNC',read:'REQUESTS_D1_READ',write:'REQUESTS_D1_WRITE',compareDays:1,own:true,tables:['projects','proposals']},
 // The jobs that each person published, in any state, and the applications to them (docs/infra/empleos-d1.md). What is on the board is
 // `tableros`. Résumés, letters, numbers and the e-mail or phone of an applicant, never.
 empleos:{sync:'JOBS_D1_SYNC',read:'JOBS_D1_READ',write:'JOBS_D1_WRITE',compareDays:1,own:true,tables:['job_posts','job_applications']},
 // Prices of a place, the national ones and the price reports for the team (docs/infra/precios-d1.md). The places are in `resenas`, the sources in `negocio`.
 precios:{sync:'PRICES_D1_SYNC',read:'PRICES_D1_READ',compareDays:1,own:true,needs:['resenas','negocio'],tables:['price_items','price_published','price_report_queue']},
 // What each person saved: professionals, promotions, jobs and requests (docs/infra/favoritos-d1.md). The lists of businesses are `guardados`.
 favoritos:{sync:'FAVORITES_D1_SYNC',read:'FAVORITES_D1_READ',write:'FAVORITES_D1_WRITE',compareDays:1,own:true,tables:['saved_item_rows','saved_professional_rows']},
 // Whom each person contacted and what is still asked about it (docs/infra/seguimientos-d1.md). Who does not reply is decided in the database.
 seguimientos:{sync:'FOLLOWUPS_D1_SYNC',read:'FOLLOWUPS_D1_READ',write:'FOLLOWUPS_D1_WRITE',compareDays:1,own:true,tables:['contact_followup_rows']},
 // Votes on the reviews of professionals (docs/infra/votos-d1.md). Their reactions are in `resenas`; their text, in the copy of professionals.
 votos:{sync:'REVIEW_VOTES_D1_SYNC',read:'REVIEW_VOTES_D1_READ',write:'REVIEW_VOTES_D1_WRITE',compareDays:1,own:true,needs:['resenas'],tables:['pro_review_states','pro_review_votes']},
 // The figures, the quotes and the support cases of each account (docs/infra/cuenta-d1.md). What the figures count is in the areas it needs.
 estadisticas:{sync:'STATS_D1_SYNC',read:'STATS_D1_READ',compareDays:1,own:true,needs:['actividad','solicitudes','empleos'],tables:['own_offer_rows']},
 // Never the identity number of a client or the code of the public link.
 cotizaciones:{sync:'QUOTES_D1_SYNC',read:'QUOTES_D1_READ',compareDays:1,own:true,tables:['quote_rows']},
 // Never a case without an account, a file, or what an identity review says.
 soporte:{sync:'SUPPORT_D1_SYNC',read:'SUPPORT_D1_READ',compareDays:1,own:true,tables:['support_case_rows','support_message_rows']},
 // How each quote and each support case is, and nothing of what they say (docs/infra/estados-primero-d1.md): what D1 saves first of the two. Only src/lib/account/estados-primero.ts looks at it.
 estados:{sync:'STATES_D1_SYNC',read:'STATES_D1_READ',write:'STATES_D1_WRITE',compareDays:1,own:true,tables:['quote_states','case_states']},
 // Public: the addresses of each professional, also the earlier ones, and which profiles are now a business (docs/infra/enlaces-d1.md).
 enlaces:{sync:'LINKS_D1_SYNC',read:'LINKS_D1_READ',compareDays:7,needs:['resenas'],tables:['profile_address_rows','moved_profile_rows']},
 // What the bar of every page shows of its own account: photo and professional profile (docs/infra/barra-d1.md). Only src/lib/session/bar-copy.ts reads it.
 barra:{sync:'BAR_D1_SYNC',read:'BAR_D1_READ',compareDays:1,own:true,tables:['bar_accounts']},
 // Which professionals have the app, for the button that writes to them (docs/infra/alcance-d1.md). Who is blocked is in `chat`. Only src/lib/direct-chat/reach-copy.ts reads it.
 alcance:{sync:'REACH_D1_SYNC',read:'REACH_D1_READ',compareDays:1,own:true,needs:['chat'],tables:['app_reach']},
 // Who is on the other side of a conversation, for the list of Mensajes (docs/infra/lista-mensajes-d1.md). Its conversations are in `chat`, what they are about in
 // `solicitudes`. Only src/lib/direct-chat/lista-copia.ts reads it.
 personas:{sync:'PEOPLE_D1_SYNC',read:'PEOPLE_D1_READ',compareDays:1,own:true,needs:['chat','solicitudes'],tables:['chat_people']},
 // Who and what is under a sanction now, never why (docs/infra/sanciones-d1.md). Only src/lib/moderation/sanciones-copia.ts looks at it, inside what D1 saves first.
 sanciones:{sync:'SANCTIONS_D1_SYNC',read:'SANCTIONS_D1_READ',compareDays:1,own:true,tables:['sanctioned_accounts','held_content']},
 // Which files the team holds back, only the SHA-256 of each (docs/infra/archivos-retenidos-d1.md). Only src/lib/moderation/archivos-copia.ts looks at it, and only to know that none is.
 retenidos:{sync:'HELD_FILES_D1_SYNC',read:'HELD_FILES_D1_READ',compareDays:1,own:true,tables:['held_files']},
 // Whether the own account and professional rows changed, never what they say (docs/infra/ficha-propia-d1.md). Only src/lib/session/own-stamp.ts looks at it.
 propia:{sync:'OWN_ROWS_D1_SYNC',read:'OWN_ROWS_D1_READ',compareDays:1,own:true,tables:['own_row_stamps']},
 // What the price comparator reads besides `precios` (docs/infra/comparador-d1.md): catalogue, stores, the price that each one publishes today, and the prices of a place that were replaced.
 // Read only by src/lib/directory/d1/comparator-copy.ts, and only with `scope` in D1.
 comparador:{sync:'COMPARE_D1_SYNC',read:'COMPARE_D1_READ',compareDays:1,own:true,needs:['resenas','negocio','precios'],tables:['price_catalog','price_stores','price_offers_current','price_replaced']},
 // Which accounts have the app with its notices on (docs/infra/push-directo.md): only the account, never a token, a device or an hour. Only src/lib/notifications/primero-d1.ts looks at it,
 // to know whether a push is born in D1. Whether something is sent, and where, is decided in the database.
 aparatos:{sync:'APP_PHONES_D1_SYNC',read:'APP_PHONES_D1_READ',compareDays:1,own:true,tables:['app_phone_accounts']},
};
export const AREA_NAMES=Object.keys(AREAS) as Area[];
