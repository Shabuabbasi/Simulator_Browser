"use client";

import { useEffect, useMemo, useRef } from "react";
import { useHistory } from "@/hooks/useHistory";
import type { Visit } from "@/lib/types";

interface Props {
  personId: string;
  personName: string;
  open: boolean;
  /** Changes whenever the session moves, so the list reloads from the top. */
  refreshKey: string;
  currentAddress: string | null;
  onOpen: (address: string) => void;
  onClose: () => void;
}

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

const VIA_LABEL: Record<Visit["via"], string> = {
  typed: "typed",
  link: "link",
  search: "search",
  history: "history",
};

function groupByDay(items: Visit[]) {
  const groups: { day: string; visits: Visit[] }[] = [];
  for (const v of items) {
    const day = dayFormat.format(new Date(v.at));
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.visits.push(v);
    else groups.push({ day, visits: [v] });
  }
  return groups;
}

export function HistoryPanel({ personId, personName, open, refreshKey, currentAddress, onOpen, onClose }: Props) {
  const { items, loading, error, hasMore, loadMore } = useHistory(personId, open, refreshKey);
  const groups = useMemo(() => groupByDay(items), [items]);
  const scroller = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinel.current;
    const root = scroller.current;
    if (!open || !el || !root || !hasMore) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && loadMore(), {
      root,
      rootMargin: "200px",
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, hasMore, loadMore, items.length]);

  if (!open) return null;
  return (
    <aside className="history" aria-label="History">
      <header className="history-head">
        <div>
          <h2>History</h2>
          <p className="history-sub">{personName}</p>
        </div>
        <button type="button" className="btn btn-quiet" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="history-scroll" ref={scroller}>
        {error && <p className="history-error">{error}</p>}
        {!loading && !error && items.length === 0 && <p className="history-empty">Nothing here yet.</p>}
        {groups.map((g) => (
          <section key={g.day} className="history-day">
            <h3>{g.day}</h3>
            <ul>
              {g.visits.map((v) => (
                <li key={v.id}>
                  <button
                    type="button"
                    className={`history-row${v.address === currentAddress ? " is-current" : ""}${v.found ? "" : " is-missing"}`}
                    onClick={() => onOpen(v.address)}
                    title={v.found ? v.title : `${v.address} (nothing there)`}
                  >
                    <span className="history-time">{timeFormat.format(new Date(v.at))}</span>
                    <span className="history-main">
                      <span className="history-title">{v.found ? v.title : v.address}</span>
                      <span className="history-address">{v.found ? v.address : "nothing there"}</span>
                    </span>
                    <span className="history-via">{VIA_LABEL[v.via]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <div ref={sentinel} className="history-sentinel" aria-hidden />
        {loading && <p className="history-empty">Loading…</p>}
        {!hasMore && items.length > 0 && <p className="history-end">That is everything.</p>}
      </div>
    </aside>
  );
}
