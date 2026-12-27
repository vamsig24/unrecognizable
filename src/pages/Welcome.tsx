import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { APP_NAME } from "../app-name";
import { GoogleSetup, Out, TESTERS_URL } from "../ui/GoogleSetup";
import { Button } from "../ui/kit";
import { useSync } from "../ui/sync";

/** First run: asks to sign in, so an existing sheet is loaded before anything is added. */
export const Welcome = ({ onDone }: { onDone: () => void }) => {
  const s = useSync();
  const [editing, setEditing] = useState(false);
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center px-5 py-12">
      <svg viewBox="0 0 320 48" className="mb-8 w-64" aria-hidden>
        <path d="M8 36 C 70 36, 70 14, 130 18 S 220 40, 306 12" fill="none" stroke="var(--track)" strokeWidth="5" strokeLinecap="round" />
        <path d="M8 36 C 70 36, 70 14, 130 18 C 150 19, 165 23, 184 26" fill="none" stroke="var(--accent)" strokeWidth="5" strokeLinecap="round" />
        <circle cx="8" cy="36" r="7" fill="var(--accent)" />
        <circle cx="130" cy="18" r="7" fill="var(--accent)" />
        <circle cx="306" cy="12" r="7" fill="var(--page)" stroke="var(--today)" strokeWidth="4" />
      </svg>
      <h1 className="text-3xl font-semibold tracking-tight">Turn big goals into today's to-do list</h1>
      <p className="mt-2 text-lg text-muted">
        {APP_NAME} keeps your goals in a Google Sheet in your own Drive. It can only open files it creates, and nothing
        goes to any other server.
      </p>
      <div className="mt-8">
        {s.clientId && !editing ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" className="min-h-12 px-5 text-base" disabled={s.busy} onClick={() => void s.sync().then((r) => r && onDone())}>
                {s.busy && <LoaderCircle size={18} className="animate-spin" aria-hidden />}
                {s.busy ? "Signing in…" : "Sign in with Google"}
              </Button>
              <Button variant="ghost" className="min-h-12" onClick={onDone}>
                Use on this device only
              </Button>
              {s.error && (
                <p role="alert" className="w-full text-critical">
                  {s.error}
                </p>
              )}
            </div>
            {!s.builtIn && (
              <div className="card mt-6 p-5">
                <h2 className="mb-2 font-semibold">What Google will show you</h2>
                <ul className="list-disc space-y-1.5 pl-4 marker:text-muted">
                  <li>
                    <strong>“Google hasn't verified this app”</strong> is normal, because you registered it yourself. Choose{" "}
                    <strong>Continue</strong>, then allow access to Drive files.
                  </li>
                  <li>
                    <strong>“Access blocked”</strong> means your address isn't on the tester list. Add it under{" "}
                    <Out href={TESTERS_URL}>Test users</Out>, then try again.
                  </li>
                  <li>
                    <strong>“origin_mismatch”</strong> means the address in step 5 isn't exactly {window.location.origin}.
                  </li>
                </ul>
                <Button variant="ghost" className="mt-2 -ml-3" onClick={() => setEditing(true)}>
                  Back to the setup steps
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="card mb-4 flex flex-wrap items-center justify-between gap-3 p-5">
              <div className="min-w-0 flex-1 basis-64">
                <h2 className="font-semibold">Start without Google</h2>
                <p className="text-muted">Your goals stay in this browser. You can connect Google later and keep them.</p>
              </div>
              <Button onClick={onDone}>Skip for now</Button>
            </div>
            <div className="card p-5">
              <h2 className="mb-2 text-lg font-semibold">Set up Google sign-in</h2>
              <GoogleSetup onSaved={() => setEditing(false)} />
            </div>
          </>
        )}
      </div>
    </main>
  );
};
