"use client";

import { useEffect, useMemo, useRef } from "react";
import { parseBridgeMessage } from "@/lib/bridge";
import { buildFrameDocument, FRAME_SANDBOX, makeNonce } from "@/lib/frameDocument";

interface Props {
  title: string;
  html: string;
  css: string;
  /** Where to scroll to once loaded. Read once: the parent re-keys this component per entry. */
  scrollY?: number;
  interactive?: boolean;
  onNavigate?: (href: string) => void;
  onScroll?: (y: number) => void;
}

/**
 * The only place author markup is ever rendered: a sandboxed iframe whose
 * document carries its own CSP. We listen for messages only from this frame's
 * own window and only accept the exact shapes in `parseBridgeMessage`.
 */
export function PageFrame({ title, html, css, scrollY = 0, interactive = true, onNavigate, onScroll }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const initialScroll = useRef(scrollY);
  const nonce = useMemo(makeNonce, []);
  const srcDoc = useMemo(
    () => buildFrameDocument({ html, css, nonce, scrollY: initialScroll.current, interactive }),
    [html, css, nonce, interactive],
  );

  const handlers = useRef({ onNavigate, onScroll });
  useEffect(() => {
    handlers.current = { onNavigate, onScroll };
  });

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow) return;
      if (event.origin !== "null") return; // sandboxed frames have an opaque origin
      const message = parseBridgeMessage(event.data);
      if (!message) return;
      if (message.type === "navigate") handlers.current.onNavigate?.(message.href);
      else if (message.type === "scroll") handlers.current.onScroll?.(message.y);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <iframe
      ref={frame}
      className="page-frame"
      title={title}
      sandbox={FRAME_SANDBOX}
      srcDoc={srcDoc}
      referrerPolicy="no-referrer"
      allow=""
    />
  );
}
