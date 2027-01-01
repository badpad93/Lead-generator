// Minimal PostgREST emulation over an in-memory table map, enough for the
// supabase-js query builder the app uses (select / filters / order / limit /
// single / insert / update / upsert / delete / count). Synthetic data only.

const OPS = {
  eq: (a, b) => String(a) === b,
  neq: (a, b) => String(a) !== b,
  gt: (a, b) => a != null && a > coerce(b, a),
  gte: (a, b) => a != null && a >= coerce(b, a),
  lt: (a, b) => a != null && a < coerce(b, a),
  lte: (a, b) => a != null && a <= coerce(b, a),
  like: (a, b) => likeMatch(a, b, false),
  ilike: (a, b) => likeMatch(a, b, true),
  is: (a, b) => isMatch(a, b),
  in: (a, b) => parseList(b).includes(String(a)),
  cs: (a, b) => Array.isArray(a) && parseList(b.replace(/^\{|\}$/g, "")).every((v) => a.map(String).includes(v)),
};

function coerce(b, sample) {
  return typeof sample === "number" ? Number(b) : b;
}

function likeMatch(a, pattern, insensitive) {
  if (a == null) return false;
  // % and * match anything, _ one character; a backslash makes the next one literal.
  const source = pattern.replace(/\\(.)|[*%]|_|[.+?^${}()|[\]]/g, (m, escaped) => {
    if (escaped) return escaped.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (m === "%" || m === "*") return ".*";
    return m === "_" ? "." : `\\${m}`;
  });
  return new RegExp(`^${source}$`, insensitive ? "i" : "").test(String(a));
}

function isMatch(a, b) {
  if (b === "null") return a == null;
  if (b === "true") return a === true;
  if (b === "false") return a === false;
  return false;
}

function parseList(raw) {
  return raw.replace(/^\(|\)$/g, "").split(",").map((s) => s.trim().replace(/^"|"$/g, ""));
}

/** Values usually arrive decoded already; a literal % (ilike.%term%) is not an escape. */
function decode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

const RESERVED = new Set(["select", "order", "limit", "offset", "or", "and", "on_conflict", "columns"]);

function parseCondition(col, expr) {
  const negate = expr.startsWith("not.");
  const body = negate ? expr.slice(4) : expr;
  const dot = body.indexOf(".");
  const op = body.slice(0, dot);
  const value = decode(body.slice(dot + 1));
  const fn = OPS[op];
  if (!fn) return () => true;
  return (row) => negate !== fn(row[col], value);
}

function splitTopLevel(s) {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function parseOr(raw) {
  const parts = splitTopLevel(raw.replace(/^\(|\)$/g, ""));
  const preds = parts.map((p) => {
    const dot = p.indexOf(".");
    return parseCondition(p.slice(0, dot), p.slice(dot + 1));
  });
  return (row) => preds.some((pred) => pred(row));
}

export function buildFilter(params) {
  const preds = [];
  for (const [key, value] of params.entries()) {
    if (key === "or") preds.push(parseOr(value));
    else if (!RESERVED.has(key) && !key.includes(".")) preds.push(parseCondition(key, value));
  }
  return (row) => preds.every((p) => p(row));
}

function projectColumns(select) {
  if (!select || select === "*") return null;
  return splitTopLevel(select).map((c) => c.trim());
}

function projectOne(row, cols) {
  if (!cols) return { ...row };
  const out = {};
  for (const col of cols) {
    if (col === "*") Object.assign(out, row);
    else if (col.includes("(")) out[embedName(col)] = null; // embedded resources are not emulated
    else out[aliasName(col)] = row[sourceName(col)] ?? null;
  }
  return out;
}

function embedName(col) {
  const name = col.slice(0, col.indexOf("(")).replace(/!.*$/, "");
  return name.includes(":") ? name.split(":")[0] : name;
}
function aliasName(col) {
  return col.includes(":") ? col.split(":")[0] : col.replace(/::.*$/, "");
}
function sourceName(col) {
  return (col.includes(":") ? col.split(":")[1] : col).replace(/::.*$/, "");
}

function compare(a, b) {
  if (a === b) return 0;
  return a > b ? 1 : -1;
}

/** -1, 0 or 1 when either side is null; undefined when neither is. */
function compareNulls(x, y, nullsFirst) {
  if (x !== null && y !== null) return undefined;
  if (x === y) return 0;
  return (x === null) === nullsFirst ? -1 : 1;
}

/** One "column.direction.nullsfirst|nullslast" term, with PostgreSQL's null defaults. */
function orderTerm(term) {
  const [col, ...mods] = term.split(".");
  const sign = mods.includes("desc") ? -1 : 1;
  const nullsFirst = mods.includes("nullsfirst") || (sign === -1 && !mods.includes("nullslast"));
  return (a, b) => {
    const [x, y] = [a[col] ?? null, b[col] ?? null];
    return compareNulls(x, y, nullsFirst) ?? sign * compare(x, y);
  };
}

function sortRows(rows, order) {
  if (!order) return rows;
  const terms = order.split(",").map(orderTerm);
  return [...rows].sort((a, b) => terms.reduce((sign, t) => sign || t(a, b), 0));
}

export function selectRows(table, params) {
  const filtered = table.filter(buildFilter(params));
  const sorted = sortRows(filtered, params.get("order"));
  const offset = Number(params.get("offset") ?? 0);
  const limit = params.has("limit") ? Number(params.get("limit")) : sorted.length;
  const cols = projectColumns(params.get("select"));
  return { total: filtered.length, rows: sorted.slice(offset, offset + limit).map((r) => projectOne(r, cols)) };
}

export function applyUpdate(table, params, patch) {
  const match = buildFilter(params);
  const changed = [];
  for (const row of table) {
    if (match(row)) {
      Object.assign(row, patch, { updated_at: new Date().toISOString() });
      changed.push({ ...row });
    }
  }
  return changed;
}

export function applyDelete(tables, name, params) {
  const match = buildFilter(params);
  const keep = [];
  const removed = [];
  for (const row of tables[name] ?? []) (match(row) ? removed : keep).push(row);
  tables[name] = keep;
  return removed;
}

export function applyInsert(table, rows, conflictCols) {
  const out = [];
  for (const raw of rows) {
    const row = { id: raw.id ?? crypto.randomUUID(), created_at: new Date().toISOString(), ...raw };
    const existing = conflictCols ? table.find((r) => conflictCols.every((c) => r[c] === row[c])) : null;
    if (existing) Object.assign(existing, row);
    else table.push(row);
    out.push({ ...(existing ?? row) });
  }
  return out;
}
