"use client";

import { useState } from "react";
import useSWR from "swr";
import { ListPager } from "@/components/list-pager";
import { Detail, EmptyLine, InlineError, RowsSkeleton } from "@/components/section";
import { SectionHeader } from "@/components/section-header";
import { StatusBadge, StatusText } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { referenceDataOptions, swrFetcher } from "@/lib/api-client";
import { formatDateTime, formatEnum } from "@/lib/format";
import { listPath } from "@/lib/list-path";
import type { Notification, Page, UserView } from "@/lib/types";

const PAGE_SIZE = 20;

export default function NotificationsPage() {
  const [selected, setSelected] = useState<Notification | null>(null);
  const currentUser = useSWR<UserView>("/api/auth/me", swrFetcher, referenceDataOptions);
  const [pageNumber, setPageNumber] = useState(0);
  const notifications = useSWR<Page<Notification>>(
    listPath("/api/notifications", { page: pageNumber, size: PAGE_SIZE }),
    swrFetcher,
    { refreshInterval: 10000, keepPreviousData: true }
  );
  const { error, isValidating, mutate } = notifications;
  const messages = notifications.data?.content;
  const isAdmin = currentUser.data?.role === "ADMIN";

  return (
    <>
      <SectionHeader
        title={isAdmin ? "Event history" : "Messages"}
        actions={
          <Button variant="outline" onClick={() => mutate()} disabled={isValidating}>
            Refresh
          </Button>
        }
      />

      <div>
        {error ? (
          <InlineError message={isAdmin ? "Events couldn't be loaded." : "Messages couldn't be loaded."} onRetry={() => mutate()} />
        ) : null}
        {!messages || currentUser.isLoading ? (
          error ? null : <RowsSkeleton />
        ) : messages.length === 0 ? (
          <EmptyLine>{isAdmin ? "No notification events have been processed yet." : "No messages yet."}</EmptyLine>
        ) : isAdmin ? (
          <EventTable events={messages} onInspect={setSelected} />
        ) : (
          <div className="border-t border-border">
            {messages.map((message) => (
              <div key={message.id} className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-border py-2 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_6.5rem_10rem]">
                <p className="break-words font-medium">{message.subject}</p>
                <span className="justify-self-end">
                  {message.status !== "SENT" ? <StatusBadge status={message.status} /> : null}
                </span>
                <p className="text-[0.8125rem] text-muted-foreground tabular-nums sm:text-right">{formatDateTime(message.createdAt)}</p>
              </div>
            ))}
          </div>
        )}
        <ListPager page={notifications.data?.page} noun={isAdmin ? "events" : "messages"} onPageChange={setPageNumber} disabled={isValidating} />
      </div>

      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Delivery event</SheetTitle>
            <SheetDescription>Administrative metadata for tracing notification delivery.</SheetDescription>
          </SheetHeader>
          {selected ? (
            <dl className="grid gap-4 px-8 pb-8">
              <Detail label="Subject">{selected.subject}</Detail>
              <Detail label="Event type">{formatEnum(selected.eventType)}</Detail>
              <Detail label="Event ID"><span className="break-all font-mono text-xs">{selected.eventId}</span></Detail>
              <Detail label="Owner ID"><span className="break-all font-mono text-xs">{selected.psychologistId ?? "Legacy event"}</span></Detail>
              <Detail label="Recipient">{selected.recipient ?? "Not available"}</Detail>
              <Detail label="Created">{formatDateTime(selected.createdAt)}</Detail>
              <Detail label="Sent">{formatDateTime(selected.sentAt)}</Detail>
            </dl>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

function EventTable({ events, onInspect }: { events: Notification[]; onInspect: (event: Notification) => void }) {
  return (
    <Table className="min-w-[760px]">
      <TableHeader>
        <TableRow>
          <TableHead>Event</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Recipient</TableHead>
          <TableHead>Created</TableHead>
          <TableHead>Sent</TableHead>
          <TableHead className="w-20"><span className="sr-only">Details</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {events.map((event) => (
          <TableRow key={event.id}>
            <TableCell>
              <p className="font-medium">{event.subject}</p>
              <p className="text-[0.8125rem] text-muted-foreground">{formatEnum(event.eventType)}</p>
            </TableCell>
            <TableCell><StatusText status={event.status} normal="SENT" /></TableCell>
            <TableCell className="text-[0.8125rem] text-muted-foreground">{event.recipient ?? "Not available"}</TableCell>
            <TableCell className="text-[0.8125rem] whitespace-nowrap text-muted-foreground tabular-nums">{formatDateTime(event.createdAt)}</TableCell>
            <TableCell className="text-[0.8125rem] whitespace-nowrap text-muted-foreground tabular-nums">{formatDateTime(event.sentAt)}</TableCell>
            <TableCell className="text-right"><Button variant="ghost" size="sm" onClick={() => onInspect(event)}>Inspect</Button></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
