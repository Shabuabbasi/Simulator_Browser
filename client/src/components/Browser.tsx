"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useBrowser } from "@/hooks/useBrowser";
import { api } from "@/lib/api";
import { deriveState, STATE_LABEL } from "@/lib/state";
import type { Person } from "@/lib/types";
import { HistoryPanel } from "./HistoryPanel";
import { NowhereView } from "./NowhereView";
import { PageFrame } from "./PageFrame";
import { PublishDialog } from "./PublishDialog";
import { SearchResults } from "./SearchResults";
import { StartView } from "./StartView";

/** Line icons, one set: 24 grid drawn at 18px, 1.5 stroke. */
const Icon = ({ size = 18, children }: { size?: number; children: ReactNode }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);
const ArrowLeft = () => (
  <Icon>
    <path d="M19 12H5M12 19l-7-7 7-7" />
  </Icon>
);
const ArrowRight = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M5 12h14M12 5l7 7-7 7" />
  </Icon>
);
const SearchIcon = () => (
  <Icon size={16}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </Icon>
);

/** One tick per stop in the back/forward stack. Long trails show a window around the current stop. */
function Trail({ index, length }: { index: number; length: number }) {
  const MAX = 48;
  const start = length > MAX ? Math.max(0, Math.min(index - Math.floor(MAX / 2), length - MAX)) : 0;
  const end = Math.min(length, start + MAX);
  const ticks = [];
  for (let i = start; i < end; i++) ticks.push(<i key={i} className={i === index ? "is-here" : i > index ? "is-ahead" : undefined} />);
  return (
    <span className="trail" aria-hidden>
      {ticks}
    </span>
  );
}

export function Browser({ initialPersonId }: { initialPersonId?: string }) {
  const [people, setPeople] = useState<Person[]>([]);
  const [peopleError, setPeopleError] = useState<string | null>(null);
  const [personId, setPersonId] = useState<string | null>(initialPersonId ?? null);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [publish, setPublish] = useState<{ open: boolean; address: string }>({ open: false, address: "" });
  const [draft, setDraft] = useState("");
  const [dirty, setDirty] = useState(false);
  const [query, setQuery] = useState("");
  const addressInput = useRef<HTMLInputElement>(null);

  const browser = useBrowser(personId);
  const { session, busy } = browser;
  const current = session?.current ?? null;

  const refreshPeople = useCallback(() => {
    api
      .people()
      .then((list) => {
        setPeople(list);
        setPersonId((id) => (id && list.some((p) => p.id === id) ? id : (list[0]?.id ?? null)));
      })
      .catch((e: unknown) => setPeopleError(e instanceof Error ? e.message : "Could not reach the server"));
  }, []);
  useEffect(refreshPeople, [refreshPeople]);

  useEffect(() => {
    if (personId) window.history.replaceState(null, "", `?as=${encodeURIComponent(personId)}`);
  }, [personId]);

  // What the address bar shows follows the entry on screen.
  const shownAddress = current && current.kind !== "search" ? current.address : "";
  useEffect(() => {
    setDraft(shownAddress);
    setDirty(false);
    setQuery(current?.kind === "search" ? (current.query ?? "") : "");
  }, [current?.id, shownAddress, current?.kind, current?.query]);

  const state = deriveState({
    busy,
    draft: dirty ? draft : shownAddress,
    shownAddress,
    kind: current?.kind ?? null,
    priorVisits: current?.priorVisits ?? 0,
  });

  // Alt+Left / Alt+Right like a real browser, Ctrl/Cmd+L for the address bar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key === "ArrowLeft" && session?.canBack) {
        e.preventDefault();
        void browser.back();
      } else if (e.altKey && e.key === "ArrowRight" && session?.canForward) {
        e.preventDefault();
        void browser.forward();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        addressInput.current?.focus();
        addressInput.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const person = people.find((p) => p.id === personId);
  const authorName = useMemo(
    () => (id: string) => people.find((p) => p.id === id)?.name ?? id,
    [people],
  );

  const go = (address: string, via: "typed" | "link" | "search" | "history") => void browser.navigate(address, via);

  return (
    <div className="app">
      <header className="chrome">
        <div className="chrome-row">
          <div className="nav-buttons">
            <button
              type="button"
              className="icon-btn"
              onClick={() => void browser.back()}
              disabled={!session?.canBack || busy}
              aria-label="Back"
              title="Back (Alt+Left)"
            >
              <ArrowLeft />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => void browser.forward()}
              disabled={!session?.canForward || busy}
              aria-label="Forward"
              title="Forward (Alt+Right)"
            >
              <ArrowRight />
            </button>
          </div>

          <form
            className="address-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) go(draft, "typed");
            }}
          >
            <label className="visually-hidden" htmlFor="address">
              Address
            </label>
            <input
              id="address"
              ref={addressInput}
              className={`address mono state-${state}`}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setDirty(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setDraft(shownAddress);
                  setDirty(false);
                }
              }}
              placeholder={current?.kind === "search" ? "Search results" : "Type an address, like tidepool.zz"}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              disabled={!personId}
            />
            <button type="submit" className="go" aria-label="Go" title="Go" disabled={!personId || busy || !draft.trim()}>
              <ArrowRight size={16} />
            </button>
          </form>

          <form
            className="search-form"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim()) void browser.search(query);
            }}
          >
            <label className="visually-hidden" htmlFor="search">
              Search every page
            </label>
            <span className="search-icon">
              <SearchIcon />
            </span>
            <input
              id="search"
              className="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              disabled={!personId}
            />
          </form>

          <div className="chrome-actions">
            <button type="button" className={`btn${historyOpen ? " btn-on" : ""}`} onClick={() => setHistoryOpen((o) => !o)} aria-pressed={historyOpen}>
              History
            </button>
            <button type="button" className="btn" onClick={() => setPublish({ open: true, address: "" })}>
              Publish
            </button>
            <label className="picker">
              <span>Browsing as</span>
              <select value={personId ?? ""} onChange={(e) => setPersonId(e.target.value)} disabled={people.length === 0}>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="status-row" aria-live="polite">
          <span className={`state state-${state}`}>
            <span className="state-dot" aria-hidden />
            {current?.kind === "search" && state === "shown" ? "Search results" : STATE_LABEL[state]}
          </span>
          {current?.kind === "page" && current.page && (
            <span className="status-meta">
              Revision {current.page.rev} by {authorName(current.page.authorId)}
              {current.priorVisits > 0 && ` · visited ${current.priorVisits} ${current.priorVisits === 1 ? "time" : "times"} before`}
            </span>
          )}
          {current?.kind === "nowhere" && current.priorVisits > 0 && (
            <span className="status-meta">
              Tried {current.priorVisits} {current.priorVisits === 1 ? "time" : "times"} before
            </span>
          )}
          {session && session.length > 0 && (
            <span className="status-position" title={`Stop ${session.index + 1} of ${session.length} in this trail`}>
              <Trail index={session.index} length={session.length} />
              <span className="status-count">
                {session.index + 1} of {session.length}
              </span>
            </span>
          )}
        </div>
        {busy && <div className="progress" role="progressbar" aria-label="Loading" />}
      </header>

      {(browser.notice || browser.error || peopleError) && (
        <div className={`banner${browser.error || peopleError ? " banner-error" : ""}`} role="status">
          <span>{browser.error ?? peopleError ?? browser.notice}</span>
          <button type="button" className="btn btn-quiet" onClick={browser.dismiss}>
            Dismiss
          </button>
        </div>
      )}

      <div className="stage">
        <main className="viewport">
          {!personId || !browser.loaded ? (
            <div className="start">
              <p className="eyebrow">{peopleError ? "Cannot reach the server" : "Loading"}</p>
            </div>
          ) : !current ? (
            <StartView people={people} personId={personId} onOpen={(a) => go(a, "typed")} />
          ) : current.kind === "page" && current.page ? (
            <PageFrame
              key={current.id}
              title={current.title}
              html={current.page.html}
              css={current.page.css}
              scrollY={current.scrollY}
              onNavigate={(href) => go(href, "link")}
              onScroll={(y) => browser.reportScroll(current.id, y)}
            />
          ) : current.kind === "search" ? (
            <SearchResults
              key={current.id}
              query={current.query ?? ""}
              results={current.results ?? []}
              scrollY={current.scrollY}
              onOpen={(a) => go(a, "search")}
              onScroll={(y) => browser.reportScroll(current.id, y)}
            />
          ) : (
            <NowhereView
              key={current.id}
              address={current.address}
              onPublishHere={(address) => setPublish({ open: true, address })}
            />
          )}
        </main>

        {personId && (
          <HistoryPanel
            personId={personId}
            personName={person?.name ?? personId}
            open={historyOpen}
            refreshKey={`${session?.rev ?? 0}:${session?.length ?? 0}`}
            currentAddress={shownAddress || null}
            onOpen={(a) => go(a, "history")}
            onClose={() => setHistoryOpen(false)}
          />
        )}
      </div>

      {personId && (
        <PublishDialog
          open={publish.open}
          people={people}
          defaultAuthorId={personId}
          initialAddress={publish.address}
          onClose={() => setPublish((p) => ({ ...p, open: false }))}
          onVisit={(a) => go(a, "typed")}
          onPublished={refreshPeople}
        />
      )}
    </div>
  );
}

