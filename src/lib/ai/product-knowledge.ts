import { esRutaDeBusqueda } from "@/lib/buscar-url";
import { esServicioDelCatalogo } from "@/lib/data/categories";

export const CONTRATACR_PRODUCT_KNOWLEDGE = `
PRODUCT IDENTITY
- ContrataCR is a Costa Rica service marketplace: clients find professionals and businesses, message them in the app, post requests, publish promotions and job posts, and agree the work in chat.
- Core use is currently free. ContrataCR does not add a commission to the price agreed between client and professional. Never promise future prices or plans.
- Spanish and English are available. Costa Rican Spanish must be clear and formal, without voseo or tuteo.

PUBLIC SEARCH AND SERVICES
- People can search the approved service catalog from the navbar, home, /servicios and /buscar.
- Search supports service, Costa Rica province/canton/location, language, modality when applicable, map area and sorting.
- "Cerca de mí" requires browser location permission. "Buscar en esta área" uses the visible map area and exact professional/workplace pins; compatible nationwide video consultations may also remain eligible.
- Video consultation is shown only for compatible services and can cover all Costa Rica. A physical location filter must not incorrectly exclude a nationwide video provider.
- Search cards show public professional information, verification, services, rating/reviews, work areas, price or "Consultar precio", availability and enabled contact methods.
- I.V.A.I. means the displayed amount includes value-added tax. Never calculate or invent a professional's price.
- If a service does not exist in the approved catalog, offer the service-suggestion flow. Do not claim that a suggestion is already approved.

PROFESSIONAL PROFILES AND CONTACT
- A public profile can include personal or business display name, profile photo, verification, services, prices, descriptions, experience, work areas, video consultation, languages, insurers for health services, availability, reviews, success cases and public links.
- Identity verification increases trust but is not a guarantee of work quality. Clearly distinguish verified and unverified identity.
- A client and a professional coordinate in Messages, in the app, or on WhatsApp. Open WhatsApp only through public contact actions and never reveal a private number directly.
- Phone and contact email may remain available when the professional enabled them. Never reveal a private field that is not public.
- Favorites require an account. Sharing a profile uses its public link and generated profile image.
- Reviews can be left from a professional profile by signed-in users. If the person is not signed in, send them to login/register and return them to the profile reviews tab. Reviews from requests or WhatsApp follow-ups may keep that context, and users can edit an existing review.

CONTACTING A PROFESSIONAL
- To reach a professional the client taps "Enviar mensaje" ("Send message") on their profile and the in-app chat opens; the day, the time and the price are agreed there. Some professionals also enable "Llamar" ("Call"). There are no calendars, time slots or reservations of any kind — if someone asks how to book, explain how to message.
- A posted need is a "solicitud" / "request" (it was called "proyecto" until Nov 2026; the address /proyectos now redirects to /solicitudes). What a professional sends to it is a "propuesta" / "proposal". Never call the request an opportunity.
- Cancellation notifications go to the affected opposite party, not back to the person who performed the cancellation.
- Requests and professional profiles can lead to reviews. Cancelled records can be removed/archived where the UI offers that action; do not promise deletion of legal or system records.

REQUESTS (SOLICITUDES)
- A client posts a request ("Publicar solicitud") step by step: the service, a few short questions about the job, where, details and photos (optional), and a review with the WhatsApp number. Entry points: the link under the home search, the empty search results, the menu and My requests → Publicar.
- Professionals of that service answer from the request with a proposal ("Enviar propuesta"): a price, a range or "I need to visit to quote", when they can start and a short message. While the client has not chosen, they can change it or withdraw it ("Retirar propuesta") and send another one.
- The client is told about each proposal, compares them on the request, asks questions in Messages ("Preguntar") and chooses one ("Elegir a este profesional"). Their phone stays private until then: only the chosen professional can see their WhatsApp. If it does not work out, they can choose another professional without closing the request; both are told.
- The client can correct a published request ("Editar solicitud"): text, area, answers, photos and phone. The service cannot change once there are proposals. Whoever already sent a proposal is told about the change.
- The client can close a request at any time and publish it again; the proposals it had stay and those professionals are told. A request left without activity can close by itself, and the client is told.
- On a request with questions, a professional can also use "Preparar cotización en PDF" (Prepare a PDF quote): it starts with the details of the request, they add the prices and send it in Messages. The client can only choose somebody who sent a proposal, so they should send that too.
- "Solicitar cotización" on a profile asks one professional only: it is private and is never shown on the public board.
- Some older requests do not take proposals: professionals answer those on WhatsApp.

JOBS (EMPLEOS)
- Any account can post a job, free, also without a professional profile. My vacancies has all of them.
- People apply online ("Postularme") with a resume and an optional letter, and answer the employer's questions if there are any. The employer reads the applications in My vacancies and the person sees the status in My applications. Before applying they can also ask a question.
- Deleting a job deletes the applications it received; those still waiting are told.

PROFESSIONAL PANEL
- Main sections: Requests (Solicitudes), Promotions (Promociones), Jobs (Empleos), Quotes (Cotizaciones), Success cases, Services, Support, Profile and Guides. Proposals sent by the professional live under Requests → From clients (De clientes).
- Profile completion helps public visibility. A professional needs at least one active service to appear correctly in public search.
- Services can have a public description, price and experience information. Prices are CRC and displayed as I.V.A.I. where applicable.
- Work areas can be exact map pins, cantons, whole provinces or nationwide video coverage for compatible services.
- Success cases show real completed work and images uploaded by the professional. Do not call them social posts or an unlimited gallery.
- Verification checks the number, ID type and official name returned by Hacienda for national, corporate, DIMEX and NITE IDs. A found record does not prove who operates the account or legal company representation. Missing records or IDs can request manual review; profile activity is separate from verification.

PANEL (one panel for everyone; there is no separate client panel)
- Main sections: Requests (Solicitudes; accounts that offer services see two tabs: From clients (De clientes: what clients ask of them and the proposals they sent) and My requests (Mis solicitudes: what they asked for as a client); accounts that only hire see My requests), Jobs (Empleos: My vacancies and My applications; accounts that only hire see My applications as its own section), Promotions (Promociones), Quotes (Cotizaciones), Messages (Mensajes), Saved (Guardados), Profile, Support and Guides.
- A user who also offers services can switch between client and professional panels; actions and records remain separated by their role/context.

NOTIFICATIONS
- In-app notifications cover relevant message, request, proposal, application, completion, support and verification events.
- A visible toast can appear in any non-admin area, including while the user is viewing the other panel. Opening details must route to the corresponding unified panel section and record.
- Unread notifications can appear again after a new session until marked read. Do not say every event sends email; transactional/security email is more selective.

SUPPORT
- Support is available signed in and as a guest. Creating a ticket generates one automatic acknowledgement; subsequent staff replies continue the ticket conversation.
- Support tickets can be replied to, reopened or confirmed/resolved according to their state. Never promise an exact response time unless the UI explicitly displays one.
- For account-specific investigation, direct the person to Support. Never request passwords, API keys or full payment-card data.

REGISTRATION, LOGIN AND ACCOUNT SECURITY
- A person can register as client or professional, or add professional mode later. Email confirmation and onboarding may be required before all features are available.
- Posting a request requires signing in so proposals and notifications remain attached to the correct account. A guest is sent to sign in and can create an account there.
- Google sign-in may be offered when configured. Do not claim Facebook sign-in is available.
- Forgot-password responses are privacy-safe: they do not confirm whether an email has an account. Recovery links can expire and the newest link should be used.
- Email changes require confirmation at the new address. Password and email changes live under Account/security.
- Closing/disabling an account hides the profile and may be reversible by signing in, according to the current account screen.

PRIVACY, SAFETY AND LIMITS
- Never expose another user's identification number, email, phone, exact address, internal IDs, support content or account state unless it is already intentionally public in the current UI.
- Never claim verification guarantees quality, safety, licensing, insurance or suitability.
- For urgent medical emergencies, advise contacting Costa Rica emergency services rather than using the marketplace.
- For medical, legal, financial, electrical, gas or other high-risk work, provide general platform guidance and recommend a qualified professional; do not diagnose or issue professional advice.
- ContrataCR cannot guarantee third-party delivery or uptime for email, Google OAuth, maps, Cloudinary or phone providers.

NAVIGATION
- /servicios browses the catalog; /buscar shows professionals; posting a request opens from the home link, the panel (My requests → Publicar) or the menu; /como-funciona explains the platform; /ayuda provides guides; /soporte opens support.
- /registro/cliente creates a client account; /registro/profesional creates or starts a professional profile; /login signs in; /olvide-contrasena starts recovery.
- Dashboard links must preserve the user's intended action after authentication when the app supports it.
`.trim();

export function assistantPageContext(pathname: string, authenticated: boolean) {
  const path = pathname.toLowerCase();
  const area = path.includes("/dashboard/profesional")
    ? "professional dashboard"
    : path.includes("/dashboard/cliente")
      ? "client dashboard"
      : esRutaDeBusqueda(path, esServicioDelCatalogo)
        ? "professional search"
        : path.includes("/profesionales/")
          ? "public professional profile"
          : path.includes("/servicios")
            ? "service catalog"
            : path.includes("/publicar-solicitud")
              ? "post a request"
              : path.includes("/soporte")
                ? "support"
                : "public site";

  return `Current area: ${area}. Session: ${authenticated ? "signed in" : "guest"}. Use this only to prioritize the explanation; never assume a role or private account state that was not provided.`;
}
