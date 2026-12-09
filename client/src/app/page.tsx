import { Browser } from "@/components/Browser";

export default async function Home({ searchParams }: { searchParams: Promise<{ as?: string }> }) {
  const { as } = await searchParams;
  return <Browser initialPersonId={as} />;
}
