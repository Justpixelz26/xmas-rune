import { findRuneId, isNameTaken } from "@/lib/status";
export const dynamic = "force-dynamic";
const E = "GM8EysYT8NRSsoULdeYShbRsUdhoUoiB9EN4eW3YETCH";
export async function GET() {
  return Response.json({ taken: await isNameTaken("ETCHYFUN"), xmas: await isNameTaken("XMAS"), id: await findRuneId(E, "ETCHYFUN"), wrongName: await findRuneId(E, "XMAS") });
}
