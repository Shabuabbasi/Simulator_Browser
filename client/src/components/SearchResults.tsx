"use client";

import { useLayoutEffect, useRef } from "react";
import { highlight } from "@/lib/highlight";
import type { SearchResult } from "@/lib/types";

interface Props {
  query: string;
  results: SearchResult[];
  scrollY: number;
  onOpen: (address: string) => void;
  onScroll: (y: number) => void;
}

function Marked({ text, query }: { text: string; query: string }) {
  // Segments are rendered as React text nodes, so page text can never become markup.
  return (
    <>
      {highlight(text, query).map((segment, i) =>
        segment.match ? <mark key={i}>{segment.text}</mark> : <span key={i}>{segment.text}</span>,
      )}
    </>
  );
}

/** Frozen results of a search, shown exactly as they were when the search ran. */
export function SearchResults({ query, results, scrollY, onOpen, onScroll }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const initial = useRef(scrollY);
  const lastReport = useRef(0);

  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = initial.current;
  }, []);

  return (
    <div
      className="results"
      ref={box}
      onScroll={(e) => {
        const now = Date.now();
        if (now - lastReport.current < 120) return;
        lastReport.current = now;
        onScroll(Math.round(e.currentTarget.scrollTop));
      }}
    >
      <div className="results-inner">
        <p className="eyebrow">Search</p>
        <h1 className="results-title">
          {results.length === 0 ? "No pages mention" : `${results.length} ${results.length === 1 ? "page" : "pages"} for`}{" "}
          <span className="results-query">{query}</span>
        </h1>
        <ol className="result-list">
          {results.map((r) => (
            <li key={r.pageId} className="result">
              <button type="button" className="result-title" onClick={() => onOpen(r.address)}>
                {r.title}
              </button>
              <div className="result-address">{r.address}</div>
              <p className="result-snippet">
                <Marked text={r.snippet} query={query} />
              </p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
