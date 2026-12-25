// What the dialog says: why a machine was not added, and what to run in a terminal.

export const shellArg = (s) => (/^[a-z0-9_@%+=:,./-]+$/i.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`);
export const addCommand = (target) => `hc machine add ${shellArg(target)}`;
export const loginCommand = (name) => `hc machine login ${shellArg(name)}`;
export const lingerCommand = (user) => `sudo loginctl enable-linger -- ${user ? shellArg(user) : "<user>"}`;

// The error in an answer of `hc --json`: { kind, message, hint }, or null when it worked.
export function errorOf(r) {
  if (r.code === 0) return null;
  const said = (r.stderr || r.stdout || "").trim();
  try {
    const e = JSON.parse(r.stdout || r.stderr).error;
    if (e) return typeof e === "string" ? { message: e } : e;
  } catch {}
  return { message: said };
}

const HERE = "and the server shows up here.";
const ASKS = {
  hc_missing: ["Herdr is not installed on this server.", `Run this in your own terminal: it offers to install it, ${HERE}`],
  incompatible: ["This server has another version of Herdr.", `Run this in your own terminal: it offers to update it, ${HERE}`],
  host_key: ["SSH does not know this server yet.", `Run this in your own terminal to check its key, ${HERE}`],
  changed_key: ["The key of this server has changed.", "Make sure that it is still your server, then run this in your own terminal."],
  no_key: ["This server did not accept your SSH key.", "Add your key there, then run this in your own terminal."],
  password: ["This server asks for a password.", `Run this in your own terminal, ${HERE}`],
};
const FAULTS = [
  [/already/i, "This server is already added."],
  [/resolve|not known|no such host|name or service/i, "This address was not found."],
  [/refused/i, "The server refused the connection."],
  [/timed? ?out|did ?n.t answer|did not answer|unreachable|no route/i, "The server did not answer."],
  [/bad ssh target|bad command/i, "This is not an address that SSH can use."],
];

// Which answer the machine waits for in a terminal, or null when it is another fault.
export function asks({ kind, message = "" }) {
  if (kind === "hc_missing" || kind === "incompatible") return kind;
  if (/key.*has changed|identification has changed/i.test(message)) return "changed_key";
  if (kind === "host_key" || /host key/i.test(message)) return "host_key";
  // The methods that the server takes: "Permission denied (publickey)."
  const takes = /permission denied \(([^)]*)\)/i.exec(message)?.[1];
  if (takes && !/password|keyboard/i.test(takes)) return "no_key";
  return kind === "login_needed" || kind === "auth_failed" || /password|passphrase|permission denied|login/i.test(message) ? "password" : null;
}

// -> { title, text, waits (it can still be added from a terminal), said (the machine's own words) }
export function faultOf(error) {
  const message = (error.message ?? "").trim(), what = asks({ ...error, message });
  if (what) return { title: ASKS[what][0], text: ASKS[what][1], waits: true, said: "" };
  return { title: FAULTS.find(([re]) => re.test(message))?.[1] ?? "This server could not be added.", text: "", waits: false, said: [message, (error.hint ?? "").trim()].filter(Boolean).join("\n") };
}
