import { inspect } from "./inspect.mjs";
import { canCheckNow, edgeRequest, unsupportedAddress } from "./edge-request.mjs";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: cors });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "Sign in required" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "Site check unavailable" }, 503);

  const read = (path: string) => fetch(url + path, {
    headers: { apikey: anonKey, Authorization: authorization },
    signal: AbortSignal.timeout(10000),
  });

  try {
    const auth = await read("/auth/v1/user");
    if (auth.status === 401 || auth.status === 403) return json({ error: "Sign in required" }, 401);
    if (!auth.ok) throw new Error("Could not verify session");
    const { id } = await auth.json();

    const member = await read("/rest/v1/hub_members?select=user_id&user_id=eq." + encodeURIComponent(id));
    if (!member.ok) throw new Error("Could not verify membership");
    if (!(await member.json()).length) return json({ error: "IdéHub membership required" }, 403);

    // Query through the user's RLS policies and keep each request below the Edge timeout.
    const response = await read("/rest/v1/hub_projects?select=id,status_url,freshness_url,freshness_json_path" +
      "&user_id=eq." + encodeURIComponent(id) + "&status_url=not.is.null&status=neq.archived&order=id&limit=41");
    if (!response.ok) throw new Error("Could not read monitored projects");
    const projects = await response.json();
    if (projects.length > 40) return json({ error: "Too many projects for a manual check" }, 422);

    const eligible = projects.filter(project => canCheckNow(project.status_url) &&
      (!project.freshness_url || canCheckNow(project.freshness_url)));
    const rows = [];
    for (let first = 0; first < eligible.length; first += 10) {
      const batch = await Promise.all(eligible.slice(first, first + 10).map(project => inspect(project, edgeRequest)));
      rows.push(...batch.filter(row => !row.error?.includes(unsupportedAddress)));
    }
    if (rows.length) {
      const saved = await fetch(url + "/rest/v1/hub_site_checks", {
        method: "POST",
        headers: {
          apikey: serviceKey,
          Authorization: "Bearer " + serviceKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(rows),
        signal: AbortSignal.timeout(10000),
      });
      if (!saved.ok) throw new Error("Could not save site checks");
    }
    return json({ checked: rows.length, skipped: projects.length - rows.length });
  } catch (error) {
    console.error("Manual site check failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "Site check failed" }, 502);
  }
});
