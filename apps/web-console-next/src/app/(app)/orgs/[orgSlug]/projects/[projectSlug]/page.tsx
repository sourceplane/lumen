import { redirect } from "next/navigation";

export default async function ProjectRoot({
  params,
}: {
  params: Promise<{ orgSlug: string; projectSlug: string }>;
}) {
  const { orgSlug, projectSlug } = await params;
  redirect(`/orgs/${orgSlug}/projects/${projectSlug}/environments`);
}
