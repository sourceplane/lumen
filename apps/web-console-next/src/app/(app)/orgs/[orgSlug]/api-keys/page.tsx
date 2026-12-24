import { redirect } from "next/navigation";

/**
 * Compatibility redirect. Organization administration moved under the dedicated
 * Settings surface; this keeps old links to `/orgs/[slug]/api-keys` working.
 */
export default async function LegacyRedirect({ params }: { params: Promise<{ orgSlug: string }> }) {
  redirect(`/orgs/${(await params).orgSlug}/settings/api-keys`);
}
