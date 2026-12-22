import { Badge } from "@/components/ui/badge";
import { formatEnum } from "@/lib/format";
import { cn } from "@/lib/utils";

export function StatusBadge({ status }: { status: string }) {
  const norm = status.toUpperCase();
  const tone = getTone(norm);

  return (
    <Badge
      variant="outline"
      className={cn(
        "h-[22px] rounded-md border-transparent px-2 text-xs font-medium",
        tone === "success" && "bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
        tone === "warning" && "bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]",
        tone === "danger" && "bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]",
        tone === "info" && "bg-[var(--status-info-bg)] text-[var(--status-info-fg)]",
        tone === "neutral" && "bg-muted text-muted-foreground"
      )}
    >
      {formatEnum(status)}
    </Badge>
  );
}

// A status under a column heading or label: the normal state is plain text, anything else gets the badge, so
// colour only marks what stands out (DESIGN.md).
export function StatusText({ status, normal }: { status: string; normal: string }) {
  return status === normal
    ? <span className="text-[0.8125rem] text-muted-foreground">{formatEnum(status)}</span>
    : <StatusBadge status={status} />;
}

function getTone(status: string) {
  if (
    [
      "UP",
      "ACTIVE",
      "SENT",
      "COMPLETED",
      "GRANTED",
      "ACHIEVED",
      "SIGNED",
      "ATTENDED",
    ].includes(status)
  ) {
    return "success";
  }
  if (
    [
      "DOWN",
      "FAILED",
      "CANCELLED",
      "CANCELED",
      "REVOKED",
      "DISCONTINUED",
      "NO_SHOW",
      "CANCELLED_LATE",
    ].includes(status)
  ) {
    return "danger";
  }
  if (
    [
      "RESCHEDULED",
      "PENDING",
      "PENDING_NOTE",
      "DRAFT",
      "WARNING",
      "UNKNOWN",
      "PAUSED",
    ].includes(status)
  ) {
    return "warning";
  }
  if (["INTAKE", "IN_PROGRESS"].includes(status)) {
    return "info";
  }

  return "neutral";
}
