/**
 * Properties (step B4, #376): a new project without any (#426), values with their rules, dependent
 * choices, references, bulk edit, search over names and values, a definition that changes, naming
 * patterns, copies and purges.
 */
import { beforeAll, describe, expect, test } from "vitest";
import { addPhoto, api, newUser, ok, uuid, type User } from "./helpers.ts";

interface FileOut { id: string; type: string; name: string; container: string | null; body?: Record<string, unknown>; values?: Record<string, unknown> }
let u: User;
let project: string;
beforeAll(async () => { u = await newUser(); });

async function newProject(): Promise<string> {
  const id = uuid();
  await ok(api(u.token, "PUT", `/api/projects/${id}`, { name: `P ${id}` }), 201);
  return (project = id);
}
const put = (id: string, body: unknown, status: number | number[] = [200, 201]) => ok<{ file: FileOut; error: string }>(api(u.token, "PUT", `/api/files/${id}`, body), status);
const list = async (query = "") => (await ok<{ files: FileOut[] }>(api(u.token, "GET", `/api/files?project_id=${project}${query}`))).files;
const defs = async () => Object.fromEntries((await list("&type=property&body=1")).map((f) => [f.name, f]));
const shot = async (name?: string) => { const id = uuid(); await put(id, { type: "shot", project_id: project, ...(name ? { name } : {}) }, 201); return id; };
const setProps = (id: string, values: Record<string, unknown>, status: number | number[] = 200) => ok<{ values: Record<string, unknown>; updated_at: string; error: string }>(api(u.token, "PUT", `/api/files/${id}/properties`, { values }), status);
const settings = async () => (await list("&type=folder")).find((f) => f.name === "Settings")!.id;
const defBody = (more: Record<string, unknown>) => ({ field: "text", attached: [{ type: "shot" }], order: 50, ...more });
const newDef = async (name: string, body: Record<string, unknown>) => { const id = uuid(); await put(id, { type: "property", project_id: project, name, container: await settings(), body: defBody(body) }, 201); return id; };
/** A single choice with these labels; the option ids are the labels in lower case, spaces as dashes. */
const choice = (...labels: string[]) => ({ field: "choice", options: labels.map((label, i) => ({ id: label.toLowerCase().replace(/ /g, "-"), label, color: i + 1 })) });
const SET = { field: "reference", targets: ["set"], many: false };

describe("a new project", () => {
  test("starts without properties; its Settings do not count as its files", async () => {
    await newProject();
    expect(await defs()).toEqual({});
    expect((await list("&type=settings")).length).toBeGreaterThan(0);
    const { projects } = await ok<{ projects: { id: string; file_count: number }[] }>(api(u.token, "GET", "/api/projects"));
    expect(projects.find((p) => p.id === project)!.file_count).toBe(0);
    await ok(api(u.token, "DELETE", `/api/projects/${project}`), 200);
  });

  test("a definition lives only in Settings", async () => {
    await newProject();
    expect((await put(uuid(), { type: "property", project_id: project, name: "X", body: defBody({}) }, 400)).error).toMatch(/Settings/);
  });
});

describe("values", () => {
  test("are checked against the definition, the file type and the project", async () => {
    await newProject();
    await newDef("Scene", {});
    await newDef("Shot size", choice("EWS", "WS", "MS"));
    await newDef("Kind", { ...choice("Floor plan", "Storyboard"), attached: [{ type: "sketch" }] });
    const d = await defs();
    const s = await shot("Shot A");
    const size = d["Shot size"], kind = d.Kind;
    const opts = (size.body!.options as { id: string }[]).map((o) => o.id);
    const set = await setProps(s, { [size.id]: opts[2], [d.Scene.id]: "12A" });
    expect(set.values).toEqual({ [size.id]: opts[2], [d.Scene.id]: "12A" });
    // The file's new version, so a client that keeps a copy knows which one it has.
    expect(set.updated_at).toBe((await ok<{ file: { updated_at: string } }>(api(u.token, "GET", `/api/files/${s}`))).file.updated_at);
    expect((await setProps(s, { [size.id]: "nope" }, 400)).error).toMatch(/Shot size.*one of the options/);
    expect((await setProps(s, { [kind.id]: (kind.body!.options as { id: string }[])[0].id }, 400)).error).toMatch(/not a property of shots/);
    expect((await setProps(s, { [uuid()]: "x" }, 400)).error).toMatch(/no property/);
    expect((await setProps(s, { [d.Scene.id]: "two\nlines" }, 400)).error).toMatch(/one line/);
    // null removes a value.
    expect((await setProps(s, { [d.Scene.id]: null })).values).toEqual({ [size.id]: opts[2] });
    const [got] = (await list("&type=shot&values=1"));
    expect(got.values).toEqual({ [size.id]: opts[2] });
  });

  test("a reference names live files of the project of its target types, and counts as a use", async () => {
    await newProject();
    await newDef("Set", SET);
    const d = await defs();
    const set = d.Set;
    const s = await shot();
    const other = await shot();
    expect((await setProps(s, { [set.id]: [other] }, 400)).error).toMatch(/points at set only/);
    await ok(api(u.token, "PUT", `/api/files/${set.id}`, { body: { ...set.body, targets: [] } }), 200);
    expect((await setProps(s, { [set.id]: [other] })).values[set.id]).toEqual([other]);
    const uses = await ok<{ uses: { id: string; kind: string }[] }>(api(u.token, "GET", `/api/files/${other}/uses`));
    expect(uses.uses).toEqual([expect.objectContaining({ id: s, kind: "property" })]);
    expect((await setProps(s, { [set.id]: [uuid()] }, 400)).error).toMatch(/not in this project/);
  });

  test("a dependent choice offers what its parent allows and is cleared when the parent changes", async () => {
    await newProject();
    const line = await newDef("Line", { field: "choice", options: [{ id: "u1", label: "U1", color: 1 }, { id: "u4", label: "U4", color: 2 }] });
    const station = await newDef("Station", { field: "choice", options: [{ id: "kudamm", label: "Kurfürstendamm", color: 0 }, { id: "nolle", label: "Nollendorfplatz", color: 0 }], dependsOn: { property: line, map: { u1: ["kudamm"], u4: ["nolle", "kudamm"] } } });
    const s = await shot();
    expect((await setProps(s, { [station]: "nolle" }, 400)).error).toMatch(/fits the property it depends on/);
    await setProps(s, { [line]: "u4", [station]: "nolle" });
    expect((await setProps(s, { [line]: "u1" })).values).toEqual({ [line]: "u1" });
  });

  test("bulk edit sets the same values on many files, all or none", async () => {
    await newProject();
    await newDef("Lens", {});
    const d = await defs();
    const a = await shot(), b = await shot();
    const out = await ok<{ values: Record<string, Record<string, unknown>> }>(api(u.token, "POST", "/api/properties/set", { ids: [a, b], values: { [d.Lens.id]: "35mm" } }));
    expect(out.values[a]).toEqual({ [d.Lens.id]: "35mm" });
    expect(out.values[b]).toEqual({ [d.Lens.id]: "35mm" });
    const folderId = uuid();
    await put(folderId, { type: "folder", project_id: project }, 201);
    await ok(api(u.token, "POST", "/api/properties/set", { ids: [a, folderId], values: { [d.Lens.id]: "50mm" } }), 400);
    expect((await list("&type=shot&values=1")).map((f) => f.values![d.Lens.id])).toEqual(["35mm", "35mm"]);
  });
});

describe("search", () => {
  test("looks at names and values, with case and accents folded", async () => {
    await newProject();
    await newDef("Scene", {});
    await newDef("INT / EXT", choice("INT", "EXT"));
    const d = await defs();
    const a = await shot("Über den Dächern"), b = await shot("Street");
    const ext = (d["INT / EXT"].body!.options as { id: string; label: string }[]).find((o) => o.label === "EXT")!.id;
    await setProps(b, { [d.Scene.id]: "Hafenstraße", [d["INT / EXT"].id]: ext });
    const found = async (q: string) => (await list(`&q=${encodeURIComponent(q)}`)).map((f) => f.id);
    expect(await found("uber")).toEqual([a]);
    expect(await found("HAFENSTRASSE")).toEqual([b]);
    expect(await found("hafenstra")).toEqual([b]);
    expect(await found("ext street")).toEqual([b]);
    expect(await found("ext uber")).toEqual([]);
  });
});

describe("a composed property (#609)", () => {
  const composed = (pattern: unknown[], more = {}) => defBody({ field: "composed", pattern, ...more });
  const make = async (body: Record<string, unknown>, status = 201, name = "ID") => { const id = uuid(); const r = await put(id, { type: "property", project_id: project, name, container: await settings(), body }, status); return { id, error: r.error }; };

  test("its pattern is checked, names properties of the project, and is never made from itself", async () => {
    await newProject();
    const scene = await newDef("Scene", {});
    expect((await make(composed(["{Scene}"]), 400)).error).toMatch(/brace/);
    expect((await make(composed([{ property: "Scene" }]), 400)).error).toMatch(/by its id/);
    expect((await make(composed([{ property: uuid() }]), 400)).error).toMatch(/not in this project/);
    const { id } = await make(composed([{ property: scene, case: "upper", fallback: { text: "?" } }, { counter: "letter", groupBy: scene, when: "several" }], { unique: true }));
    const outer = await make(composed([{ property: id }, "-x"]), 201, "Slate");
    expect((await put(id, { body: composed([{ property: outer.id }]) }, 400)).error).toMatch(/made from itself: ID → Slate → ID/);
    expect((await put(id, { body: composed([{ counter: "number", groupBy: id }]) }, 400)).error).toMatch(/ID → ID/);
    // One from another project is not in this one.
    const other = scene;
    await newProject();
    expect((await make(composed([{ property: other }]), 400)).error).toMatch(/not in this project/);
  });

  test("a part whose property is purged stays, and the definition can still change", async () => {
    await newProject();
    const scene = await newDef("Scene", {}), take = await newDef("Take", {});
    const { id } = await make(composed([{ property: scene }, { property: take }]));
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [take] }));
    await ok(api(u.token, "POST", "/api/files/purge", { ids: [take] }));
    await put(id, { body: composed([{ property: scene }, "/", { property: take }]) }, 200);
  });

  test("a value cannot be set, and a property that becomes composed settles the values it has first", async () => {
    await newProject();
    const scene = await newDef("Scene", {}), { id } = await make(composed([{ property: scene }]));
    const s = await shot("Shot A");
    expect((await setProps(s, { [id]: "4A" }, 400)).error).toMatch(/"ID": made from its pattern, not set/);
    expect((await setProps(s, { [scene]: "4" })).values).toEqual({ [scene]: "4" });
    expect((await list("&type=shot&values=1"))[0].values).toEqual({ [scene]: "4" });
    const other = await newDef("Other", {});
    await setProps(s, { [other]: "x" });
    const change = { body: composed([{ property: scene }]) };
    await put(other, change, 409);
    await put(other, { ...change, values: { [s]: null } }, 200);
    expect((await list("&type=shot&values=1"))[0].values).toEqual({ [scene]: "4" });
  });

  test("the search finds a file by its composed value: its siblings and what it refers to count, listed or not", async () => {
    await newProject();
    const scene = await newDef("Scene", {}), set = await newDef("Set", SET), code = await newDef("Code", { attached: [{ type: "set" }] });
    await make(composed([{ property: set, of: code }, "-", { property: scene }, { counter: "letter", groupBy: scene, when: "several" }]));
    const pier = uuid();
    await put(pier, { type: "set", project_id: project, name: "Pier" }, 201);
    await setProps(pier, { [code]: "PR" });
    const a = await shot("One"), b = await shot("Two"), c = await shot("Three");
    await setProps(a, { [scene]: "12", [set]: [pier] });
    await setProps(b, { [scene]: "12" });
    await setProps(c, { [scene]: "7" });
    const found = async (q: string) => (await list(`&type=shot&q=${encodeURIComponent(q)}`)).map((f) => f.id);
    expect(await found("PR-12A")).toEqual([a]);
    expect(await found("12b")).toEqual([b]);
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [a] }));
    expect(await found("12b")).toEqual([]);
    expect(await found("12")).toEqual([b]);
  });
});

describe("what a file type is shown as (#609)", () => {
  const naming = async (body: Record<string, unknown>, status: number | number[] = 201, id = uuid()) => ({ id, error: (await put(id, { type: "naming", project_id: project, name: "Shots", container: await settings(), body: { for: "shot", pattern: "{type} {counter}", digits: 3, ...body } }, status)).error });
  const composed = (pattern: unknown[], more = {}) => defBody({ field: "composed", pattern, ...more });
  const bin = (id: string) => ok(api(u.token, "POST", "/api/files/bin", { ids: [id] }));

  test("a text or composed property of the project, on that type", async () => {
    await newProject();
    const scene = await newDef("Scene", {}), take = await newDef("Take", { field: "number" }), code = await newDef("Code", { attached: [{ type: "set" }] }), gone = await newDef("Gone", {}), id = await newDef("ID", composed([{ property: scene }]));
    await bin(gone);
    expect((await naming({ shownAs: "Scene" }, 400)).error).toMatch(/by its id/);
    expect((await naming({ shownAs: uuid() }, 400)).error).toMatch(/not in this project/);
    expect((await naming({ shownAs: gone }, 400)).error).toMatch(/not in this project/);
    expect((await naming({ shownAs: code }, 400)).error).toMatch(/"Code" is not on shots/);
    expect((await naming({ shownAs: take }, 400)).error).toMatch(/"Take" is neither a text nor a composed/);
    const n = await naming({ shownAs: scene });
    await naming({ shownAs: id }, 200, n.id);
    expect((await list("&type=naming&body=1"))[0].body).toEqual({ for: "shot", pattern: "{type} {counter}", digits: 3, shownAs: id });
    // Back to the name.
    await naming({}, 200, n.id);
    expect((await list("&type=naming&body=1"))[0].body).toEqual({ for: "shot", pattern: "{type} {counter}", digits: 3 });
  });

  test("one whose property is deleted later stays, and the pattern can still change", async () => {
    await newProject();
    const scene = await newDef("Scene", {}), n = await naming({ shownAs: scene });
    await bin(scene);
    await naming({ shownAs: scene, pattern: "S{counter}" }, 200, n.id);
    expect((await put(uuid(), { type: "shot", project_id: project }, 201)).file.name).toBe("S001");
  });

  test("a label made from itself through a reference is refused, from either side", async () => {
    await newProject();
    const before = await newDef("Before", { field: "reference", targets: ["shot"] }), id = await newDef("ID", composed([{ property: before }, "+"]));
    expect((await naming({ shownAs: id }, 400)).error).toMatch(/made from itself: ID → Before → ID/);
    await put(before, { body: defBody({ field: "reference", targets: ["set"] }) }, 200);
    await naming({ shownAs: id });
    expect((await put(before, { body: defBody({ field: "reference", targets: ["shot"] }) }, 400)).error).toMatch(/made from itself/);
  });

  test("the search finds a file by its name, its label and the label of a file it refers to", async () => {
    await newProject();
    const set = await newDef("Set", SET), code = await newDef("Code", { attached: [{ type: "set" }] }), a = await shot("One"), pier = uuid();
    await put(pier, { type: "set", project_id: project, name: "Pier" }, 201);
    await setProps(pier, { [code]: "PR-7" });
    await setProps(a, { [set]: [pier] });
    const found = async (q: string) => (await list(`&q=${encodeURIComponent(q)}`)).map((f) => f.name).sort();
    expect(await found("pr-7")).toEqual(["Pier"]);
    await naming({ for: "set", shownAs: code });
    expect(await found("pr-7")).toEqual(["One", "Pier"]);
    expect(await found("pier")).toEqual(["Pier"]);
  });
});

describe("a definition that changes", () => {
  type Conflicts = { error: string; conflicts: { id: string; name: string; type: string; value: unknown; parent?: unknown; binned: boolean }[] };
  const change = (id: string, body: Record<string, unknown>, values?: Record<string, unknown>, status = 200) => ok<Conflicts>(api(u.token, "PUT", `/api/files/${id}`, { body: defBody(body), ...(values ? { values } : {}) }), status);
  const held = async () => Object.fromEntries((await list("&type=shot&values=1")).map((f) => [f.id, f.values!]));
  const fieldOf = async (id: string) => (await list("&type=property&body=1")).find((f) => f.id === id)!.body!.field;

  test("keeps values of renamed options; those of a removed one are cleared only when the save says so", async () => {
    await newProject();
    await newDef("Shot size", choice("EWS", "WS", "MS"));
    const d = await defs();
    const size = d["Shot size"];
    const options = size.body!.options as { id: string; label: string; color: number }[];
    const a = await shot(), b = await shot();
    await setProps(a, { [size.id]: options[0].id });
    await setProps(b, { [size.id]: options[1].id });
    const next = options.slice(1).map((o, i) => (i === 0 ? { ...o, label: "Wide" } : o));
    await ok(api(u.token, "PUT", `/api/files/${size.id}`, { body: { ...size.body, options: next } }), 409);
    expect(await held()).toEqual({ [a]: { [size.id]: options[0].id }, [b]: { [size.id]: options[1].id } });
    await ok(api(u.token, "PUT", `/api/files/${size.id}`, { body: { ...size.body, options: next }, values: { [a]: null } }), 200);
    const vals = Object.fromEntries((await list("&type=shot&values=1")).map((f) => [f.id, f.values]));
    expect(vals[a]).toEqual({});
    expect(vals[b]).toEqual({ [size.id]: options[1].id });
  });

  test("converts what loses nothing, without being asked", async () => {
    await newProject();
    const opts = choice("Day", "Night").options;
    const time = await newDef("Time", { field: "multi", options: opts });
    const s = await shot();
    await setProps(s, { [time]: ["night"] });
    await change(time, { field: "choice", options: opts });
    expect((await held())[s]).toEqual({ [time]: "night" });
    await change(time, { field: "multi", options: opts });
    expect((await held())[s]).toEqual({ [time]: ["night"] });
    await change(time, {});
    expect((await held())[s]).toEqual({ [time]: "Night" });
    await setProps(s, { [time]: "35" });
    await change(time, { field: "number" });
    expect((await held())[s]).toEqual({ [time]: 35 });
  });

  test("a value that would lose something stops the save; the settled values go with it", async () => {
    await newProject();
    const opts = choice("Day", "Night").options;
    const time = await newDef("Time", { field: "multi", options: opts });
    const a = await shot("A"), b = await shot("B"), c = await shot("C");
    await setProps(a, { [time]: ["day", "night"] });
    await setProps(b, { [time]: ["night", "day"] });
    await setProps(c, { [time]: ["day"] });
    // A file in the recycle bin keeps its values too.
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [b] }), 200);
    const single = { field: "choice", options: opts };
    const no = await change(time, single, undefined, 409);
    expect(no.error).toMatch(/Time.*2 files/);
    expect(no.conflicts).toEqual([
      { id: a, name: "A", type: "shot", binned: false, value: ["day", "night"] },
      { id: b, name: "B", type: "shot", binned: true, value: ["night", "day"] },
    ]);
    expect(await fieldOf(time)).toBe("multi");
    // One settled only: the other still stops it, and nothing was written.
    expect((await change(time, single, { [a]: "night" }, 409)).conflicts.map((x) => x.id)).toEqual([b]);
    expect((await held())[a]).toEqual({ [time]: ["day", "night"] });
    await change(time, single, { [a]: "night", [b]: null });
    expect(await fieldOf(time)).toBe("choice");
    await ok(api(u.token, "POST", "/api/files/restore", { ids: [b] }), 200);
    expect(await held()).toEqual({ [a]: { [time]: "night" }, [b]: {}, [c]: { [time]: "day" } });
  });

  test("settled values are checked strictly, and nothing is saved when one is wrong", async () => {
    await newProject();
    const note = await newDef("Note", {});
    const a = await shot("A"), plain = await shot("B");
    await setProps(a, { [note]: "35 mm" });
    expect((await change(note, { field: "number" }, { [a]: "35" }, 400)).error).toMatch(/Note.*A.*a number/);
    expect((await change(note, { field: "number" }, { [uuid()]: 1 }, 400)).error).toMatch(/not in this project/);
    await ok(api(u.token, "PUT", `/api/files/${note}`, { body: defBody({ field: "number" }), values: [35] }), 400);
    expect((await ok<{ error: string }>(api(u.token, "PUT", `/api/files/${note}`, { name: "Notes", values: { [a]: 1 } }), 400)).error).toMatch(/changed body/);
    expect((await held())[a]).toEqual({ [note]: "35 mm" });
    // A file without a value gets none.
    await change(note, { field: "number" }, { [a]: 35, [plain]: 1 });
    expect(await held()).toEqual({ [a]: { [note]: 35 }, [plain]: {} });
  });

  test("several files to one: which one stays is settled, and the uses follow", async () => {
    await newProject();
    const cast = await newDef("Cast", { field: "reference", targets: [], many: true });
    const s = await shot("S"), one = await shot("One"), two = await shot("Two");
    await setProps(s, { [cast]: [one, two] });
    const single = { field: "reference", targets: [], many: false };
    await change(cast, single, undefined, 409);
    expect((await change(cast, single, { [s]: [uuid()] }, 400)).error).toMatch(/not in this project/);
    await change(cast, single, { [s]: [two] });
    expect((await held())[s]).toEqual({ [cast]: [two] });
    const uses = async (id: string) => (await ok<{ uses: { id: string }[] }>(api(u.token, "GET", `/api/files/${id}/uses`))).uses.map((x) => x.id);
    expect(await uses(one)).toEqual([]);
    expect(await uses(two)).toEqual([s]);
    // No reference any more: it stops counting as a use.
    await change(cast, {}, { [s]: "Two" });
    expect(await uses(two)).toEqual([]);
  });

  test("a changed map is a conflict of the choice itself; what depends on a changed parent follows it", async () => {
    await newProject();
    const lines = choice("U1", "U4").options, stops = choice("Kudamm", "Nolle").options;
    const line = await newDef("Line", { field: "choice", options: lines });
    const map = { u1: ["kudamm"], u4: ["nolle", "kudamm"] };
    const station = await newDef("Station", { field: "choice", options: stops, dependsOn: { property: line, map } });
    const s = await shot("S"), t = await shot("T");
    await setProps(s, { [line]: "u4", [station]: "nolle" });
    await setProps(t, { [line]: "u4", [station]: "kudamm" });
    const narrowed = { field: "choice", options: stops, dependsOn: { property: line, map: { ...map, u4: ["kudamm"] } } };
    expect((await change(station, narrowed, undefined, 409)).conflicts).toEqual([{ id: s, name: "S", type: "shot", binned: false, value: "nolle", parent: "u4" }]);
    expect((await change(station, narrowed, { [s]: "nolle" }, 400)).error).toMatch(/fits the property it depends on/);
    // The parent loses an option: moved to U1, which does not allow Nolle.
    await change(line, { field: "choice", options: lines.slice(0, 1) }, { [s]: "u1", [t]: "u1" });
    expect(await held()).toEqual({ [s]: { [line]: "u1" }, [t]: { [line]: "u1", [station]: "kudamm" } });
  });

  test("purged, its values and the references they kept go with it", async () => {
    await newProject();
    await newDef("Set", SET);
    const d = await defs();
    const set = d.Set;
    await ok(api(u.token, "PUT", `/api/files/${set.id}`, { body: { ...set.body, targets: [] } }), 200);
    const a = await shot(), b = await shot();
    await setProps(a, { [set.id]: [b] });
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [set.id] }), 200);
    await ok(api(u.token, "POST", "/api/files/purge", { ids: [set.id] }), 200);
    expect((await ok<{ uses: unknown[] }>(api(u.token, "GET", `/api/files/${b}/uses`))).uses).toEqual([]);
    expect((await list("&type=shot&values=1")).find((f) => f.id === a)!.values).toEqual({});
  });
});

describe("names", () => {
  test("come from the type's pattern with a counter per project and type", async () => {
    await newProject();
    expect((await list("&type=shot")).length).toBe(0);
    const a = await shot(), b = await shot();
    expect((await list("&type=shot")).map((f) => f.name)).toEqual(["Shot 001", "Shot 002"]);
    await put(uuid(), { type: "naming", project_id: project, name: "Shots", container: await settings(), body: { for: "shot", pattern: "SH-{counter}", digits: 2 } }, 201);
    await shot();
    // A broken pattern is not used.
    await put(uuid(), { type: "naming", project_id: project, name: "Photos", container: await settings(), body: { for: "photo", pattern: "{nope}", digits: 2 } }, 201);
    const p = await addPhoto(u.token, project);
    expect((await list("&type=shot")).map((f) => f.name)).toEqual(["SH-03", "Shot 001", "Shot 002"]);
    expect((await list("&type=photo")).find((f) => f.id === p)!.name).toBe("Photo 0001");
    void a; void b;
  });
  test("the next one can be looked at without using up a number (#548)", async () => {
    await newProject();
    const peek = async (type: string) => (await ok<{ name: string }>(api(u.token, "GET", `/api/projects/${project}/next-name?type=${type}`))).name;
    expect(await peek("collection")).toBe("Collection 001");
    expect(await peek("collection")).toBe("Collection 001");
    const id = uuid();
    await put(id, { type: "collection", project_id: project }, 201);
    expect((await list("&type=collection")).find((f) => f.id === id)!.name).toBe("Collection 001");
    expect(await peek("collection")).toBe("Collection 002");
    await ok(api(u.token, "GET", `/api/projects/${project}/next-name?type=nope`), 400);
  });
});

describe("a copy", () => {
  test("takes its values; a reference to a file copied along points at the copy", async () => {
    await newProject();
    await newDef("Set", SET);
    await newDef("Lens", {});
    const d = await defs();
    const set = d.Set;
    await ok(api(u.token, "PUT", `/api/files/${set.id}`, { body: { ...set.body, targets: [] } }), 200);
    const folder = uuid();
    await put(folder, { type: "folder", project_id: project, name: "Day 1" }, 201);
    const inner = uuid(), target = uuid();
    await put(inner, { type: "shot", project_id: project, container: folder }, 201);
    await put(target, { type: "shot", project_id: project, container: folder }, 201);
    await setProps(inner, { [set.id]: [target], [d.Lens.id]: "50mm" });
    const copy = uuid();
    await ok(api(u.token, "POST", `/api/files/${folder}/duplicate`, { id: copy }), 201);
    const copies = (await list(`&container=${copy}&values=1`));
    const copiedTarget = copies.find((f) => !(set.id in f.values!))!;
    const copiedInner = copies.find((f) => set.id in f.values!)!;
    expect(copiedInner.values).toEqual({ [set.id]: [copiedTarget.id], [d.Lens.id]: "50mm" });
  });
});
