/**
 * Photos (step B2, #374): what is known about a photo, its three images each on its own, delivery in
 * three sizes, retries that change nothing, copies that share the stored images, and purge that
 * removes them only with the last photo using them.
 */
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, test } from "vitest";
import { addPhoto, api, folderBody, jpeg, newUser, ok, png, putImage, runCron, uuid, type User } from "./helpers.ts";

interface PhotoFile { id: string; name: string; container: string | null; body: { exif: Record<string, unknown>; readout: Record<string, string> }; photo: { origin: string; taken_at: string; width: number; height: number; stored: Record<string, number | null>; angle_of_view: { horizontal: number; vertical: number; source: string } | null; readout: Record<string, string> | null } }

let u: User, project: string;
beforeAll(async () => {
  u = await newUser();
  project = uuid();
  await ok(api(u.token, "PUT", `/api/projects/${project}`, { name: "Photos" }), 201);
});
const objects = (prefix: string) => env.SHOTS_BUCKET.list({ prefix }).then((r) => r.objects.map((o) => o.key).sort());
const meta = (extra: Record<string, unknown> = {}) => ({ project_id: project, origin: "capture", media_type: "image/jpeg", taken_at: "2026-11-02T09:30:00+01:00", width: 3000, height: 4000, ...extra });
const one = async (id: string) => (await ok<{ file: PhotoFile }>(api(u.token, "GET", `/api/files/${id}`))).file;

describe("adding a photo", () => {
  test("what is known comes first; the angle of view is computed from the EXIF; sent again it changes nothing", async () => {
    const id = uuid();
    const made = await ok<{ file: PhotoFile }>(api(u.token, "PUT", `/api/photos/${id}`, meta({ name: "IMG_0142", exif: { FocalLengthIn35mmFilm: 24, Make: "Google", Bad: { x: 1 } }, readout: { make: "Google", model: "Pixel 9", owner: "x" } })), 201);
    expect(made.file).toMatchObject({ name: "IMG_0142", type: "photo", body: { exif: { FocalLengthIn35mmFilm: 24, Make: "Google" }, readout: { make: "Google", model: "Pixel 9" } } });
    expect(made.file.photo).toMatchObject({ origin: "capture", taken_at: "2026-11-02T08:30:00.000Z", width: 3000, height: 4000, stored: { thumbnail: null, preview: null, original: null } });
    expect(made.file.photo.angle_of_view?.source).toBe("exif-35mm");
    expect(made.file.photo.angle_of_view!.vertical).toBeGreaterThan(made.file.photo.angle_of_view!.horizontal);
    const again = await ok<{ file: PhotoFile }>(api(u.token, "PUT", `/api/photos/${id}`, meta({ name: "Something else", width: 10, height: 10 })), 200);
    expect(again.file.name).toBe("IMG_0142");
    expect(again.file.photo.width).toBe(3000);
  });

  test("without usable EXIF there is no angle of view; without a time it is the time of the import", async () => {
    const id = uuid();
    const f = (await ok<{ file: PhotoFile }>(api(u.token, "PUT", `/api/photos/${id}`, meta({ origin: "import", taken_at: "not a date", exif: {} })), 201)).file;
    expect(f.photo.angle_of_view).toBeNull();
    expect(f.photo.readout).toEqual(f.body.readout);
    expect(Date.now() - Date.parse(f.photo.taken_at)).toBeLessThan(60_000);
  });

  test("a folder or collection that is gone is dropped, not refused (never lose a capture)", async () => {
    const coll = uuid(), gone = uuid(), photos = (await ok<{ files: { id: string; fixed: string | null }[] }>(api(u.token, "GET", `/api/files?project_id=${project}&type=folder`))).files.find((f) => f.fixed === "photo")!.id;
    await ok(api(u.token, "PUT", `/api/files/${coll}`, { type: "collection", project_id: project, name: "Day 1" }), 201);
    expect((await ok<{ file: PhotoFile }>(api(u.token, "PUT", `/api/photos/${uuid()}`, meta({ container: coll })), 201)).file.container).toBe(coll);
    expect((await ok<{ file: PhotoFile }>(api(u.token, "PUT", `/api/photos/${uuid()}`, meta({ container: gone })), 201)).file.container).toBe(photos);
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [coll] }));
    expect((await ok<{ file: PhotoFile }>(api(u.token, "PUT", `/api/photos/${uuid()}`, meta({ container: coll })), 201)).file.container).toBe(photos);
    // Without a place it starts there too; null is the top level, for a client that means it.
    expect((await ok<{ file: PhotoFile }>(api(u.token, "PUT", `/api/photos/${uuid()}`, meta()), 201)).file.container).toBe(photos);
    expect((await ok<{ file: PhotoFile }>(api(u.token, "PUT", `/api/photos/${uuid()}`, meta({ container: null })), 201)).file.container).toBeNull();
  });

  test("the frame it was taken with is kept as a fact; one that does not fit is dropped, the photo kept", async () => {
    const frame = { kind: "free", format: [24.89, 13.87], multiplier: 1, squeeze: 1, delivery: 2.39, focal: 35, portrait: false, presetName: "Alexa 35" };
    const with_ = (await ok<{ file: PhotoFile & { photo: { frame: unknown } } }>(api(u.token, "PUT", `/api/photos/${uuid()}`, meta({ frame })), 201)).file;
    expect(with_.photo.frame).toEqual(frame);
    const bad = (await ok<{ file: PhotoFile & { photo: { frame: unknown } } }>(api(u.token, "PUT", `/api/photos/${uuid()}`, meta({ frame: { kind: "aspect" } })), 201)).file;
    expect(bad.photo.frame).toBeNull();
  });

  test("what is strict: the project, the origin, the size", async () => {
    await ok(api(u.token, "PUT", `/api/photos/${uuid()}`, meta({ project_id: uuid() })), 400);
    await ok(api(u.token, "PUT", `/api/photos/${uuid()}`, meta({ origin: "drawn" })), 400);
    await ok(api(u.token, "PUT", `/api/photos/${uuid()}`, meta({ width: 0 })), 400);
    // A photo is never made, nor its body changed, through the general file route.
    await ok(api(u.token, "PUT", `/api/files/${uuid()}`, { type: "photo", project_id: project }), 400);
    const id = await addPhoto(u.token, project);
    await ok(api(u.token, "PUT", `/api/files/${id}`, { body: { exif: {}, readout: {} } }), 400);
    expect((await ok<{ file: PhotoFile }>(api(u.token, "PUT", `/api/files/${id}`, { name: "Renamed" }), 200)).file.name).toBe("Renamed");
    // Another file's id is not taken over by a photo.
    const folder = uuid();
    await ok(api(u.token, "PUT", `/api/files/${folder}`, folderBody({ project_id: project }, "F")), 201);
    await ok(api(u.token, "PUT", `/api/photos/${folder}`, meta()), 409);
  });
});

describe("frames", () => {
  type Framed = PhotoFile & { photo: { frame: unknown; frames: unknown[]; taken_hidden: boolean } };
  const put = (id: string, body: unknown, status = 200) => ok<{ file: Framed }>(api(u.token, "PUT", `/api/photos/${id}/frames`, body), status);
  const wide = { id: "f1", name: "Wide", color: 2, kind: "aspect", aspect: 2.39, size: 0.8, portrait: false, cx: 0.5, cy: 0.4, visible: true };
  const taken = { kind: "aspect", aspect: 1.85, size: 1, portrait: false };

  test("a photo keeps its frames beside its facts; sending the photo again leaves them alone", async () => {
    const id = uuid(), sent = meta({ frame: taken, exif: { Make: "Google" }, readout: { make: "Google" } });
    expect((await ok<{ file: Framed }>(api(u.token, "PUT", `/api/photos/${id}`, sent), 201)).file.photo).toMatchObject({ frame: taken, frames: [], taken_hidden: false });
    expect((await put(id, { frames: [wide], taken_hidden: true })).file).toMatchObject({ body: { exif: { Make: "Google" }, readout: { make: "Google" }, frames: [wide] }, photo: { frame: taken, frames: [wide], taken_hidden: true } });
    // Whether the frame it was taken with is hidden stays when it is not sent.
    expect((await put(id, { frames: [] })).file.photo).toMatchObject({ frame: taken, frames: [], taken_hidden: true });
    await put(id, { frames: [wide], taken_hidden: false });
    expect((await ok<{ file: Framed }>(api(u.token, "PUT", `/api/photos/${id}`, sent), 200)).file.photo.frames).toEqual([wide]);
    // A list without bodies has them too: a client need not read each photo.
    const { files } = await ok<{ files: Framed[] }>(api(u.token, "GET", `/api/files?project_id=${project}&type=photo`));
    const listed = files.find((f) => f.id === id)!;
    expect(listed.body).toBeUndefined();
    expect(listed.photo).toMatchObject({ frames: [wide], taken_hidden: false });
  });

  test("what is refused: frames that do not fit, a photo in the bin, a file that is no photo", async () => {
    const id = await addPhoto(u.token, project);
    for (const body of [{}, { frames: [{ ...wide, kind: "circle" }] }, { frames: [wide, wide] }, { frames: [{ ...wide, id: "taken" }] }, { frames: [wide], taken_hidden: "yes" }]) await put(id, body, 400);
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [id] }));
    await put(id, { frames: [wide] }, 409);
    const folder = uuid();
    await ok(api(u.token, "PUT", `/api/files/${folder}`, folderBody({ project_id: project }, "F2")), 201);
    await put(folder, { frames: [] }, 404);
  });

  test("a preset's lens a photo's frame uses stays, also through a copy; without the frame it is free", async () => {
    const id = await addPhoto(u.token, project), p = uuid(), copy = uuid();
    const preset = { format: [36, 24], formatName: null, multiplier: 1, squeeze: 1, delivery: null, lenses: { kind: "primes", primes: [24, 35] }, archived: false };
    await ok(api(u.token, "PUT", `/api/files/${p}`, { type: "preset", project_id: project, name: "FF", body: preset }), 201);
    const { aspect: _a, size: _s, ...rest } = wide, only24 = { body: { ...preset, lenses: { kind: "primes", primes: [24] } } };
    await put(id, { frames: [{ ...rest, kind: "preset", preset: p, focal: 35 }] });
    const dup = await ok<{ file: Framed }>(api(u.token, "POST", `/api/files/${id}/duplicate`, { id: copy }), 201);
    expect(dup.file.photo.frames).toHaveLength(1);
    await put(id, { frames: [] });
    await ok(api(u.token, "PUT", `/api/files/${p}`, only24), 400);
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [p] }), 409);
    await put(copy, { frames: [] });
    await ok(api(u.token, "PUT", `/api/files/${p}`, only24), 200);
  });
});

describe("images", () => {
  test("each image on its own, in any order; stored once; the type from the bytes", async () => {
    const id = uuid();
    await ok(api(u.token, "PUT", `/api/photos/${id}`, meta()), 201);
    await ok(api(u.token, "GET", `/api/photos/${id}/image`), 404);
    expect((await ok<{ file: PhotoFile }>(putImage(u.token, id, "preview", jpeg("pre")), 201)).file.photo.stored.preview).toBe(7);
    const again = await ok<{ already: boolean }>(putImage(u.token, id, "preview", jpeg("different")), 200);
    expect(again.already).toBe(true);
    await ok(putImage(u.token, id, "original", png("orig")), 201);
    expect(await objects(`photos/${id}/`)).toEqual([`photos/${id}/original.png`, `photos/${id}/preview.jpg`]);
    const res = await api(u.token, "GET", `/api/photos/${id}/image?size=original`);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await res.arrayBuffer())[0]).toBe(0x89);
    expect(await (await api(u.token, "GET", `/api/photos/${id}/image`)).arrayBuffer().then((b) => b.byteLength)).toBe(7);
    await ok(api(u.token, "GET", `/api/photos/${id}/image?size=thumbnail`), 404);
    await ok(api(u.token, "GET", `/api/photos/${id}/image?size=huge`), 400);
  });

  test("what is refused: not an image, the wrong kind for a preview, too large, empty, another part", async () => {
    const id = uuid();
    await ok(api(u.token, "PUT", `/api/photos/${id}`, meta()), 201);
    await ok(putImage(u.token, id, "preview", new TextEncoder().encode("just text")), 415);
    await ok(putImage(u.token, id, "thumbnail", png()), 415);
    await ok(putImage(u.token, id, "thumbnail", new Uint8Array(0)), 400);
    await ok(putImage(u.token, id, "thumbnail", new Uint8Array([0xff, 0xd8, 0xff, ...new Uint8Array(401 * 1024)])), 413);
    await ok(putImage(u.token, id, "poster" as "preview", jpeg()), 404);
    expect(await objects(`photos/${id}/`)).toEqual([]);
  });

  test("served with its type, an ETag and a year of private caching; conditional requests as HTTP says", async () => {
    const id = await addPhoto(u.token, project);
    const path = `/api/photos/${id}/image?size=thumbnail`;
    const res = await api(u.token, "GET", path);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    const etag = res.headers.get("etag")!;
    await res.arrayBuffer();
    const same = await api(u.token, "GET", path, undefined, { "If-None-Match": etag });
    expect(same.status).toBe(304);
    await same.arrayBuffer();
    await ok(api(u.token, "GET", path, undefined, { "If-Match": '"else"' }), 412);
    await ok(api(null, "GET", path), 401);
  });
});

describe("copies and purge", () => {
  test("a copy shares the stored images; they go only with the last photo using them", async () => {
    const id = await addPhoto(u.token, project);
    const copy = (await ok<{ file: PhotoFile & { id: string } }>(api(u.token, "POST", `/api/files/${id}/duplicate`, { id: uuid() }), 201)).file;
    expect(copy.photo.stored).toEqual((await one(id)).photo.stored);
    expect(await objects(`photos/${copy.id}/`)).toEqual([]);
    expect((await api(u.token, "GET", `/api/photos/${copy.id}/image`)).status).toBe(200);
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [id] }));
    await ok(api(u.token, "POST", "/api/files/purge", { ids: [id] }));
    expect(await objects(`photos/${id}/`)).toHaveLength(3);
    expect((await api(u.token, "GET", `/api/photos/${copy.id}/image?size=original`)).status).toBe(200);
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [copy.id] }));
    await ok(api(u.token, "POST", "/api/files/purge", { ids: [copy.id] }));
    expect(await objects(`photos/${id}/`)).toEqual([]);
  });

  test("a binned collection's photos are purged with it, by hand or by the cron", async () => {
    const coll = uuid();
    await ok(api(u.token, "PUT", `/api/files/${coll}`, { type: "collection", project_id: project, name: "Old" }), 201);
    const id = await addPhoto(u.token, project, uuid(), { container: coll });
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [coll] }));
    await env.DB.prepare("UPDATE files SET deleted_at = ?1 WHERE id IN (?2, ?3)").bind(new Date(Date.now() - 31 * 86_400_000).toISOString(), coll, id).run();
    await runCron();
    expect(await objects(`photos/${id}/`)).toEqual([]);
    expect(await env.DB.prepare("SELECT 1 FROM photos WHERE file_id = ?1").bind(id).first()).toBeNull();
  });
});

describe("lists", () => {
  test("photos come with their facts; a list can be paged", async () => {
    const p = uuid();
    await ok(api(u.token, "PUT", `/api/projects/${p}`, { name: "Paged" }), 201);
    for (let i = 0; i < 3; i++) await addPhoto(u.token, p, uuid(), { name: `P${i}` });
    const first = await ok<{ files: PhotoFile[]; more: boolean }>(api(u.token, "GET", `/api/files?project_id=${p}&type=photo&limit=2`));
    expect(first.files.map((f) => f.name)).toEqual(["P0", "P1"]);
    expect(first.more).toBe(true);
    expect(first.files[0].photo.stored.preview).toBeGreaterThan(0);
    const rest = await ok<{ files: PhotoFile[]; more: boolean }>(api(u.token, "GET", `/api/files?project_id=${p}&type=photo&limit=2&offset=2`));
    expect([rest.files.map((f) => f.name), rest.more]).toEqual([["P2"], false]);
  });
});
