import { NameView } from "@/components/NameView";

export default async function NamePage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  return <NameView raw={decodeURIComponent(name)} />;
}
