import { nombreDeSaludo } from "@/lib/nombres";

/** Un proyecto tal como se ve en el tablero público. Sale el nombre y la foto
 *  de quien publica —decisión de producto: el profesional decide a quién le
 *  contesta y «Publicado por María» no le decía nada—; el teléfono, el correo,
 *  la cédula y la identidad del beneficiario NO salen nunca de aquí. */
export type ProyectoPublico = {
  id: string;
  title: string;
  description: string;
  category_id: string | null;
  category_name: string | null;
  provincia_id: string | null;
  canton_id: string | null;
  location_label: string | null;
  created_at: string;
  client_first_name: string;
  /** Nombre completo de quien publica, tal como está en su cuenta. */
  client_name: string;
  /** Su foto de cuenta, que muchas veces es la foto de su perfil profesional. */
  client_avatar_url: string | null;
  /** Quien publica tiene la cédula verificada en el padrón (la de su CUENTA,
   *  no la del momento de publicar: si se verifica después, sus proyectos
   *  también lo dicen). Nunca sale el número. */
  client_verified: boolean;
  allow_direct_contact: boolean;
  /** Quien publicó autorizó que le llamen al mismo número del WhatsApp. */
  allow_phone_contact: boolean;
  /** Solo en la ficha que ve su dueño: «open», «cancelled», «completed»… */
  status?: string;
  /** "proposals" (migración 650): se responde con una propuesta y el teléfono queda privado hasta que el cliente
   *  elige. "whatsapp_direct": lo de antes, el profesional pide el WhatsApp desde el tablero. */
  contact_mode?: "proposals" | "whatsapp_direct";
  /** Hasta tres respuestas de la solicitud guiada, ya en texto («Casa», «Esta semana»), para la tarjeta de la lista. */
  answer_chips?: string[];
};

/** El primer nombre alcanza; el apellido no aporta nada en un tablero público. */
export function primerNombre(nombre?: string | null): string {
  return nombreDeSaludo(nombre) || "Cliente";
}
