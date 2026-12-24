import { redirect } from "next/navigation";

/**
 * Compatibility redirect. Webhooks moved under the dedicated Settings surface;
 * this keeps old links to `/orgs/[slug]/webhooks` working.
 */
export default async function LegacyWebhooksRedirect({ params }: { params: Promise<{ orgSlug: string }> }) {
  redirect(`/orgs/${(await params).orgSlug}/settings/webhooks`);
}
