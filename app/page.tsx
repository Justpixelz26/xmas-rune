import Experience from "@/components/Experience";
import { EMPTY } from "@/lib/launch";

/** The page is static. The browser asks /api/status for the live block as soon as it opens. */
export default function Page() {
  return (
    <>
      <link rel="preload" as="fetch" href="/api/status" crossOrigin="anonymous" />
      <Experience initial={EMPTY} />
    </>
  );
}
