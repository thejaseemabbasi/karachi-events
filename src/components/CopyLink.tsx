"use client";
import { useState } from "react";

export function CopyLink({ path }: { path: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(new URL(path, window.location.origin).toString());
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        } catch {
          window.prompt("Copy this link", new URL(path, window.location.origin).toString());
        }
      }}
    >
      {done ? "Link copied" : "Copy link"}
    </button>
  );
}
