import { Detail, Section } from "@/components/section";
import { SectionHeader } from "@/components/section-header";
import { requireDashboardRole } from "@/lib/server/current-user";

export default async function PatientAccessPage() {
  const user = await requireDashboardRole(["PATIENT"]);

  return (
    <>
      <SectionHeader
        title="Your care stays between you and your clinician"
        description="This account is active. Your clinician will share the information and next steps available to you."
      />

      <Section title="Account">
        <dl className="grid gap-4 border-t border-border py-4 sm:grid-cols-[20rem_minmax(0,1fr)]">
          <Detail label="Name">{user.fullName}</Detail>
          <Detail label="Email">{user.email}</Detail>
        </dl>
        <p className="text-[0.8125rem] text-muted-foreground">
          Contact your practice directly with appointment or care questions.
        </p>
      </Section>
    </>
  );
}
