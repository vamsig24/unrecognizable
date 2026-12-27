import { Check, Copy, ExternalLink } from "lucide-react";
import { useState, type ReactNode } from "react";
import { APP_NAME } from "../app-name";
import { isClientId } from "../sync/google-auth";
import { Button, Field } from "./kit";
import { useSync } from "./sync";

export const TESTERS_URL = "https://console.cloud.google.com/auth/audience";

export const Out = ({ href, children }: { href: string; children: string }) => (
  <a className="inline-flex items-center gap-1 font-medium text-accent underline underline-offset-2" href={href} target="_blank" rel="noreferrer">
    {children}
    <ExternalLink size={14} aria-hidden />
  </a>
);

/** Text to type into Google's form, with a button to copy it. */
const CopyText = ({ text }: { text: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <span className="inline-flex max-w-full items-center rounded-md bg-sunken align-middle">
      <code className="clamp-anywhere px-2 py-1 select-all">{text}</code>
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-accent"
        aria-label={copied ? `Copied ${text}` : `Copy ${text}`}
        onClick={() => {
          void navigator.clipboard?.writeText(text).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          });
        }}
      >
        {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
        {copied ? "Copied" : "Copy"}
      </button>
    </span>
  );
};

const Step = ({ n, title, children }: { n: number; title: string; children: ReactNode }) => (
  <li className="flex gap-3">
    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent" aria-hidden>
      {n}
    </span>
    <div className="min-w-0 flex-1">
      <h3 className="pt-0.5 font-semibold">{title}</h3>
      <ul className="mt-1.5 list-disc space-y-1.5 pl-4 marker:text-muted">{children}</ul>
    </div>
  </li>
);

/** One-time setup. Google requires each copy of an app to have its own ID for sign-in. */
export const GoogleSetup = ({ onSaved }: { onSaved?: () => void }) => {
  const { saveClientId, clientId } = useSync();
  const [value, setValue] = useState(clientId);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-5">
      <p>
        Google only lets registered apps show a sign-in button, so you register this one in your own Google account. You do
        it once. It's free, and you can ignore anything about billing or a free trial.
      </p>
      <ol className="space-y-5">
        <Step n={1} title="Create a project">
          <li>
            Open <Out href="https://console.cloud.google.com/projectcreate">New project</Out>, type any name and choose{" "}
            <strong>Create</strong>.
          </li>
          <li>Check that the new project's name shows at the top of the Google page. Keep it selected for every step below.</li>
        </Step>
        <Step n={2} title="Turn on Sheets and Drive">
          <li>
            Open <Out href="https://console.cloud.google.com/apis/library/sheets.googleapis.com">Google Sheets API</Out> and
            choose <strong>Enable</strong>.
          </li>
          <li>
            Open <Out href="https://console.cloud.google.com/apis/library/drive.googleapis.com">Google Drive API</Out> and
            choose <strong>Enable</strong>.
          </li>
        </Step>
        <Step n={3} title="Name the app">
          <li>
            Open <Out href="https://console.cloud.google.com/auth/overview">Google Auth Platform</Out> and choose{" "}
            <strong>Get started</strong>.
          </li>
          <li>
            App name: <CopyText text={APP_NAME} />
          </li>
          <li>User support email and contact email: your own.</li>
          <li>
            Audience: <strong>External</strong>.
          </li>
          <li>
            Agree to Google's policy, then choose <strong>Create</strong>.
          </li>
        </Step>
        <Step n={4} title="Give yourself access">
          <li>
            Open <Out href={TESTERS_URL}>Audience</Out>. Under <strong>Test users</strong>, choose <strong>Add users</strong>.
          </li>
          <li>Enter the Google address you'll sign in with here, then save. If you skip this, Google says “Access blocked”.</li>
        </Step>
        <Step n={5} title="Create the client ID">
          <li>
            Open <Out href="https://console.cloud.google.com/auth/clients">Clients</Out> and choose{" "}
            <strong>Create client</strong>.
          </li>
          <li>
            Application type: <strong>Web application</strong>.
          </li>
          <li>
            Under <strong>Authorized JavaScript origins</strong>, choose <strong>Add URI</strong> and paste{" "}
            <CopyText text={window.location.origin} />
          </li>
          <li>
            Leave the redirect URIs empty and choose <strong>Create</strong>.
          </li>
        </Step>
        <Step n={6} title="Paste the client ID here">
          <li>
            Copy the <strong>Client ID</strong>, which ends in .apps.googleusercontent.com. You don't need the client secret.
          </li>
        </Step>
      </ol>
      <form
        className="space-y-3 pl-10"
        onSubmit={(e) => {
          e.preventDefault();
          if (!isClientId(value)) {
            setError("That doesn't look like a client ID. It ends in .apps.googleusercontent.com.");
            return;
          }
          setError(null);
          void saveClientId(value).then(onSaved);
        }}
      >
        <Field label="Client ID">
          <input
            className="field"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="1234-abc.apps.googleusercontent.com"
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        {error && (
          <p role="alert" className="text-critical">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary">
          Save client ID
        </Button>
      </form>
    </div>
  );
};
