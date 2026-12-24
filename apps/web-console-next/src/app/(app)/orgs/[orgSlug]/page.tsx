import { redirect } from "next/navigation";
import { SOLO_MODE } from "@/lib/solo-mode";

export default async function OrgRoot({ params }: { params: Promise<{ orgSlug: string }> }) {
  // The org root resolves to the profile's home surface. Baseline → Projects;
  // Solo → the Account (settings) surface, since projects are suppressed.
  redirect(`/orgs/${(await params).orgSlug}/${SOLO_MODE ? "settings" : "projects"}`);
}
