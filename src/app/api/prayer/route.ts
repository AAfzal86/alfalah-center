import { SITE_ID, cdnSeconds, getPrayerData } from "@/lib/prayer";

// Runs on every request that reaches it, so the Edmonton date is always
// worked out now. The NizamOS read inside getPrayerData() still comes from its
// shared 10-minute cache (an explicit fetch revalidate is kept here).
export const dynamic = "force-dynamic";

export async function GET() {
  const data = await getPrayerData();
  const ttl = data.ok ? cdnSeconds(data.fetchedAt) : 0;
  return Response.json(data, {
    headers: {
      // Browsers always ask again; Vercel's CDN shares one answer between all
      // visitors until the data is 10 minutes old or it is midnight.
      "Cache-Control": "public, max-age=0, must-revalidate",
      "Vercel-CDN-Cache-Control":
        ttl > 0 ? `public, max-age=${ttl}` : "no-store",
      "X-Prayer-Site": SITE_ID,
    },
  });
}
