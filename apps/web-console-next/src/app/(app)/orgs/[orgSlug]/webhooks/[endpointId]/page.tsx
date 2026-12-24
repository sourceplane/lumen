import { redirect } from "next/navigation";

/**
 * Compatibility redirect for deep links to a specific webhook endpoint, which
 * now lives under the Settings surface.
 */
export default async function LegacyWebhookEndpointRedirect({
  params,
}: {
  params: Promise<{ orgSlug: string; endpointId: string }>;
}) {
  const { orgSlug, endpointId } = await params;
  redirect(`/orgs/${orgSlug}/settings/webhooks/${endpointId}`);
}
