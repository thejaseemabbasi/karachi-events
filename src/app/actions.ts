"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { auth, signIn, signOut } from "@/auth";
import { prisma } from "@/lib/db";
import { saveSettings, toList, type AppSettings, type Frequency } from "@/lib/settings";
import { createRun, executeRun, SyncBusyError } from "@/lib/sync/run";
import { PUBLIC_COOLDOWN_MIN } from "@/lib/schedule";

const COOLDOWN_MS = 30 * 60_000;

async function requireUser() {
  const s = await auth();
  if (!s?.user?.id) redirect("/login?next=/sync");
  return s.user;
}

async function requireAdmin() {
  const u = await requireUser();
  if (u.role !== "admin") redirect("/sync?error=admin");
  return u;
}

async function startRun(kind: "manual" | "url", url?: string) {
  const user = (await auth())?.user;
  if (!user?.id) {
    // anyone can sync; visitors without an account share a short cooldown so the paid search/AI keys can't be hammered
    const since = new Date(Date.now() - PUBLIC_COOLDOWN_MIN * 60_000);
    const recent = await prisma.syncRun.findFirst({
      where: { trigger: { in: ["manual", "url"] }, OR: [{ finishedAt: { gte: since } }, { startedAt: { gte: since } }] },
    });
    if (recent) redirect("/sync?error=recent");
  } else if (user.role !== "admin") {
    const recent = await prisma.syncRun.findFirst({
      where: { triggeredById: user.id, startedAt: { gte: new Date(Date.now() - COOLDOWN_MS) } },
    });
    if (recent) redirect("/sync?error=cooldown");
  }
  let runId: string;
  try {
    runId = (await createRun(kind, user?.id ?? null)).id;
  } catch (e) {
    if (e instanceof SyncBusyError) redirect("/sync?error=busy");
    throw e;
  }
  // keep working after the response is sent; the Sync page polls for progress
  after(() => executeRun({ runId, trigger: kind, userId: user?.id ?? null, url }).then(() => undefined));
  redirect(`/sync?run=${runId}`);
}

export async function syncNowAction() {
  await startRun("manual");
}

export async function scanUrlAction(form: FormData) {
  const url = String(form.get("url") ?? "").trim();
  if (!/^https?:\/\/\S+$/i.test(url)) redirect("/sync?error=url");
  await startRun("url", url);
}

export async function consentAction(form: FormData) {
  const user = await requireUser();
  await prisma.user.update({ where: { id: user.id }, data: { allowScheduledSync: form.get("allow") === "on" } });
  revalidatePath("/sync");
  redirect("/sync?saved=1");
}

export async function disconnectAction(form: FormData) {
  const user = await requireUser();
  const provider = String(form.get("provider") ?? "");
  const count = await prisma.account.count({ where: { userId: user.id } });
  if (count <= 1) redirect("/sync?error=lastaccount");
  await prisma.account.deleteMany({ where: { userId: user.id, provider } });
  redirect("/sync?saved=1");
}

export async function saveSettingsAction(form: FormData) {
  await requireAdmin();
  const freq = String(form.get("scheduleFrequency")) as Frequency;
  const patch: Partial<AppSettings> = {
    scheduleFrequency: (["off", "daily", "alternate", "weekly"] as const).includes(freq) ? freq : "weekly",
    lookaheadDays: Math.min(365, Math.max(7, Number(form.get("lookaheadDays")) || 60)),
    lookbackDays: Math.min(30, Math.max(0, Number(form.get("lookbackDays")) || 1)),
    xQuery: String(form.get("xQuery") ?? "").trim().slice(0, 512),
  };
  for (const k of ["searchQueries", "listingUrls", "watchedUrls", "facebookPages", "instagramHashtags"] as const) {
    patch[k] = toList(String(form.get(k) ?? ""), k);
  }
  await saveSettings(patch);
  revalidatePath("/settings");
  redirect("/settings?saved=1");
}

export async function setEventHiddenAction(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id"));
  await prisma.event.update({ where: { id }, data: { hidden: form.get("hidden") === "1" } });
  revalidatePath("/");
  redirect(`/events/${id}`);
}

export async function setRoleAction(form: FormData) {
  const me = await requireAdmin();
  const id = String(form.get("id"));
  if (id === me.id) redirect("/settings?error=self");
  await prisma.user.update({ where: { id }, data: { role: form.get("role") === "admin" ? "admin" : "user" } });
  redirect("/settings?saved=1#people");
}

export async function signInAction(form: FormData) {
  const provider = String(form.get("provider"));
  const next = String(form.get("next") || "/");
  await signIn(provider, { redirectTo: next.startsWith("/") ? next : "/" });
}

export async function signOutAction() {
  await signOut({ redirectTo: "/" });
}
