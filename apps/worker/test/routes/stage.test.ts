import { expect, test } from "vitest";
import { api, newUser, ok, png, putRender, uuid } from "./helpers.ts";
import { emptyStage } from "@openclapper/model";

test("Stage files are editable project content with locked pictures", async () => {
  const { token } = await newUser(),
    project = uuid(),
    stage = uuid(),
    path = "/api/files/" + stage;
  await ok(api(token, "PUT", "/api/projects/" + project, { name: "Location scout" }), 201);
  await ok(api(token, "PUT", path, { type: "stage", project_id: project, name: "Bunker" }), 201);
  const { file } = await ok<{ file: { body: unknown } }>(api(token, "GET", path));
  expect(file.body).toEqual(emptyStage());
  await ok(api(token, "PUT", path, { body: { ...emptyStage(), items: [] } }), 400);
  await ok(
    api(token, "PUT", "/api/files/" + uuid(), { type: "location", project_id: project, refs: [{ kind: "content", to: stage }] }),
    201,
  );
  await ok(api(token, "POST", path + "/lock", { holder: "window-one" }));
  await ok(api(token, "PUT", path, { body: emptyStage() }), 423);
  await ok(putRender(token, stage, "thumbnail", png(), { "x-lock-holder": "window-one" }), 201);
});
