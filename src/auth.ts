import NextAuth, { type NextAuthConfig } from "next-auth";
import type { Provider } from "next-auth/providers";
import Facebook from "next-auth/providers/facebook";
import Twitter from "next-auth/providers/twitter";
import LinkedIn from "next-auth/providers/linkedin";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/db";

const has = (id?: string, secret?: string) => Boolean(id && secret);

/**
 * Instagram API with Instagram Login (business and creator accounts).
 * Personal Instagram accounts cannot log in to third-party sites since Meta retired the Basic Display API.
 */
function Instagram(): Provider {
  return {
    id: "instagram",
    name: "Instagram",
    type: "oauth",
    clientId: process.env.AUTH_INSTAGRAM_ID,
    clientSecret: process.env.AUTH_INSTAGRAM_SECRET,
    authorization: {
      url: "https://www.instagram.com/oauth/authorize",
      params: { scope: process.env.AUTH_INSTAGRAM_SCOPES ?? "instagram_business_basic" },
    },
    token: {
      url: "https://api.instagram.com/oauth/access_token",
      // Instagram omits token_type, which the OAuth library requires
      async conform(response: Response) {
        try {
          const body = await response.clone().json();
          if (body && !body.token_type) {
            return new Response(JSON.stringify({ ...body, token_type: "bearer" }), {
              status: response.status,
              headers: { "content-type": "application/json" },
            });
          }
        } catch {
          /* fall through */
        }
        return response;
      },
    },
    client: { token_endpoint_auth_method: "client_secret_post" },
    userinfo: {
      url: "https://graph.instagram.com/me?fields=user_id,username,name,profile_picture_url",
      async request({ tokens }: { tokens: { access_token?: string } }) {
        const r = await fetch(
          `https://graph.instagram.com/me?fields=user_id,username,name,profile_picture_url&access_token=${tokens.access_token}`,
        );
        return r.json();
      },
    },
    profile(p: { user_id?: string; id?: string; username?: string; name?: string; profile_picture_url?: string }) {
      return { id: String(p.user_id ?? p.id), name: p.name || p.username || "Instagram user", email: null, image: p.profile_picture_url ?? null };
    },
    style: { brandColor: "#d6249f" },
  } as Provider;
}

export const providers: Provider[] = [];
if (has(process.env.AUTH_FACEBOOK_ID, process.env.AUTH_FACEBOOK_SECRET))
  providers.push(
    Facebook({
      allowDangerousEmailAccountLinking: true,
      authorization: {
        url: "https://www.facebook.com/v21.0/dialog/oauth",
        // Extra scopes (pages_show_list, pages_read_engagement, instagram_basic) need Meta App Review; see README
        params: { scope: process.env.AUTH_FACEBOOK_SCOPES ?? "public_profile email" },
      },
    }),
  );
if (has(process.env.AUTH_TWITTER_ID, process.env.AUTH_TWITTER_SECRET)) providers.push(Twitter({}));
if (has(process.env.AUTH_LINKEDIN_ID, process.env.AUTH_LINKEDIN_SECRET))
  providers.push(LinkedIn({ allowDangerousEmailAccountLinking: true }));
if (has(process.env.AUTH_INSTAGRAM_ID, process.env.AUTH_INSTAGRAM_SECRET)) providers.push(Instagram());

/** For the login page: which buttons to show. */
export const enabledProviders = providers.map((p) => {
  const cfg = (typeof p === "function" ? p() : p) as { id: string; name: string };
  return { id: cfg.id, name: cfg.id === "twitter" ? "X" : cfg.name };
});

/** Swap a short-lived Facebook user token for a ~60-day token so scheduled syncs keep working. */
async function extendFacebookToken(providerAccountId: string, token?: string | null) {
  const id = process.env.AUTH_FACEBOOK_ID, secret = process.env.AUTH_FACEBOOK_SECRET;
  if (!token || !id || !secret) return;
  try {
    const u = new URL("https://graph.facebook.com/v21.0/oauth/access_token");
    u.search = new URLSearchParams({ grant_type: "fb_exchange_token", client_id: id, client_secret: secret, fb_exchange_token: token }).toString();
    const r = await fetch(u);
    if (!r.ok) return;
    const j = (await r.json()) as { access_token?: string; expires_in?: number };
    if (!j.access_token) return;
    await prisma.account.updateMany({
      where: { provider: "facebook", providerAccountId },
      data: { access_token: j.access_token, expires_at: j.expires_in ? Math.floor(Date.now() / 1000) + j.expires_in : null },
    });
  } catch {
    /* keep the short-lived token */
  }
}

const config: NextAuthConfig = {
  adapter: PrismaAdapter(prisma),
  providers,
  session: { strategy: "database" },
  trustHost: true,
  pages: { signIn: "/login" },
  callbacks: {
    async session({ session, user }) {
      const u = user as typeof user & { role?: string; allowScheduledSync?: boolean };
      session.user.id = u.id;
      session.user.role = u.role ?? "user";
      session.user.allowScheduledSync = Boolean(u.allowScheduledSync);
      return session;
    },
  },
  events: {
    async createUser({ user }) {
      const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
      const anyAdmin = await prisma.user.count({ where: { role: "admin" } });
      if (!anyAdmin || (user.email && admins.includes(user.email.toLowerCase()))) {
        await prisma.user.update({ where: { id: user.id! }, data: { role: "admin" } });
      }
    },
    async signIn({ account }) {
      if (account?.provider === "facebook") await extendFacebookToken(account.providerAccountId, account.access_token);
    },
    async linkAccount({ account }) {
      if (account.provider === "facebook") await extendFacebookToken(account.providerAccountId, account.access_token);
    },
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth(config);
