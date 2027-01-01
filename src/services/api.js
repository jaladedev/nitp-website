// Same get/post/put/delete surface the pages already use, backed by Supabase.
// Access control lives in the database (RLS), not here.
import { supabase } from "./supabase";

const TABLES = {
  news: { table: "news", order: "published_at", file: "image", cols: ["title", "content", "is_published", "published_at"] },
  events: { table: "events", order: "start_date", file: "banner", cols: ["title", "description", "location", "start_date", "end_date"] },
  gallery: { table: "galleries", order: "created_at", file: "image", cols: ["title", "caption"] },
  projects: { table: "projects", order: "created_at", file: "cover", cols: ["title", "summary", "body", "published"] },
  resources: { table: "resource_files", order: "created_at", file: "file", cols: ["title", "description"] },
  partners: { table: "partners", order: "name", asc: true, file: "logo", cols: ["name", "website"] },
  users: { table: "profiles", order: "created_at", cols: ["name", "role"] },
};

const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { response: { status, data: { success: false, message } } });
};
const check = ({ data, error, count }) => {
  if (error) fail(error.message);
  return { data, count };
};
const reply = (data, extra = {}) => ({ data: { success: true, data, ...extra } });

function parse(url, config) {
  const u = new URL(url, "http://x");
  const parts = u.pathname.split("/").filter(Boolean);
  const admin = parts[0] === "admin";
  if (admin) parts.shift();
  const params = { ...Object.fromEntries(u.searchParams), ...config?.params };
  return { admin, name: parts[0], id: parts[1], params };
}

async function upload(folder, file) {
  const path = `${folder}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
  check(await supabase.storage.from("media").upload(path, file));
  return supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
}

const removeFile = async (url) => {
  const path = url?.split("/object/public/media/")[1];
  if (path) await supabase.storage.from("media").remove([decodeURIComponent(path)]);
};

async function toRow(name, body) {
  const { cols, file } = TABLES[name];
  const input = body instanceof FormData ? Object.fromEntries(body) : body;
  const row = {};
  for (const col of cols) {
    if (input[col] === undefined) continue;
    row[col] = input[col] === "" || input[col] === "null" ? null : input[col];
  }
  if (file && input[file] instanceof File) row[file] = await upload(name, input[file]);
  if (name === "news" && String(row.is_published) === "true" && !row.published_at)
    row.published_at = new Date().toISOString();
  return row;
}

async function search(query) {
  const term = (query || "").trim();
  if (!term) return reply([]);
  const like = `%${term}%`;
  const find = async (table, type, filter = (q) => q) =>
    check(await filter(supabase.from(table).select("*").ilike("title", like)).limit(10))
      .data.map((row) => ({ ...row, type }));
  const results = await Promise.all([
    find("projects", "project", (q) => q.eq("published", true)),
    find("events", "event"),
    find("news", "news", (q) => q.eq("is_published", true)),
  ]);
  return reply(results.flat());
}

async function get(url, config) {
  const { admin, name, id, params } = parse(url, config);
  if (name === "search") return search(params.query);
  if (name === "dashboard") {
    const stats = await Promise.all(
      Object.entries(TABLES).map(async ([key, { table }]) =>
        [key, check(await supabase.from(table).select("*", { count: "exact", head: true })).count]
      )
    );
    return reply(Object.fromEntries(stats));
  }
  const cfg = TABLES[name];
  if (!cfg || (name === "users" && !admin)) fail("Not available", 404);

  let query = supabase.from(cfg.table).select("*", { count: "exact" });
  // Public pages never show drafts, even to a signed-in admin.
  if (!admin && name === "news") query = query.eq("is_published", true);
  if (!admin && name === "projects") query = query.eq("published", true);
  if (id) return reply(check(await query.eq("id", id).single()).data);

  // Upcoming or still running, soonest first.
  const upcoming = name === "events" && !!params.upcoming;
  if (upcoming) {
    const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local time
    query = query.or(`end_date.gte.${today},and(end_date.is.null,start_date.gte.${today})`);
  }

  const perPage = Number(params.per_page) || (admin ? 100 : 12);
  const page = Number(params.page) || 1;
  const { data, count } = check(
    await query
      .order(cfg.order, { ascending: upcoming || !!cfg.asc, nullsFirst: false })
      .range((page - 1) * perPage, page * perPage - 1)
  );
  return reply(data, {
    meta: { current_page: page, per_page: perPage, total: count, last_page: Math.max(1, Math.ceil(count / perPage)) },
  });
}

async function save(name, id, body) {
  const cfg = TABLES[name];
  const row = await toRow(name, body);
  if (id) {
    const old = cfg.file && row[cfg.file]
      ? check(await supabase.from(cfg.table).select(cfg.file).eq("id", id).single()).data
      : null;
    const { data } = check(await supabase.from(cfg.table).update(row).eq("id", id).select().single());
    if (old) await removeFile(old[cfg.file]);
    return reply(data);
  }
  if (name === "news" || name === "projects") {
    const base = String(row.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    row.slug = `${base}-${Date.now().toString(36)}`;
  }
  return reply(check(await supabase.from(cfg.table).insert(row).select().single()).data);
}

async function post(url, body) {
  const { admin, name, id } = parse(url);
  if (name === "contact") {
    const { name: sender, email, message } = body;
    check(await supabase.from("contact_messages").insert({ name: sender, email, message }));
    return reply(null, { message: "Message sent" });
  }
  if (name === "users") fail("Create users in the Supabase dashboard (Authentication > Users).");
  if (!admin || !TABLES[name]) fail("Not available", 404);
  return save(name, id, body);
}

async function put(url, body) {
  const { admin, name, id } = parse(url);
  if (!admin || !TABLES[name]) fail("Not available", 404);
  return save(name, id, body);
}

async function remove(url) {
  const { admin, name, id } = parse(url);
  if (name === "users") fail("Delete users in the Supabase dashboard (Authentication > Users).");
  const cfg = TABLES[name];
  if (!admin || !cfg) fail("Not available", 404);
  const { data } = check(await supabase.from(cfg.table).delete().eq("id", id).select().single());
  if (cfg.file) await removeFile(data[cfg.file]);
  return reply(null);
}

export default { get, post, put, delete: remove };
