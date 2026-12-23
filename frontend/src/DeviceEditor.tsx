import { useRef, useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { X, Plus, Pencil, Trash2 } from "lucide-react";
import { catalog, deviceInput } from "@nexus/shared";
import { api, RequestError, message, type Details } from "./api";

export function DeviceEditor({
  device,
  reload,
  remove = false,
}: {
  device?: Details;
  reload?: () => void;
  remove?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [type, setType] = useState(device?.type ?? "temperature");
  const spec = catalog[type];
  const sensor = device?.sensors.find((s) => s.metric === type);
  const title = remove
    ? "Delete device"
    : device
      ? "Edit device"
      : "New device";
  const Icon = remove ? Trash2 : device ? Pencil : Plus;
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const path = device ? "devices/" + device.id : "devices";
    setError("");
    try {
      if (remove) {
        setBusy(true);
        await api(path, undefined, "DELETE");
        navigate("/devices", { replace: true });
        return;
      }
      const parsed = deviceInput.safeParse({
        name: form.get("name"),
        key: form.get("key"),
        location: form.get("location"),
        groupName: String(form.get("groupName")).trim() || null,
        type,
        enabled: form.has("enabled"),
        intervalSeconds: Number(form.get("intervalSeconds")),
        minimum: spec.limits ? Number(form.get("minimum")) : null,
        maximum: spec.limits ? Number(form.get("maximum")) : null,
        desired: form.get("desired"),
      });
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return setError(issue.path.join(".") + " — " + issue.message);
      }
      setBusy(true);
      const saved = await api<{ id: string }>(
        path,
        parsed.data,
        device ? "PUT" : "POST",
      );
      dialog.current?.close();
      if (device) reload?.();
      else navigate("/devices/" + saved.id);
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
      <button
        className={remove ? "btn secondary text-negative" : "btn primary"}
        onClick={() => {
          setError("");
          setType(device?.type ?? "temperature");
          setOpen(true);
        }}
      >
        <Icon />
        {title}
      </button>
      {open && (
        <dialog
          ref={dialog}
          aria-label={title}
          className="editor"
          onClose={() => setOpen(false)}
          onCancel={(e) => {
            if (busy) e.preventDefault();
          }}
        >
          <form onSubmit={submit} className="grid gap-5 p-5 sm:p-7">
            <header className="flex items-center justify-between">
              <h2 className="text-xl font-bold">{title}</h2>
              <button
                type="button"
                disabled={busy}
                aria-label="Close"
                className="icon-btn"
                onClick={() => dialog.current?.close()}
              >
                <X />
              </button>
            </header>
            {remove ? (
              <p className="text-sm leading-6">
                Remove <strong>{device?.name}</strong> from the inventory?
                History is preserved and its key stays reserved. This cannot be
                undone in the app.
              </p>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label>
                    Device name
                    <input
                      name="name"
                      required
                      maxLength={100}
                      defaultValue={device?.name}
                    />
                  </label>
                  <label>
                    Device key
                    <input
                      name="key"
                      required
                      maxLength={64}
                      placeholder="room-01"
                      defaultValue={device?.key}
                    />
                  </label>
                  <label>
                    Location
                    <input
                      name="location"
                      required
                      maxLength={100}
                      defaultValue={device?.location.name}
                    />
                  </label>
                  <label>
                    Group (optional)
                    <input
                      name="groupName"
                      maxLength={80}
                      defaultValue={device?.groupName ?? ""}
                    />
                  </label>
                  <label>
                    Device model
                    <select
                      className="block mt-1.5 w-full"
                      disabled={!!device}
                      value={type}
                      onChange={(e) => setType(e.target.value)}
                    >
                      {["Sensors", "Actuators"].map((name, i) => (
                        <optgroup label={name} key={name}>
                          {Object.entries(catalog)
                            .filter(([, s]) => !!s.states === !!i)
                            .map(([key, s]) => (
                              <option key={key} value={key}>
                                {s.label}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                  <label>
                    Publish interval (seconds)
                    <input
                      name="intervalSeconds"
                      type="number"
                      min={1}
                      max={86400}
                      required
                      defaultValue={
                        device?.configuration?.intervalSeconds ?? 60
                      }
                    />
                  </label>
                </div>
                <div
                  className="rounded-xl border border-line p-4 grid gap-3"
                  key={type}
                >
                  <p className="eyebrow">
                    {spec.states ? "Actuator" : "Sensor · " + spec.unit}
                  </p>
                  {spec.limits && (
                    <div className="grid gap-3 grid-cols-2">
                      {["minimum", "maximum"].map((key, i) => (
                        <label key={key}>
                          {i ? "Maximum" : "Minimum"} ({spec.unit})
                          <input
                            type="number"
                            name={key}
                            step="0.000001"
                            min={spec.limits![0]}
                            max={spec.limits![1]}
                            required
                            defaultValue={
                              (i ? sensor?.maximum : sensor?.minimum) ??
                              spec.limits![i]
                            }
                          />
                        </label>
                      ))}
                    </div>
                  )}
                  {spec.states && (
                    <label>
                      Desired state
                      <select
                        name="desired"
                        className="w-full mt-1.5"
                        defaultValue={
                          device?.configuration?.desired ?? spec.states[0]
                        }
                      >
                        {spec.states.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="flex gap-3 items-center">
                    <input
                      type="checkbox"
                      name="enabled"
                      className="size-5! mt-0!"
                      defaultChecked={device?.configuration?.enabled}
                    />
                    Enable publishing when connected
                  </label>
                  <p className="text-xs muted leading-5">
                    Saving configuration does not connect a device or execute
                    commands.
                  </p>
                </div>
              </>
            )}
            {error && (
              <p role="alert" className="text-negative text-sm">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                className="btn secondary"
                disabled={busy}
                onClick={() => dialog.current?.close()}
              >
                Cancel
              </button>
              <button
                disabled={busy}
                className={remove ? "btn bg-red-700 text-white" : "btn primary"}
              >
                {busy
                  ? "Saving…"
                  : remove
                    ? "Confirm deletion"
                    : device
                      ? "Save changes"
                      : "Create device"}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </>
  );
}
