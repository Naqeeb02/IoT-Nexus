import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Link } from "react-router";
import {
  Moon,
  Sun,
  LoaderCircle,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";

export function saved(key: string) {
  try {
    return localStorage.getItem("nexus:" + key);
  } catch {
    return null;
  }
}
export function save(key: string, value: string) {
  try {
    localStorage.setItem("nexus:" + key, value);
  } catch {
    /* Storage may be disabled. */
  }
}
const Theme = createContext({ dark: false, toggle: () => {} });
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [dark, setDark] = useState(() =>
    document.documentElement.classList.contains("dark"),
  );
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    save("theme", dark ? "dark" : "light");
  }, [dark]);
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === "nexus:theme" && event.newValue)
        setDark(event.newValue === "dark");
    }
    window.addEventListener("storage", sync);
    const apply = (e: Event) => setDark((e as CustomEvent).detail === "dark");
    window.addEventListener("nexus-theme", apply);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("nexus-theme", apply);
    };
  }, []);
  return (
    <Theme.Provider
      value={{
        dark,
        toggle: () => {
          setDark(!dark);
          window.dispatchEvent(
            new CustomEvent("nexus-save-theme", {
              detail: dark ? "light" : "dark",
            }),
          );
        },
      }}
    >
      {children}
    </Theme.Provider>
  );
}
export function ThemeButton({ full = false }: { full?: boolean }) {
  const { dark, toggle } = useContext(Theme);
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button
      className={full ? "btn secondary" : "icon-btn"}
      aria-label={label}
      title={label}
      onClick={toggle}
    >
      {dark ? <Sun /> : <Moon />}
      {full && label}
    </button>
  );
}
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      to="/"
      aria-label="IoT Nexus home"
      className="inline-flex items-center gap-2.5 whitespace-nowrap text-[21px] font-bold tracking-[-.045em]"
    >
      <svg
        width="36"
        height="38"
        viewBox="0 0 38 40"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M4 12 19 3l15 9v16l-15 9L4 28Z"
          stroke="#3387ff"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path d="M4 12l15 9v16M19 21l15-9" stroke="#16c5b3" strokeWidth="3" />
        {[
          [4, 12],
          [19, 21],
          [34, 12],
          [19, 36],
        ].map(([cx, cy]) => (
          <circle key={cy + ":" + cx} cx={cx} cy={cy} r="3.8" fill="#13bfaf" />
        ))}
      </svg>
      {!compact && <span>IoT Nexus</span>}
    </Link>
  );
}
export function Pending({ text = "Loading…" }: { text?: string }) {
  return (
    <div
      role="status"
      className="flex min-h-36 items-center justify-center gap-2 text-sm muted"
    >
      <LoaderCircle size={18} className="motion-safe:animate-spin" />
      {text}
    </div>
  );
}
export function Failure({ text, retry }: { text: string; retry: () => void }) {
  return (
    <div className="panel flex flex-wrap items-center gap-3 p-5" role="alert">
      <TriangleAlert className="text-amber-600" />
      <p className="flex-1 text-sm">{text}</p>
      <button className="btn secondary" onClick={retry}>
        Retry
      </button>
    </div>
  );
}
export function Empty({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-5 py-10 text-center">
      <div className="tile mb-2">
        <Icon size={24} />
      </div>
      <h3 className="font-semibold">{title}</h3>
      <div className="muted max-w-sm text-sm leading-6">{children}</div>
    </div>
  );
}
export function Heading({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-[30px]">
          {title}
        </h1>
        <p className="mt-1 muted text-sm">{description}</p>
      </div>
      {children}
    </div>
  );
}
