import { useState, useEffect } from "react";
import { type RuleInput } from "@nexus/shared";
import { api, useData, type Device, message, RequestError } from "./api";
import { Heading, Pending, Failure } from "./ui";
import { RuleBuilder, examples } from "./RuleBuilder";

type Rule = { id: string; definition: RuleInput; enabled: boolean };
type Run = {
  id: string;
  executedAt: string;
  rule: { name: string };
  outcome: string | null;
  detail: string;
  evidence?: {
    definition: RuleInput;
    observed: ({ value: string | number; at: number } | null)[];
    skipped: string[];
  };
  commands: {
    id: string;
    device: { name: string };
    parameters: { state: string };
    expiresAt: string;
    acknowledgement: null | {
      outcome: string;
      detail: string;
      receivedAt: string;
    };
  }[];
};
function History({ id }: { id: string }) {
  const [runs, setRuns] = useState<Run[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const rows = await api<Run[]>(
          "rules/history" + (id ? "?ruleId=" + id : ""),
        );
        if (active) {
          setRuns(rows);
          setError("");
        }
      } catch (err) {
        if (active) {
          if (err instanceof RequestError && err.status === 401)
            window.dispatchEvent(new Event("nexus-expired"));
          else setError(message(err));
        }
      } finally {
        if (active) timer = setTimeout(load, 4000);
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id]);
  return (
    <section className="panel p-5 grid grid-cols-1 gap-4">
      <h2 className="font-semibold">Execution history</h2>
      {error ? (
        <p role="alert">{error} Retrying…</p>
      ) : !runs ? (
        <Pending />
      ) : !runs.length ? (
        <p className="muted">No executions recorded.</p>
      ) : (
        runs.map((r) => (
          <details className="border-t border-line pt-3 text-sm" key={r.id}>
            <summary className="cursor-pointer">
              <strong>{r.evidence?.definition.name ?? r.rule.name}</strong> ·{" "}
              {new Date(r.executedAt).toLocaleString()} ·{" "}
              <span
                className={
                  r.outcome === "SUCCESS"
                    ? "text-positive"
                    : r.outcome === "FAILURE"
                      ? "text-negative"
                      : "muted"
                }
              >
                {r.outcome ??
                  (r.detail?.startsWith("Skipped") ? "Skipped" : "Pending")}
              </span>
            </summary>
            <p className="my-2">{r.detail}</p>
            {r.evidence?.observed.map((o, i) => (
              <p key={i}>
                Condition {i + 1} ·{" "}
                {o
                  ? String(o.value) + " · " + new Date(o.at).toLocaleString()
                  : "Unavailable"}
              </p>
            ))}
            {r.evidence?.skipped.map((name, i) => (
              <p key={i}>Skipped duplicate · {name}</p>
            ))}
            {r.commands.map((c) => (
              <div className="mt-3" key={c.id}>
                <b>
                  {c.device.name} → {c.parameters.state}
                </b>{" "}
                ·{" "}
                {c.acknowledgement
                  ? [
                      c.acknowledgement.outcome,
                      c.acknowledgement.detail,
                      new Date(c.acknowledgement.receivedAt).toLocaleString(),
                    ].join(" · ")
                  : Date.parse(c.expiresAt) <= Date.now()
                    ? "No acknowledgement · expired"
                    : "Awaiting acknowledgement"}
                <p className="text-xs muted">Command {c.id}</p>
              </div>
            ))}
          </details>
        ))
      )}
    </section>
  );
}
export default function Automation({ owner }: { owner: string }) {
  const list = useData<Rule[]>("rules");
  const inventory = useData<Device[]>("devices");
  const [editor, edit] = useState<{ rule?: Rule; template: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [deleting, remove] = useState("");
  const devices =
    inventory.data?.filter((d) => d.type && d.ownerId === owner) ?? [];
  const label = (id: string) =>
    devices.find((d) => d.id === id)?.name ?? "Unavailable device";
  async function write(id?: string, body?: RuleInput | { enabled: boolean }) {
    setBusy(true);
    setError("");
    try {
      await api(
        id ? "rules/" + id : "rules",
        body,
        id
          ? body
            ? "conditions" in body
              ? "PUT"
              : "PATCH"
            : "DELETE"
          : "POST",
      );
      edit(undefined);
      remove("");
      setFilter("");
      list.retry();
    } catch (err) {
      if (err instanceof RequestError && err.status === 401)
        window.dispatchEvent(new Event("nexus-expired"));
      else setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading
        title="Automation rules"
        description="Connect your sensors to actuator commands."
      >
        {!editor && (
          <button
            className="btn primary"
            onClick={() => {
              edit({ template: -1 });
              setError("");
            }}
          >
            New rule
          </button>
        )}
      </Heading>
      {inventory.error || list.error ? (
        <Failure
          text={inventory.error || list.error || ""}
          retry={() => {
            inventory.retry();
            list.retry();
          }}
        />
      ) : !inventory.data || !list.data ? (
        <Pending />
      ) : (
        <>
          {editor ? (
            <RuleBuilder
              template={editor.template}
              devices={devices}
              busy={busy}
              start={editor.rule?.definition}
              cancel={() => {
                edit(undefined);
                setError("");
              }}
              save={(body) => void write(editor.rule?.id, body)}
            />
          ) : (
            <>
              <section className="panel p-5 grid grid-cols-1 gap-3">
                <h2 className="font-semibold">Start from an example</h2>
                <p className="muted text-sm">
                  Choose an editable draft, select your devices and review the
                  settings before enabling.
                </p>
                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">
                  {examples.map((ex, i) => (
                    <button
                      className="btn secondary text-left justify-start!"
                      key={i}
                      onClick={() => {
                        edit({ template: i });
                        setError("");
                      }}
                    >
                      {ex[0]}
                    </button>
                  ))}
                </div>
              </section>
              <section className="panel p-5 grid gap-4 grid-cols-1">
                <h2 className="font-semibold">Your rules</h2>
                {!list.data.length && (
                  <p className="muted">No saved rules yet.</p>
                )}
                {list.data.map(({ id, definition: r, enabled }) => (
                  <article
                    key={id}
                    className="border-t border-line pt-4 grid gap-2"
                  >
                    <h3 className="font-semibold">
                      {r.name} ·{" "}
                      <span className={enabled ? "text-positive" : "muted"}>
                        {enabled ? "Enabled" : "Disabled"}
                      </span>
                    </h3>
                    <p className="text-sm">
                      {r.conditions
                        .map(
                          (c) =>
                            label(c.deviceId) +
                            " " +
                            c.operator +
                            " " +
                            c.value +
                            (c.hold ? " for " + c.hold + "s" : ""),
                        )
                        .join(" " + r.logic + " ")}{" "}
                      →{" "}
                      {r.actions
                        .map((a) => label(a.deviceId) + " " + a.state)
                        .join(", ")}
                    </p>
                    <p className="muted text-xs">
                      {r.window
                        ? r.window.from + " – " + r.window.to + " server time"
                        : "All day"}{" "}
                      · {r.cooldown}s cooldown
                    </p>
                    <fieldset disabled={busy} className="flex gap-2 flex-wrap">
                      {deleting === id ? (
                        <>
                          <button
                            className="btn secondary text-negative!"
                            onClick={() => void write(id)}
                          >
                            Confirm deletion
                          </button>
                          <button
                            className="btn secondary"
                            onClick={() => remove("")}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            className="btn secondary"
                            onClick={() =>
                              void write(id, { enabled: !enabled })
                            }
                          >
                            {enabled ? "Disable" : "Enable"}
                          </button>
                          <button
                            className="btn secondary"
                            onClick={() => {
                              edit({
                                template: -1,
                                rule: { id, definition: r, enabled },
                              });
                              setError("");
                            }}
                          >
                            Edit
                          </button>
                          <button
                            className="btn secondary"
                            onClick={() => setFilter(id)}
                          >
                            History
                          </button>
                          <button
                            className="btn secondary"
                            onClick={() => remove(id)}
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </fieldset>
                  </article>
                ))}
              </section>
              {filter && (
                <button
                  className="btn secondary justify-self-start"
                  onClick={() => setFilter("")}
                >
                  Show all executions
                </button>
              )}
              <History id={filter} key={filter} />
            </>
          )}
          {error && (
            <p className="text-negative" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </>
  );
}
