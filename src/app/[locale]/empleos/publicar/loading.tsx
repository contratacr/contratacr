import { FormLoading } from "@/components/layout/form-loading";

export default function Loading() {
  return <FormLoading title="Publicar empleo" titleEn="Post a job" fallback="/empleos" />;
}
