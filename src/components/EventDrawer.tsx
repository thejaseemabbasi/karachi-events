"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { EventDetailView } from "@/lib/events";
import { EventDetail } from "./EventDetail";

/**
 * Clicking any event link marked data-event opens its details in a side panel instead of leaving the calendar.
 * Ctrl/Cmd-click or middle-click still opens the full page in a new tab.
 */
export function EventDrawer() {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<{ id: string; data?: EventDetailView; error?: boolean } | null>(null);

  const open = useCallback(async (id: string) => {
    setState({ id });
    if (!ref.current?.open) ref.current?.showModal();
    try {
      const r = await fetch(`/api/events/${encodeURIComponent(id)}`);
      if (!r.ok) throw new Error(String(r.status));
      const data = (await r.json()) as EventDetailView;
      setState((s) => (s?.id === id ? { id, data } : s));
    } catch {
      setState((s) => (s?.id === id ? { id, error: true } : s));
    }
  }, []);

  useEffect(() => {
    const onClick = (ev: MouseEvent) => {
      if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      const a = (ev.target as HTMLElement).closest<HTMLAnchorElement>("a[data-event]");
      if (!a) return;
      // capture phase: runs before Next's <Link> handler, which would navigate away
      ev.preventDefault();
      ev.stopPropagation();
      open(a.dataset.event!);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="drawer"
      aria-label="Event details"
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close(); // click on the backdrop
      }}
      onClose={() => setState(null)}
    >
      <div className="drawer-bar">
        {state && <a className="go" href={`/events/${state.id}`}>Open full page</a>}
        <button type="button" className="btn small" onClick={() => ref.current?.close()} aria-label="Close">Close ✕</button>
      </div>
      <div className="drawer-body">
        {state?.data ? (
          <EventDetail e={state.data} headingLevel={2} />
        ) : state?.error ? (
          <p className="empty">Couldn't load this event. <a className="go" href={`/events/${state.id}`}>Open its page</a></p>
        ) : (
          <p className="empty">Loading…</p>
        )}
      </div>
    </dialog>
  );
}
