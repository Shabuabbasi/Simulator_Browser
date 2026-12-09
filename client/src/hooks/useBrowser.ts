"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { SessionView, Via } from "@/lib/types";

const SCROLL_SAVE_DELAY_MS = 400;

/**
 * Drives the browser for one person. The back/forward stack lives on the
 * server; this hook only holds the latest view of it, serialises actions so
 * two clicks cannot race, and makes sure the scroll position of the page being
 * left is saved before anything moves.
 */
export function useBrowser(personId: string | null) {
  const [session, setSession] = useState<SessionView | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sessionRef = useRef<SessionView | null>(null);
  const busyRef = useRef(false);
  const scroll = useRef<{ entryId: string; y: number; saved: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const apply = useCallback((next: SessionView) => {
    sessionRef.current = next;
    setSession(next);
    scroll.current = next.current
      ? { entryId: next.current.id, y: next.current.scrollY, saved: next.current.scrollY }
      : null;
  }, []);

  const flushScroll = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const s = scroll.current;
    if (!s || !personId || s.y === s.saved) return;
    s.saved = s.y;
    try {
      await api.saveScroll(personId, s.entryId, s.y);
    } catch {
      /* losing a scroll position is not worth blocking navigation */
    }
  }, [personId]);

  const reportScroll = useCallback(
    (entryId: string, y: number) => {
      const s = scroll.current;
      if (!s || s.entryId !== entryId) return;
      s.y = y;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flushScroll(), SCROLL_SAVE_DELAY_MS);
    },
    [flushScroll],
  );

  // Load (or reload) when the person changes.
  useEffect(() => {
    sessionRef.current = null;
    scroll.current = null;
    setSession(null);
    setLoaded(false);
    setError(null);
    setNotice(null);
    if (!personId) return;
    let cancelled = false;
    api
      .session(personId)
      .then((s) => {
        if (cancelled) return;
        apply(s);
        setLoaded(true);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Could not load the browser");
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [personId, apply]);

  // If another window for the same person moved on, pick that up when we regain focus.
  useEffect(() => {
    if (!personId) return;
    const onFocus = async () => {
      if (busyRef.current) return;
      try {
        const latest = await api.session(personId);
        if (!busyRef.current && latest.rev !== sessionRef.current?.rev) apply(latest);
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [personId, apply]);

  // Best-effort save when the tab is closed or hidden.
  useEffect(() => {
    if (!personId) return;
    const onHide = () => {
      const s = scroll.current;
      if (s && s.y !== s.saved) {
        s.saved = s.y;
        void api.saveScroll(personId, s.entryId, s.y, true).catch(() => undefined);
      }
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [personId]);

  const act = useCallback(
    async (action: (rev: number | undefined) => Promise<SessionView>) => {
      if (!personId || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setNotice(null);
      setError(null);
      try {
        await flushScroll();
        apply(await action(sessionRef.current?.rev));
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          setNotice(e.message);
          try {
            apply(await api.session(personId));
          } catch {
            /* keep what we have */
          }
        } else {
          setError(e instanceof Error ? e.message : "Something went wrong");
        }
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [personId, apply, flushScroll],
  );

  return {
    session,
    loaded,
    busy,
    notice,
    error,
    dismiss: () => {
      setNotice(null);
      setError(null);
    },
    navigate: (address: string, via: Via) => act((rev) => api.navigate(personId!, address, via, rev)),
    search: (q: string) => act((rev) => api.search(personId!, q, rev)),
    back: () => act((rev) => api.back(personId!, rev)),
    forward: () => act((rev) => api.forward(personId!, rev)),
    reportScroll,
  };
}
