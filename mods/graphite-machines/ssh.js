// The hosts of ~/.ssh/config that people can pick, as ssh reads the file. Changed from Herdr's machine-add (Apache-2.0), see NOTICE.

// An Include's paths, as ssh finds them: ~ is home, a relative path is under ~/.ssh. `pattern`: it has to be matched.
export function includePaths(value, home) {
  return (value.match(/"[^"]*"|\S+/g) ?? []).map((p) => p.replace(/^"|"$/g, "")).map((p) => {
    const path = p.startsWith("~/") ? `${home}/${p.slice(2)}` : p.startsWith("/") || /^[a-z]:[\\/]/i.test(p) ? p : `${home}/.ssh/${p}`;
    const pattern = /[*?[]/.test(path);
    // sh takes a backslash as an escape.
    return { path: pattern && /^[a-z]:/i.test(path) ? path.replace(/\\/g, "/") : path, pattern };
  });
}

// Named hosts, not patterns, from the text and the files it includes (ssh stops 16 deep).
// io: { files(value): the paths of an Include, read(path): a file's text or null }
export async function parseConfig(text, io, hosts = [], depth = 0) {
  let cur = null;
  for (const raw of (text ?? "").split("\n")) {
    const m = raw.trim().match(/^([^\s#=]+)\s*=?\s*(.*)$/);
    if (!m) continue;
    const [key, value] = [m[1].toLowerCase(), m[2].trim()];
    if (key === "host" || key === "match") {
      const names = key === "host" ? value.split(/\s+/).filter((h) => h && !/[*?!]/.test(h) && !hosts.some((x) => x.alias === h || x.aliases.includes(h))) : [];
      cur = names.length ? { alias: names[0], aliases: names.slice(1), hostname: null, user: null } : null;
      if (cur) hosts.push(cur);
    } else if (key === "include" && depth < 16) {
      for (const f of await io.files(value)) await parseConfig(await io.read(f), io, hosts, depth + 1);
    } else if (cur && key === "hostname") cur.hostname ??= value;
    else if (cur && key === "user") cur.user ??= value;
  }
  return hosts;
}

export const addressOf = (h) => [h.user, h.hostname].filter(Boolean).join("@") || (h.aliases.length ? `also ${h.aliases.join(", ")}` : "");

// ---- The list: the config's hosts, then the machines that are not in it.
// added: `machines` of `hc machine ls --json`. A row: { target, name, addr, machine or null }.
export const isIt = (m, name) => m.target === name || m.name === name || m.host === name;
export function rowsOf(hosts, added) {
  const known = hosts.map((h) => ({ target: h.alias, name: h.alias, addr: addressOf(h), machine: added.find((m) => [h.alias, ...h.aliases].some((n) => isIt(m, n))) ?? null }));
  const others = added.filter((m) => !known.some((r) => r.machine === m)).map((m) => ({ target: m.target ?? m.name, name: m.name, addr: m.target ?? "", machine: m }));
  return { known, others };
}

// While names are hidden: "Server A" as in the sidebar (the order of the machines), "Host 1" for the rest.
export function masked({ known, others }, added) {
  let n = 0;
  const alias = (r) => {
    const i = added.indexOf(r.machine), name = i < 0 ? `Host ${++n}` : `Server ${String.fromCharCode(65 + (i % 26))}`;
    return { ...r, name, addr: `user@${name.toLowerCase().replace(" ", "-")}` };
  };
  return { known: known.map(alias), others: others.map(alias) };
}
