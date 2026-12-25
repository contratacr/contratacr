// Shared shape for a professional card. No seed/fake data lives here anymore —
// listings are populated exclusively from real Supabase records.
export type ProfessionalCardData = {
  id: string;
  /** Owner's auth user id — used to detect "this is my own profile". */
  profileId?: string;
  slug: string;
  fullName: string;
  avatarUrl?: string;
  categoryId: string;
  categoryIcon: string;
  /** All of the pro's categories (drives e.g. the health/DOB rule). */
  professions?: string[];
  bio: string;
  whatsapp: string;
  provinceName: string;
  cantonName: string;
  ratingAvg: number;
  reviewCount: number;
  yearsExperience?: number;
  hourlyRate?: number;
  isVerified: boolean;
  isFeatured: boolean;
  isAvailable: boolean;
  businessName?: string;
  publicBusinessNameOnly?: boolean;
  workplaces?: { id?: string; name: string; address?: string; lat?: number; lng?: number; receivesClients?: boolean; showAddress?: boolean; homeService?: boolean }[];
  videoconsulta?: boolean;
  coverage?: { country?: boolean; provincias?: string[]; cantones?: string[] };
  /** Opt-in: the pro exposes phone-call contact (Disponibilidad). */
  allowPhoneCall?: boolean;
  /** Optional separate call number (else the WhatsApp number is used for calls). */
  callPhone?: string;
  /** Optional public contact email the pro opted in to show clients. */
  contactEmail?: string;
  /** Contact availability flags — present even when the values above were
   *  redacted for an anonymous viewer (see src/lib/contact/redact.ts). */
  hasWhatsapp?: boolean;
  /** The contact rests for now (lib/contact/no-response.ts): neither numbers nor buttons. */
  contactPaused?: boolean;
  hasCallPhone?: boolean;
  hasContactEmail?: boolean;
};
