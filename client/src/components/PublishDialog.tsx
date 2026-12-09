"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Person, PreviewResult, PublishResult } from "@/lib/types";
import { PageFrame } from "./PageFrame";

interface Props {
  open: boolean;
  people: Person[];
  defaultAuthorId: string;
  initialAddress: string;
  onClose: () => void;
  onVisit: (address: string) => void;
  onPublished: () => void;
}

const EXAMPLE = `<title>Driftwood</title>
<h1>Driftwood</h1>
<p>Notes on what the tide leaves behind. Start at <a href="saltmere.zz">the directory</a>.</p>`;

export function PublishDialog({ open, people, defaultAuthorId, initialAddress, onClose, onVisit, onPublished }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [authorId, setAuthorId] = useState(defaultAuthorId);
  const [address, setAddress] = useState(initialAddress);
  const [title, setTitle] = useState("");
  const [html, setHtml] = useState("");
  const [busy, setBusy] = useState<"preview" | "publish" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [done, setDone] = useState<PublishResult | null>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      setAuthorId(defaultAuthorId);
      setAddress(initialAddress);
      setError(null);
      setPreview(null);
      setDone(null);
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open, defaultAuthorId, initialAddress]);

  async function run(kind: "preview" | "publish") {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "preview") {
        setPreview(await api.preview({ address, title: title || undefined, html }));
      } else {
        const result = await api.publish({ address, title: title || undefined, html, authorId });
        setDone(result);
        setPreview(null);
        onPublished();
      }
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  return (
    <dialog ref={dialog} className="dialog" onClose={onClose} onCancel={onClose}>
      <form
        method="dialog"
        className="publish"
        onSubmit={(e) => {
          e.preventDefault();
          void run("publish");
        }}
      >
        <header className="dialog-head">
          <h2>Publish a page</h2>
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Close
          </button>
        </header>

        {done ? (
          <div className="publish-done">
            <p>
              Published <strong>{done.address}</strong> as revision {done.rev}
              {done.created ? "" : " (the earlier revisions are kept)"}.
            </p>
            <div className="dialog-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  onVisit(done.address);
                  onClose();
                }}
              >
                Go to {done.address}
              </button>
              <button type="button" className="btn" onClick={() => setDone(null)}>
                Edit it again
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="field-row">
              <label className="field">
                <span>Publish as</span>
                <select value={authorId} onChange={(e) => setAuthorId(e.target.value)}>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field field-grow">
                <span>Address</span>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="driftwood.zz"
                  spellCheck={false}
                  autoCapitalize="off"
                  autoComplete="off"
                  className="mono"
                />
              </label>
            </div>
            <label className="field">
              <span>
                Title <em>optional, otherwise taken from the page</em>
              </span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
            </label>
            <label className="field">
              <span>
                Your HTML{" "}
                <button type="button" className="link" onClick={() => setHtml(EXAMPLE)}>
                  insert an example
                </button>
              </span>
              <textarea
                value={html}
                onChange={(e) => setHtml(e.target.value)}
                rows={10}
                spellCheck={false}
                className="mono"
                placeholder="<h1>Hello</h1>"
              />
            </label>
            <p className="hint">
              Scripts, forms, frames, images and anything that loads from elsewhere are removed. Text, headings, lists,
              tables, links and CSS stay. Link to other pages by address, like <code>href=&quot;tidepool.zz&quot;</code>.
            </p>

            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}

            {preview && (
              <div className="preview">
                <p className="preview-label">
                  What visitors will see at <span className="mono">{preview.address || "…"}</span>: {preview.title}
                </p>
                <div className="preview-frame">
                  <PageFrame title="Preview" html={preview.html} css={preview.css} interactive={false} />
                </div>
              </div>
            )}

            <div className="dialog-actions">
              <button type="button" className="btn" disabled={busy !== null || !html.trim()} onClick={() => void run("preview")}>
                {busy === "preview" ? "Checking…" : "Preview"}
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy !== null || !html.trim() || !address.trim()}>
                {busy === "publish" ? "Publishing…" : "Publish"}
              </button>
            </div>
          </>
        )}
      </form>
    </dialog>
  );
}
