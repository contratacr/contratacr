import { FormLoading } from "@/components/layout/form-loading";

export default function Loading() {
  return <FormLoading pasos={8} title="Publicar empleo" titleEn="Post a job" subtitle="Describa la oportunidad con información clara y verificable." subtitleEn="Describe the opportunity with clear, verifiable information." fallback="/empleos" />;
}
