import { buildFeed } from "@/lib/feed/build";
import { getSession } from "@/lib/auth";
import { Landing } from "@/components/landing/Landing";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  const { dia } = await searchParams;
  const [feed, session] = await Promise.all([buildFeed({ day: dia === "manana" ? "manana" : "hoy" }), getSession()]);
  return <Landing feed={feed} isAdmin={session?.role === "ADMIN"} />;
}
