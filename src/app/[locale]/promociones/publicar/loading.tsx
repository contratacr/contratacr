import { FormLoading } from "@/components/layout/form-loading";

export default function Loading() {
  return <FormLoading pasos={7} title="Publicar promoción" titleEn="Post a promotion" subtitle="Publique una promoción clara y fácil de comparar." subtitleEn="Post a clear promotion that is easy to compare." fallback="/promociones" />;
}
