import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { auth } from "@/auth";
import { signOutAction } from "./actions";
import { EventDrawer } from "@/components/EventDrawer";
import "./globals.css";

export const metadata: Metadata = {
  title: "Karachi Events",
  description: "Every event in Karachi: concerts, seminars, religious gatherings, rallies, expos and more, in day, week and month views.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const user = session?.user;
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;800&display=swap" />
        <style>{`:root{--font:Figtree}`}</style>
      </head>
      <body>
        <div className="top">
          <div className="wrap">
            <Link href="/" className="brand"><i aria-hidden>K</i>Karachi Events</Link>
            <nav className="nav" aria-label="Main">
              <Link href="/">Calendar</Link>
              <Link href="/sync">Sync</Link>
              {user?.role === "admin" && <Link href="/settings">Settings</Link>}
              {user ? (
                <form action={signOutAction}>
                  <button type="submit" title={user.name ?? ""}>
                    {user.image ? <img className="avatar" src={user.image} alt="" /> : null} Sign out
                  </button>
                </form>
              ) : (
                <Link href="/login">Sign in</Link>
              )}
            </nav>
          </div>
        </div>
        {children}
        <EventDrawer />
        <footer className="foot">
          <div className="wrap">
            Events are gathered from public websites, ticket platforms, newspapers and the social accounts people choose to connect. Times and
            prices come from each source; confirm with the organiser before you go. <a href="/privacy">Privacy and data deletion</a> · Developers: <a href="/api/events">JSON feed</a>.
          </div>
        </footer>
      </body>
    </html>
  );
}
