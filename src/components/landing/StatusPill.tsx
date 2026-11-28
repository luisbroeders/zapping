import type { FeedItem } from "@/lib/feed/types";

const STYLE: Record<string, string> = {
  LIVE: "bg-live text-white",
  SOON: "bg-accent text-accent-ink",
  EPISODE_TODAY: "bg-accent text-accent-ink",
  NEW_EPISODE: "bg-cool text-white dark:text-[#0d1330]",
  PREMIERE: "bg-cool text-white dark:text-[#0d1330]",
  FINISHED: "bg-surface-2 text-muted",
  POSTPONED: "bg-surface-2 text-muted line-through",
};

export function StatusPill({ status }: { status: FeedItem["status"] }) {
  const cls = STYLE[status.code] ?? "bg-surface-2 text-ink";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold tabular ${cls}`}>
      {status.code === "LIVE" && <span className="h-1.5 w-1.5 animate-blink rounded-full bg-white" aria-hidden />}
      {status.label}
      {status.detail && <span className="font-normal opacity-80">{status.detail}</span>}
    </span>
  );
}
