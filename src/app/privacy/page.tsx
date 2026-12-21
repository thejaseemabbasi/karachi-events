export const metadata = { title: "Privacy and data deletion · Karachi Events" };

export default function Privacy() {
  return (
    <main className="wrap" style={{ maxWidth: 760, paddingBottom: 48 }}>
      <h1 className="plain">Privacy and data deletion</h1>
      <p>Karachi Events lists public events in Karachi. Anyone can browse without an account.</p>
      <h2>What we store when you sign in</h2>
      <p>
        Your name, profile picture and email (when the platform shares it), and the access token the platform issues. Tokens are used only to
        run event searches you start, or scheduled searches if you tick the consent box on the Sync page. We never post, message or read
        private content.
      </p>
      <h2>What a sync reads</h2>
      <p>
        Public web pages that allow automated reading (we follow robots.txt), event listing platforms, and the official APIs of X, Facebook and
        Instagram within the permissions you granted. Login-protected pages are never scraped.
      </p>
      <h2>Deleting your data</h2>
      <p>
        Disconnect any account on the Sync page. To delete your account and all tokens, email the site owner from the address on your
        profile, or remove the app from your Facebook, Instagram, X or LinkedIn settings; tokens stop working immediately and are deleted at
        the next sync.
      </p>
    </main>
  );
}
