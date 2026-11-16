import "server-only";
import { headers } from "next/headers";
import { clientIp } from "@/lib/security/client-ip";

// The visitor's address for the request being served, or null (see clientIp).
export async function requestIp(): Promise<string | null> {
  return clientIp(await headers());
}
