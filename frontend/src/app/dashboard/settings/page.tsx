"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  PracticeProfileForm,
  type PracticeProfileFormValues,
} from "@/components/clinical-forms";
import { Detail, InlineError, RowsSkeleton } from "@/components/section";
import { SectionHeader } from "@/components/section-header";
import { StaleVersionAlert } from "@/components/stale-version-alert";
import { apiFetch, isStaleVersion, referenceDataOptions, swrFetcher } from "@/lib/api-client";
import { formatEnum } from "@/lib/format";
import type { PracticeProfile, UserView } from "@/lib/types";

export default function SettingsPage() {
  const {
    data: user,
    error: userError,
    mutate: reloadUser,
  } = useSWR<UserView>("/api/auth/me", swrFetcher, referenceDataOptions);
  // The form follows this data, so it only refreshes on an explicit save or reload: a background
  // revalidation must not swap the profile, and its version, under an edit in progress.
  const practiceProfile = useSWR<PracticeProfile>(
    user?.role === "PSYCHOLOGIST" ? "/api/practice-profile" : null,
    swrFetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: false }
  );
  const [profileConflict, setProfileConflict] = useState(false);

  // The first save creates the profile; later saves replace the version the form shows.
  async function savePracticeProfile(values: PracticeProfileFormValues) {
    try {
      await apiFetch<PracticeProfile>("/api/practice-profile", {
        method: "PUT",
        body: values,
        expectedVersion: practiceProfile.data?.version ?? null,
      });
    } catch (failure) {
      if (!isStaleVersion(failure)) throw failure;
      setProfileConflict(true);
      return;
    }
    toast.success("Practice profile saved");
    setProfileConflict(false);
    await practiceProfile.mutate();
  }

  async function reloadPracticeProfile() {
    await practiceProfile.mutate();
    setProfileConflict(false);
  }

  return (
    <>
      <SectionHeader title="Settings" />

      <div className="flex flex-col">
        <SettingsSection title="Account">
          {userError ? (
            <InlineError message="Your account couldn't be loaded." onRetry={() => reloadUser()} />
          ) : !user ? (
            <RowsSkeleton rows={2} />
          ) : (
            <dl className="grid gap-4 sm:grid-cols-2">
              <Detail label="Name">{user.fullName}</Detail>
              <Detail label="Email">{user.email}</Detail>
              <Detail label="Role">{formatEnum(user.role)}</Detail>
              <Detail label="Status">{user.enabled ? "Enabled" : "Disabled"}</Detail>
            </dl>
          )}
        </SettingsSection>

        {user?.role === "PSYCHOLOGIST" ? (
          <SettingsSection title="Practice profile" description="Defaults for new session records.">
            {/* No form without the saved profile: saving one would replace details that failed to load. */}
            {practiceProfile.error ? (
              <InlineError message="Your practice profile couldn't be loaded." onRetry={() => practiceProfile.mutate()} />
            ) : practiceProfile.isLoading ? (
              <RowsSkeleton />
            ) : (
              <>
                {profileConflict ? <StaleVersionAlert onReload={reloadPracticeProfile} /> : null}
                <PracticeProfileForm profile={practiceProfile.data} onSubmit={savePracticeProfile} />
              </>
            )}
          </SettingsSection>
        ) : null}

        <SettingsSection title="Appearance">
          <div className="flex items-center justify-between gap-4">
            <span>Light or dark theme</span>
            <ThemeToggle />
          </div>
        </SettingsSection>
      </div>
    </>
  );
}

// The title sits beside its content from lg, which keeps the form at a readable width on a wide page.
function SettingsSection({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-4 border-t border-border py-6 lg:grid-cols-[16rem_minmax(0,40rem)] lg:gap-10">
      <div>
        <h2 className="type-section-title">{title}</h2>
        {description ? <p className="text-[0.8125rem] text-muted-foreground">{description}</p> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
