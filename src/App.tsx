import { APP_NAME } from "./app-name";
import { CalendarDays, ChartColumn, CircleCheck, Ellipsis, Flag, ListTodo, Settings as Cog, Target } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { HashRouter, NavLink, Route, Routes, useLocation, useNavigate } from "react-router";
import { db, getMeta, setMeta } from "./data/db";
import { Analytics } from "./pages/Analytics";
import { GoalDetail } from "./pages/GoalDetail";
import { Goals } from "./pages/Goals";
import { Milestones } from "./pages/Milestones";
import { Settings } from "./pages/Settings";
import { Tasks } from "./pages/Tasks";
import { Today } from "./pages/Today";
import { Week } from "./pages/Week";
import { Welcome } from "./pages/Welcome";
import { DataProvider } from "./ui/data";
import { cx, Dialog, ToastProvider } from "./ui/kit";
import { SyncButton, SyncProvider, useSync } from "./ui/sync";

const NAV = [
  { to: "/", label: "Today", icon: CircleCheck },
  { to: "/goals", label: "Goals", icon: Target },
  { to: "/milestones", label: "Milestones", icon: Flag },
  { to: "/tasks", label: "Tasks", icon: ListTodo },
  { to: "/week", label: "Week", icon: CalendarDays },
  { to: "/analytics", label: "Analytics", icon: ChartColumn },
  { to: "/settings", label: "Settings", icon: Cog },
];
const PRIMARY = ["/", "/goals", "/tasks", "/week"];

const Logo = () => (
  <span className="flex items-center gap-2 text-lg font-semibold tracking-tight">
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
      <path d="M3 19 C 9 19, 8 8, 20 6" fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="4" cy="19" r="3" fill="var(--accent)" />
      <circle cx="19.5" cy="6" r="3" fill="var(--surface)" stroke="var(--today)" strokeWidth="2.4" />
    </svg>
    {APP_NAME}
  </span>
);

const Shell = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [more, setMore] = useState(false);
  useEffect(() => {
    window.scrollTo(0, 0);
    setMore(false);
  }, [pathname]);
  const setup = () => void navigate("/settings", { state: { setup: true } });
  return (
    <div className="md:grid md:min-h-dvh md:grid-cols-[216px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-surface p-3 md:flex">
        <div className="px-2 py-3">
          <Logo />
        </div>
        <nav aria-label="Main" className="flex-1 space-y-0.5">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                cx("flex min-h-10 items-center gap-3 rounded-lg px-3 font-medium transition", isActive ? "bg-accent-soft text-accent" : "text-muted hover:bg-sunken hover:text-ink")
              }
            >
              <Icon size={18} aria-hidden /> {label}
            </NavLink>
          ))}
        </nav>
        <SyncButton onSetup={setup} />
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b bg-surface px-4 py-2 md:hidden">
        <Logo />
        <SyncButton compact onSetup={setup} />
      </header>
      <main className="min-w-0 pb-20 md:pb-0">
        <Routes>
          <Route path="/" element={<Today />} />
          <Route path="/goals" element={<Goals />} />
          <Route path="/goals/:id" element={<GoalDetail />} />
          <Route path="/milestones" element={<Milestones />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/week" element={<Week />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Today />} />
        </Routes>
      </main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {NAV.filter((n) => PRIMARY.includes(n.to)).map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => cx("flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium", isActive ? "text-accent" : "text-muted")}>
            <Icon size={20} aria-hidden /> {label}
          </NavLink>
        ))}
        <button type="button" onClick={() => setMore(true)} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted">
          <Ellipsis size={20} aria-hidden /> More
        </button>
      </nav>
      {more && (
        <Dialog title="More" onClose={() => setMore(false)}>
          <nav aria-label="More" className="-m-2">
            {NAV.filter((n) => !PRIMARY.includes(n.to)).map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} onClick={() => setMore(false)} className="flex min-h-12 items-center gap-3 rounded-lg px-3 font-medium hover:bg-sunken">
                <Icon size={18} aria-hidden /> {label}
              </NavLink>
            ))}
          </nav>
        </Dialog>
      )}
    </div>
  );
};

const Gate = () => {
  const { ready } = useSync();
  const started = useLiveQuery(async () => Boolean(await getMeta(db, "started")) || (await db.goals.count()) > 0, []);
  if (!ready || started === undefined) return null;
  if (!started) return <Welcome onDone={() => void setMeta(db, "started", true)} />;
  return <Shell />;
};

export const App = () => (
  <HashRouter>
    <ToastProvider>
      <DataProvider>
        <SyncProvider>
          <Gate />
        </SyncProvider>
      </DataProvider>
    </ToastProvider>
  </HashRouter>
);
