"use client";

import { useState } from "react";
import useSWR from "swr";
import { Detail, InlineError, RowsSkeleton, Section } from "@/components/section";
import { SectionHeader } from "@/components/section-header";
import { StatusText } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch, referenceDataOptions, swrFetcher } from "@/lib/api-client";
import { formatEnum } from "@/lib/format";
import type { DirectoryUser, SystemHealth, UserView } from "@/lib/types";

export default function SystemPage() {
  const [userId, setUserId] = useState("");
  const [inspectedUser, setInspectedUser] = useState<DirectoryUser | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const currentUser = useSWR<UserView>("/api/auth/me", swrFetcher, referenceDataOptions);
  const { data, error, isValidating, mutate } = useSWR<SystemHealth>(
    "/api/system/health",
    swrFetcher,
    { refreshInterval: 15000 }
  );

  async function inspectUser() {
    setLookupError(null);
    setInspectedUser(null);
    try {
      setInspectedUser(await apiFetch<DirectoryUser>(`/api/users/${encodeURIComponent(userId.trim())}`));
    } catch (lookupFailure) {
      setLookupError(lookupFailure instanceof Error ? lookupFailure.message : "User lookup failed");
    }
  }

  if (currentUser.isLoading) {
    return <RowsSkeleton />;
  }

  if (currentUser.data?.role !== "ADMIN") {
    return <SectionHeader title="System" description="Platform health is only available to administrators." />;
  }

  return (
    <>
      <SectionHeader
        title="System"
        actions={
          <Button variant="outline" onClick={() => mutate()} disabled={isValidating}>
            Refresh
          </Button>
        }
      />

      <Section title="Services">
        {error ? <InlineError message="Service status couldn't be loaded." onRetry={() => mutate()} /> : null}
        {!data ? (
          error ? null : <RowsSkeleton rows={4} />
        ) : (
          <div className="border-t border-border">
            {data.services.map((service) => (
              <div key={service.service} className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto_5rem] items-center gap-3 border-b border-border py-2 last:border-b-0">
                <span className="min-w-0">
                  <span className="block font-medium">{service.label}</span>
                  <span className="block text-[0.8125rem] text-muted-foreground">{service.service}-service</span>
                </span>
                <span className="text-[0.8125rem] text-muted-foreground tabular-nums">
                  {service.latencyMs === undefined ? "–" : `${service.latencyMs} ms`}
                </span>
                <span className="justify-self-end"><StatusText status={service.status} normal="UP" /></span>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="User lookup">
        <div className="flex flex-col gap-4 border-t border-border pt-4">
          <form className="flex max-w-2xl flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); void inspectUser(); }}>
            <Input value={userId} onChange={(event) => setUserId(event.target.value)} placeholder="User UUID" aria-label="User UUID" className="font-mono text-xs" />
            <Button type="submit" disabled={!userId.trim()}>Inspect</Button>
          </form>
          {lookupError ? <p role="alert" className="text-[0.8125rem] text-destructive">{lookupError}</p> : null}
          {inspectedUser ? (
            <dl className="grid max-w-2xl gap-4 sm:grid-cols-2">
              <Detail label="Name">{inspectedUser.fullName}</Detail>
              <Detail label="Email">{inspectedUser.email}</Detail>
              <Detail label="Role">{inspectedUser.role ? formatEnum(inspectedUser.role) : "No role"}</Detail>
              <Detail label="Status">{inspectedUser.enabled ? "Enabled" : "Disabled"}</Detail>
            </dl>
          ) : null}
        </div>
      </Section>
    </>
  );
}
