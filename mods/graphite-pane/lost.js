// What the strip over a lost machine's last screen says. No app calls: lost.test.mjs.

// "12 minutes", "3 hours", "2 days"; under a minute "".
export function lasted(ms) {
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60);
  const [n, one] = m < 60 ? [m, "minute"] : h < 48 ? [h, "hour"] : [Math.floor(h / 24), "day"];
  return n < 1 ? "" : `${n} ${one}${n === 1 ? "" : "s"}`;
}

// `m`: a machine of graphite.machines or null, `name`: how it is called on screen. Null while it is
// connected, else { say, more } or, when it wants a login, { say, shown, command }.
export function lost(m, name, now) {
  if (!m?.off) return null;
  // A made-up name, "Server A", as Add machine writes it in a command: "server-a".
  const typed = name === m.name ? name : name.toLowerCase().replace(" ", "-");
  if (m.login) return { say: `${name} needs you to log in.`, shown: `hc machine login ${typed}`, command: `hc machine login ${m.name}` };
  const long = m.since ? lasted(now - m.since) : "";
  return { say: `No connection to ${name}${long ? ` for ${long}` : ""}.`, more: "This is the last screen it sent. If the server is up, the agent is still working there." };
}
