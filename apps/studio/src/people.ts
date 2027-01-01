import { useEffect, useState } from "preact/hooks";
import { get } from "./api";
import { isHome } from "./place";

/** Who reaches a project, by id, to name who made or edits a file. Fetched once per project and page load; at home there is nobody but oneself. */
const cache = new Map<string, Promise<Map<string, string>>>();

function members(projectId: string): Promise<Map<string, string>> {
  let p = cache.get(projectId);
  if (!p) {
    p = get<{ members: { user_id: string; email: string; name: string | null }[] }>(`/api/projects/${projectId}/members`)
      .then((r) => new Map(r.members.map((m) => [m.user_id, m.name ?? m.email])), () => new Map());
    cache.set(projectId, p);
  }
  return p;
}

export function usePeople(place: string): Map<string, string> {
  const [m, setM] = useState<Map<string, string>>(new Map());
  useEffect(() => { let on = true; if (isHome(place)) setM(new Map()); else void members(place).then((x) => { if (on) setM(x); }); return () => { on = false; }; }, [place]);
  return m;
}
