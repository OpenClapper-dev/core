import { readShots, shotFromCamera } from "./shots.js";
import { shotPanel, showShot } from "./review.jsx";
import { mountStage } from "./shell.jsx";
import { placement, refresh, packScene } from "./placements.js";
import { aimAt } from "./practical.js";
import { poses, eyeDistance, eyesOf } from "./blocking.js";
import {
  formats,
  applyPreset,
  focusModel,
  framing,
  readPreset,
} from "./optics.js";
import { focalsOf } from "@openclapper/model";
import { looks, controls, readLook } from "./cinema.js";
import { finishes, finishFor } from "./surfaces.js";
import { nightBunker, bunker, vault, steelDoor, scaffold } from "./bunker.js";
import { openingFor } from "./walls.js";

import { room, bar, prop, readDocument } from "./model.js";
import { viewport } from "./renderer.js";
import { angleOfViewDeg } from "@openclapper/fov-math";

export function editor(
  root,
  { initial, onChange, presets = [], project = false } = {},
) {
  let drawing = false,
    lighting = readLook(initial?.lighting);
  mountStage(root);
  const signal = new AbortController();
  const current = () => ({ ...packScene(items, lighting), shots, active });
  let closed = false;
  function notify() {
    if (onChange && !closed) onChange(current());
  }
  const $ = (id) => root.getElementById(id);
  let shots = readShots(initial?.shots);
  let items = initial ? readDocument(initial) : bar(),
    active = initial
      ? items[initial.active]?.kind === "camera"
        ? initial.active
        : items.findIndex((o) => o.kind === "camera")
      : items.length - 2,
    selected = active,
    mode = "Orbit",
    tool = "translate";
  const past = [],
    future = [];
  const view = viewport(
    $("stage"),
    $("preview"),
    select,
    (patch) => edit((o) => Object.assign(o, patch)),
    append,
  );
  const scalable = (o) =>
    o.kind === "instance" ||
    o.kind === "haze" ||
    (o.kind === "prop" && !o.actor);
  function select(index) {
    selected = index;
    if (items[index].kind === "camera") active = index;
    if (!scalable(items[index]) && tool === "scale") tool = "translate";
    render();
  }
  function snapshot() {
    return { items, active, selected, lighting, shots };
  }
  function restore(s) {
    if (s.lighting !== lighting) loadLook(s.lighting);
    shots = s.shots;
    items = s.items;
    active = s.active;
    select(s.selected);
    notify();
  }
  function remember(previous = snapshot()) {
    past.push(previous);
    if (past.length > 60) past.shift();
    future.length = 0;
    $("undo").disabled = false;
    $("redo").disabled = true;
  }
  function change(
    data,
    index,
    cam = active,
    nextLook = lighting,
    nextShots = shots,
  ) {
    try {
      const next = readDocument({ version: 1, type: "scene", items: data });
      remember();
      restore({
        items: next,
        selected: index,
        active: cam,
        lighting: nextLook,
        shots: nextShots,
      });
      return true;
    } catch (e) {
      alert(e.message);
      render();
    }
  }
  function edit(fn) {
    const data = items.slice();
    data[selected] = structuredClone(items[selected]);
    try {
      fn(data[selected]);
    } catch (e) {
      alert(e.message);
      render();
      return;
    }
    change(data, selected);
  }
  function history(from, to) {
    if (from.length) {
      view.restart();
      to.push(snapshot());
      restore(from.pop());
    }
  }
  $("undo").onclick = () => history(past, future);
  $("redo").onclick = () => history(future, past);
  function append(o) {
    return change([...items, o], items.length);
  }
  function duplicate() {
    const o = structuredClone(items[selected]);
    o.position[0] += 0.6;
    if (o.actor) for (const m of o.actor.marks) m.position[0] += 0.6;
    o.name += " copy";
    delete o.cutaway;
    append(o);
  }
  function remove() {
    if (items[selected].kind === "camera" && $("camera").length === 1) return;
    const next = items.filter((_, i) => i !== selected);
    const cam =
      selected === active
        ? next.findIndex((o) => o.kind === "camera")
        : active - Number(selected < active);
    change(next, cam, cam);
  }
  function button(text, action, active = false) {
    const b = document.createElement("button");
    b.textContent = text;
    b.onclick = action;
    b.classList.add("oc-btn", "oc-btn--sm");
    b.classList.toggle("active", active);
    return b;
  }
  function field(name, type, value, set) {
    const label = document.createElement("label");
    label.textContent = name;
    const input = document.createElement("input");
    input.type = type;
    input.value = value;
    input.step = "0.01";
    input.setAttribute("aria-label", name);
    input.onchange = () =>
      edit((o) =>
        set(o, type === "number" ? input.valueAsNumber : input.value),
      );
    $("inspector").append(label, input);
    return input;
  }
  function choice(name, options, value, onchange) {
    const label = document.createElement("label");
    label.textContent = name;
    const picker = document.createElement("select");
    picker.setAttribute("aria-label", name);
    for (const [key, text] of options) picker.add(new Option(text, key));
    picker.value = value;
    picker.onchange = () => onchange(picker.value);
    $("inspector").append(label, picker);
    return picker;
  }
  function cameraInspector(o) {
    const presets = [...available, ...formats];
    if (
      o.preset &&
      !presets.some((p) => JSON.stringify(p) === JSON.stringify(o.preset))
    )
      presets.unshift(o.preset);
    const index = presets.findIndex(
      (p) => JSON.stringify(p) === JSON.stringify(o.preset),
    );
    choice(
      "Optics",
      [[-1, "Manual gate"], ...presets.map((p, i) => [i, p.name])],
      index,
      (v) =>
        edit((obj) => {
          if (v === "-1") {
            delete obj.preset;
            return;
          }
          applyPreset(obj, presets[v]);
        }),
    );
    if (o.preset) {
      const b = o.preset.body;
      choice(
        "Lens · mm",
        focalsOf(b.lenses).map((n) => [n, n + " mm"]),
        o.lens,
        (v) => edit((obj) => (obj.lens = +v)),
      );
      const info = document.createElement("p");
      info.textContent =
        b.format.join(" × ") +
        " mm · " +
        b.multiplier +
        "× multiplier · " +
        b.squeeze +
        "× squeeze";
      $("inspector").append(info);
    } else {
      field("Lens · mm", "number", o.lens, (obj, v) => (obj.lens = v)).step = 1;
      field(
        "Active sensor width · mm",
        "number",
        o.width,
        (obj, v) => (obj.width = v),
      );
      field(
        "Frame aspect ratio",
        "number",
        o.aspect,
        (obj, v) => (obj.aspect = v),
      );
    }
    const defaults = {
      ...o,
      focus:
        o.focus ??
        Math.max(3, (o.lens * (o.preset?.body.multiplier ?? 1)) / 1000 + 1),
      aperture: o.aperture ?? 2.8,
    };
    function set(key) {
      return (obj, v) =>
        Object.assign(obj, {
          focus: defaults.focus,
          aperture: defaults.aperture,
          [key]: v,
        });
    }
    field("Focus · m", "number", defaults.focus, set("focus"));
    field("Aperture · f/", "number", defaults.aperture, set("aperture")).step =
      0.1;
    const toggle = button(
      "Depth preview",
      () => edit((obj) => set("dof")(obj, !o.dof)),
      !!o.dof,
    );
    toggle.disabled = ["Progressive", "Compare45"].includes(
      $("fidelity").value,
    );
    if (toggle.disabled)
      toggle.title = "Use a real-time fidelity level to preview depth";
    $("inspector").append(toggle);
    const limits = focusModel(defaults);
    const info = document.createElement("p");
    info.textContent =
      "Estimated sharp range " +
      limits.near.toFixed(2) +
      " – " +
      (Number.isFinite(limits.far) ? limits.far.toFixed(2) : "∞") +
      " m";
    $("inspector").append(info);
    const lensButton = button("Compare lenses", () => compareLenses(o));
    lensButton.disabled =
      $("fidelity").value.startsWith("Compare") ||
      $("fidelity").value === "Progressive";
    if (lensButton.disabled)
      lensButton.title = "Choose a single real-time fidelity level";
    $("inspector").append(lensButton);
  }
  function compareLenses(cam) {
    const dialog = $("lensDialog");
    const grid = $("lensGrid");
    grid.replaceChildren();
    const list = cam.preset
      ? focalsOf(cam.preset.body.lenses)
      : Array.from(new Set([16, 24, 28, 35, 50, 85, 105, 135, cam.lens])).sort(
          (a, b) => a - b,
        );
    const index = list.indexOf(cam.lens);
    for (const initial of [
      cam.lens,
      list[index + 1] ?? list[index - 1] ?? cam.lens,
    ]) {
      const column = document.createElement("div");
      const lens = document.createElement("select");
      lens.setAttribute(
        "aria-label",
        grid.children.length ? "Right lens" : "Left lens",
      );
      for (const n of list) lens.add(new Option(n + " mm", n));
      lens.value = initial;
      const image = document.createElement("img");
      const caption = document.createElement("p");
      const use = button("Use lens", () => {
        dialog.close();
        edit((obj) => (obj.lens = +lens.value));
      });
      lens.onchange = () => {
        const n = +lens.value;
        const other = {
          ...cam,
          ...(cam.preset ? framing(cam.preset, n) : { lens: n }),
        };
        const valid =
          !other.focus ||
          other.focus * 1000 > n * (other.preset?.body.multiplier ?? 1);
        use.disabled = !valid;
        image.hidden = !valid;
        caption.textContent = valid
          ? angleOfViewDeg(other.width, n).toFixed(1) + "° horizontal"
          : "Increase focus distance for this lens";
        if (valid) image.src = view.still(other);
      };
      column.append(lens, image, caption, use);
      grid.append(column);
      lens.onchange();
    }
    dialog.showModal();
  }
  function actorInspector(o) {
    const a = o.actor,
      panel = $("inspector");
    const set = (key) => (obj, v) => (obj.actor[key] = v);
    choice(
      "Pose",
      poses.map((p) => [p, p]),
      a.pose,
      (v) => edit((obj) => (obj.actor.pose = v)),
    );
    field("Standing height · m", "number", a.height, set("height"));
    field("Eyeline yaw · °", "number", a.gaze, set("gaze")).step = 5;
    const distance = eyeDistance(o, items[active]);
    const focus = button(
      distance > 0
        ? "Focus on eyes · " + distance.toFixed(2) + " m"
        : "Behind camera",
      () => {
        const copy = items.slice();
        copy[active] = {
          ...items[active],
          focus: +distance.toFixed(3),
          aperture: items[active].aperture ?? 2.8,
        };
        change(copy, selected);
      },
    );
    focus.disabled = distance <= 0;
    panel.append(focus);
    const label = document.createElement("h3");
    label.textContent = "Blocking marks";
    panel.append(label);
    const record = button("Add mark", () =>
      edit((obj) =>
        obj.actor.marks.push({
          position: [...obj.position],
          rotation: [...obj.rotation],
          pose: a.pose,
          gaze: a.gaze,
        }),
      ),
    );
    record.disabled = a.marks.length >= 32;
    panel.append(record);
    a.marks.forEach((m, i) => {
      const row = document.createElement("div");
      row.className = "row";
      const jump = button(i + 1 + " · " + m.pose, () =>
        edit((obj) => {
          obj.position = [...m.position];
          obj.rotation = [...m.rotation];
          obj.actor.pose = m.pose;
          obj.actor.gaze = m.gaze;
        }),
      );
      jump.title = m.position.join(", ") + " m";
      row.append(
        jump,
        button("Remove", () => edit((obj) => obj.actor.marks.splice(i, 1))),
      );
      panel.append(row);
    });
    for (const key of ["shirt", "trousers", "skin"])
      field(key, "color", a[key], set(key));
    panel.append(
      button("Export object", () =>
        save({ version: 1, type: "object", item: o }),
      ),
    );
  }
  function inspector(o) {
    const panel = $("inspector");
    panel.replaceChildren();
    field("Name", "text", o.name, (obj, v) => (obj.name = v));
    const tools = document.createElement("div");
    tools.id = "tools";
    for (const [op, title] of [
      ["translate", "Move"],
      ["rotate", "Rotate"],
      ["scale", o.kind === "haze" ? "Dimensions · m" : "Scale"],
    ]) {
      const b = button(
        title,
        () => {
          tool = op;
          render();
        },
        op === tool,
      );
      b.disabled = op === "scale" && !scalable(o);
      tools.append(b);
    }
    panel.append(tools);
    if (o.kind === "wall") wallInspector(o);
    for (const [key, title] of [
      ["position", "Position · m"],
      ["rotation", "Rotation · °"],
      ["scale", "Scale"],
    ]) {
      if (key === "rotation" && o.kind === "wall") {
        field(
          "Yaw · °",
          "number",
          +o.rotation[1].toFixed(4),
          (obj, v) => (obj.rotation[1] = v),
        );
        continue;
      }
      if (key === "scale" && !scalable(o)) continue;
      const label = document.createElement("label");
      label.textContent = title + "  /  X Y Z";
      const row = document.createElement("div");
      row.className = "row";
      panel.append(label, row);
      o[key].forEach((value, i) => {
        const input = document.createElement("input");
        input.type = "number";
        input.step = key === "rotation" ? 1 : 0.05;
        input.value = value;
        input.setAttribute("aria-label", key + " " + "XYZ"[i]);
        input.onchange = () =>
          edit((obj) => (obj[key][i] = input.valueAsNumber));
        row.append(input);
      });
    }
    if (o.kind === "camera") {
      cameraInspector(o);
      if (
        !["Cinematic", "Progressive", "Compare45"].includes($("fidelity").value)
      )
        field(
          "Daylight multiplier",
          "number",
          o.daylight ?? 1,
          (obj, v) => (obj.daylight = v),
        ).step = 0.05;
    } else if (o.kind === "instance") {
      const note = document.createElement("p");
      note.textContent =
        o.source.length +
        " scenery items · " +
        items.filter((m) => m.sourceId === o.sourceId).length +
        " linked placements";
      panel.append(
        note,
        button("Refresh all placements…", () => pickSource(o.sourceId)),
        button("Make independent", () =>
          edit((obj) => (obj.sourceId = crypto.randomUUID())),
        ),
      );
    } else if (o.kind === "haze") {
      field(
        "Density · 0–1",
        "number",
        o.density,
        (obj, v) => (obj.density = v),
      );
      field(
        "Edge fade · 0–50%",
        "number",
        +(o.edge * 100).toFixed(2),
        (obj, v) => (obj.edge = v / 100),
      );
      const note = document.createElement("p");
      note.textContent =
        "Cinematic haze is confined to the volumes in this scene. The Haze slider controls all of them.";
      panel.append(note);
    } else if (o.actor) actorInspector(o);
    else if (o.kind === "light") {
      const mc = o.fixture === "mc";
      choice(
        "Fixture",
        [
          ["point", "Point light"],
          ["spot", "Spotlight"],
          ["mc", "Mini LED panel"],
        ],
        o.fixture ?? "point",
        (value) =>
          edit((obj) => {
            delete obj.fixture;
            obj.spill = false;
            if (value === "mc")
              Object.assign(obj, {
                fixture: value,
                diffuser: true,
                effect: "steady",
                frequency: 5,
                speed: 5,
              });
            if (value === "spot")
              Object.assign(obj, { fixture: value, beam: 45, softness: 0.3 });
          }),
      );
      if (o.fixture) {
        const targets = items.flatMap((item, i) =>
          i === selected || item.kind === "haze" ? [] : [[i, item.name]],
        );
        choice(
          "Aim along +Z",
          [["", "Aim at object…"], ...targets],
          "",
          (id) => {
            if (id !== "")
              edit(
                (obj) =>
                  (obj.rotation = aimAt(
                    obj.position,
                    items[id].actor
                      ? eyesOf(items[id]).eye.toArray()
                      : items[id].position,
                  )),
              );
          },
        );
      }
      if (o.fixture === "spot") {
        field(
          "Beam angle · 5–150°",
          "number",
          o.beam,
          (obj, v) => (obj.beam = v),
        ).step = 1;
        field(
          "Edge softness · 0–100%",
          "number",
          +(o.softness * 100).toFixed(2),
          (obj, v) => (obj.softness = v / 100),
        ).step = 1;
        const note = document.createElement("p");
        note.textContent =
          "Use Cinematic to see the beam. Rotate to aim the light.";
        panel.append(note);
      } else if (mc) {
        const title = document.createElement("label");
        title.textContent = "Aputure MC · 93 × 61 mm · +Z";
        panel.append(
          title,
          button(
            "Silicone diffuser",
            () => edit((obj) => (obj.diffuser = !o.diffuser)),
            o.diffuser,
          ),
          button(
            "Faulty bulb",
            () =>
              edit(
                (obj) =>
                  (obj.effect =
                    o.effect === "steady" ? "faulty_bulb" : "steady"),
              ),
            o.effect === "faulty_bulb",
          ),
        );
        if (o.effect === "faulty_bulb")
          for (const key of ["frequency", "speed"]) {
            const input = field(
              (key === "speed" ? "Speed" : "Frequency") + " · 11 random",
              "number",
              o[key],
              (obj, v) => (obj[key] = v),
            );
            input.min = 1;
            input.max = 11;
            input.step = 1;
          }
      } else {
        const spill = document.createElement("input");
        spill.type = "checkbox";
        spill.checked = !!o.spill;
        spill.onchange = () => edit((obj) => (obj.spill = spill.checked));
        const label = document.createElement("label");
        label.append(spill, " Daylight spill");
        panel.append(label);
      }
      field("Intensity", "number", o.power, (obj, v) => (obj.power = v)).step =
        1;
      field("Light color", "color", o.color, (obj, v) => (obj.color = v));
    } else {
      const caption = document.createElement("label");
      caption.textContent = "Surface · Textured mode";
      const finish = document.createElement("select");
      finish.setAttribute("aria-label", "Surface");
      for (const key of finishes)
        finish.add(new Option(key, key, false, finishFor(o) === key));
      finish.onchange = () => edit((obj) => (obj.finish = finish.value));
      panel.append(caption, finish);
      if (o.kind === "prop")
        for (const c of new Set(o.parts.map((p) => p.color))) {
          field("Material " + c, "color", c, (obj, v) =>
            obj.parts.forEach((p) => {
              if (p.color === c) p.color = v;
            }),
          );
        }
      panel.append(
        button("Export object", () =>
          save({ version: 1, type: "object", item: o }),
        ),
      );
    }
    const actions = document.createElement("div");
    actions.className = "row";
    actions.style.marginTop = "14px";
    const del = button("Delete", remove);
    del.disabled = o.kind === "camera" && $("camera").length === 1;
    actions.append(button("Duplicate", duplicate), del);
    panel.append(actions);
  }
  function updateShots(next) {
    remember();
    shots = next;
    notify();
    render();
  }
  function review(index) {
    const shot = shots[index];
    showShot(root, {
      shot,
      index,
      count: shots.length,
      picture: view.still(shot.camera, true),
      review,
      save: download,
      rename: (name) => {
        if (name && name !== shots[index].name)
          updateShots(shots.map((s, i) => (i === index ? { ...s, name } : s)));
      },
      load: () => append({ ...shot.camera, name: shots[index].name }),
      remove: () => updateShots(shots.filter((s) => s.id !== shot.id)),
    });
  }
  function render() {
    shotPanel(root, {
      shots,
      review,
      create: () => {
        let n = shots.length + 1;
        while (
          shots.some((s) => s.name === "Shot " + String(n).padStart(3, "0"))
        )
          n++;
        updateShots([...shots, shotFromCamera(items[active], n)]);
        review(shots.length - 1);
      },
    });
    $("undo").disabled = !past.length;
    $("redo").disabled = !future.length;
    $("list").replaceChildren();
    $("camera").replaceChildren();
    $("count").textContent = items.length;
    items.forEach((o, i) => {
      const b = button(o.name, () => select(i), i === selected);
      const icon = document.createElement("span");
      icon.textContent = {
        camera: "◩",
        prop: "◇",
        wall: "▰",
        light: "☼",
        haze: "▧",
        instance: "◈",
      }[o.kind];
      b.prepend(icon);
      $("list").append(b);
      if (o.kind === "camera")
        $("camera").add(new Option(o.name, i, false, i === active));
    });
    $("list").children[selected].scrollIntoView({ block: "nearest" });
    const cam = items[active];
    $("info").textContent =
      cam.lens +
      " mm · " +
      +cam.aspect.toFixed(2) +
      ":1 · " +
      angleOfViewDeg(cam.width, cam.lens).toFixed(1) +
      "° horizontal";
    inspector(items[selected]);
    for (const b of $("views").children)
      b.classList.toggle("active", b.textContent === mode);
    $("build").hidden = !drawing;
    $("draw").classList.toggle("active", drawing);
    $("toggle").hidden = mode === "Camera" || drawing;
    $("compare").hidden = mode !== "Camera";
    $("reference").hidden =
      mode !== "Camera" || !$("reference").hasAttribute("src");
    $("hint").textContent =
      mode === "Camera"
        ? "Double-click a surface to focus"
        : mode === "Plan"
          ? "Drag to pan · Scroll to zoom"
          : "Drag to orbit · Right drag to pan · Scroll to zoom";
    if (items.some((o) => o.label === "A · Gap room"))
      $("hint").textContent =
        "Bunkerschanze · Estimated scale" +
        (mode === "Camera"
          ? " · Double-click to focus"
          : " · B–C link and D outline inferred");
    if (drawing)
      $("hint").textContent =
        "Click corners · Centreline lengths · Right drag to pan · Esc to finish";
    $("split45").disabled =
      $("split34").disabled =
      $("split23").disabled =
      $("split").disabled =
        mode !== "Camera";
    if (mode !== "Camera" && $("fidelity").value === "Compare23")
      $("fidelity").value = "Textured";
    if (mode !== "Camera" && $("fidelity").value === "Compare34")
      $("fidelity").value = "Cinematic";
    if (mode !== "Camera" && $("fidelity").value === "Compare45")
      $("fidelity").value = "Progressive";
    $("fx").hidden =
      !items.some((o) => o.effect === "faulty_bulb") ||
      !["Cinematic", "Compare34"].includes($("fidelity").value);
    $("lighting").hidden = ![
      "Progressive",
      "Compare45",
      "Cinematic",
      "Compare34",
    ].includes($("fidelity").value);
    $("textures").hidden = ![
      "Textured",
      "Compare23",
      "Cinematic",
      "Compare34",
      "Progressive",
      "Compare45",
    ].includes($("fidelity").value);
    if (!$("textures").hidden && items.some((o) => o.decal)) ensurePack();

    if (mode !== "Camera" && $("fidelity").value === "Compare")
      $("fidelity").value = "Detailed";
    $("grassControl").hidden =
      $("fidelity").value === "Blockout" ||
      !items.some((o) => o.detail === "bank");
    view.update(
      items,
      selected,
      active,
      mode,
      $("quality").value,
      tool,
      drawing,
      $("fidelity").value,
    );
  }
  for (const b of $("views").children)
    b.onclick = () => {
      drawing = false;
      mode = b.textContent;
      select(mode === "Camera" ? active : selected);
    };
  $("toggle").onclick = () => {
    const hidden = view.toggle();
    $("toggle").textContent = hidden ? "Show preview" : "Hide preview";
  };
  $("quality").onchange = render;
  $("fidelity").onchange = render;
  $("grass").onchange = () => view.grass($("grass").checked);
  $("fraction").oninput = () => view.divide(+$("fraction").value / 100);
  $("stats").onclick = () => {
    const on = $("monitor").hidden;
    $("stats").setAttribute("aria-pressed", String(on));
    $("stats").classList.toggle("active", on);
    view.monitor(on);
  };
  $("camera").onchange = () => select(+$("camera").value);
  for (const name of [
    "Box",
    "Steel door",
    "Vault",
    "Support frame",
    "Wall",
    "Table",
    "Stool",
    "Actor",
    "Camera",
    "Light",
    "Spotlight",
    "Haze volume",
    "Place Stage…",
  ])
    $("add").add(new Option(name, name));
  $("add").onchange = () => {
    const key = $("add").value;
    if (key === "Place Stage…") {
      $("add").value = "";
      pickSource();
      return;
    }
    const kit = {
      "Steel door": [steelDoor, ["Width", "Height"], [1.12, 2.08]],
      Vault: [vault, ["Width", "Depth", "Rise"], [3, 5.5, 0.48]],
      "Support frame": [scaffold, ["Width", "Height"], [1.6, 2.25]],
    }[key];
    if (!kit) append(prop(key));
    else {
      const [make, names, defaults] = kit;
      $("kit-title").textContent = key;
      $("dimensions").replaceChildren();
      names.forEach((name, i) => {
        const label = document.createElement("label");
        label.textContent = name + " · m";
        const input = document.createElement("input");
        Object.assign(input, {
          type: "number",
          name,
          required: true,
          min: 0.2,
          max: 12,
          step: 0.01,
          value: defaults[i],
        });
        label.append(input);
        $("dimensions").append(label);
      });
      $("kit").querySelector("form").onsubmit = (e) => {
        e.preventDefault();
        const values = Array.from(new FormData(e.target).values(), Number);
        if (append(make(...values))) $("kit").close();
      };
      $("kit").showModal();
    }
    $("add").value = "";
  };
  $("reset").onclick = () => {
    clearReference();
    drawing = false;
    mode = "Orbit";
    const data = bar();
    change(data, data.length - 2, data.length - 2, lighting, []);
    view.fit(9, 7);
  };
  function download(href, name) {
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    a.click();
  }
  function save(doc) {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }),
    );
    download(url, "stage-" + doc.type + ".json");
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  $("save").onclick = () => save(current());
  function pickSource(id) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      const before = items;
      try {
        if (file.size > 5000000) throw Error("Maximum file size is 5 MB.");
        const doc = JSON.parse(await file.text());
        if (before !== items)
          throw Error("Scene changed during import. Please try again.");
        if (id) change(refresh(items, id, doc), selected);
        else append(placement(doc, file.name.replace(/\.json$/i, "")));
      } catch (e) {
        alert(e.message);
      }
    };
    input.click();
  }
  $("still").onclick = () => {
    const frame = view.frame();
    if (!frame) return download(view.still(), "frame.png");
    frame.toBlob((blob) => {
      if (!blob) return alert("PNG export failed. Try a smaller render width.");
      const url = URL.createObjectURL(blob);
      download(url, "stage-render.png");
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    });
  };
  $("load").onclick = () => $("file").click();
  $("file").onchange = async () => {
    const file = $("file").files[0];
    $("file").value = "";
    if (!file) return;
    try {
      if (file.size > 5000000) throw Error("Maximum file size is 5 MB.");
      const doc = JSON.parse(await file.text());
      if (doc?.type === "preset" || doc?.format || doc?.body?.format) {
        select(active);
        edit((obj) => applyPreset(obj, doc));
        return;
      }
      const data = readDocument(doc);
      if (doc.type === "object") append(data[0]);
      else {
        drawing = false;
        clearReference();
        const cam =
          data[doc.active]?.kind === "camera"
            ? doc.active
            : data.findIndex((o) => o.kind === "camera");
        change(data, cam, cam, readLook(doc.lighting), readShots(doc.shots));
      }
    } catch (e) {
      alert(e.message);
    }
  };
  root.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && drawing && !$("room").open) {
        $("finish").click();
        return;
      }
      if (
        root.querySelector("dialog[open]") ||
        e.target.matches("input,select")
      )
        return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        $(e.shiftKey ? "redo" : "undo").click();
      } else if (e.key === "Delete") remove();
    },
    { signal: signal.signal },
  );
  function projectOptics(files) {
    return files.filter((f) => !f.body.archived).map(readPreset);
  }
  let available = projectOptics(presets);
  function wallInspector(o) {
    for (const [key, name] of [
      ["length", "Centreline length · m"],
      ["height", "Height · m"],
      ["thickness", "Thickness · m"],
    ]) {
      field(name, "number", +o[key].toFixed(5), (w, v) => (w[key] = v));
    }
    field("Wall color", "color", o.color, (w, v) => (w.color = v));
    const actions = document.createElement("div");
    actions.className = "row openings";
    for (const type of ["door", "window"])
      actions.append(
        button("+ " + type, () =>
          edit((w) => w.openings.push(openingFor(w, type))),
        ),
      );
    $("inspector").append(actions);
    o.openings.forEach((p, i) => {
      const heading = document.createElement("h3");
      heading.textContent = p.type + " " + (i + 1);
      heading.append(
        button("Remove", () => edit((w) => w.openings.splice(i, 1))),
      );
      $("inspector").append(heading);
      for (const [key, name] of [
        ["offset", "From white dot"],
        ["width", "Width"],
        ["height", "Opening height"],
        ["sill", "Sill"],
      ]) {
        if (key === "sill" && p.type === "door") continue;
        field(
          name + " · m",
          "number",
          p[key],
          (w, v) => (w.openings[i][key] = v),
        );
      }
    });
  }
  $("draw").onclick = () => {
    drawing = !drawing;
    mode = "Plan";
    render();
  };
  $("finish").onclick = () => {
    drawing = false;
    render();
  };
  $("new").onclick = () => $("room").showModal();
  $("cancel").onclick = () => $("room").close();
  $("room").querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const [width, depth, height, thickness] = Array.from(
      new FormData(e.target).values(),
      Number,
    );
    $("room").close();
    clearReference();
    $("height").value = height;
    $("thick").value = thickness;
    drawing = false;
    mode = "Plan";
    change(room(width, depth, height, thickness), 3, 0, lighting, []);
    view.fit(width + thickness, depth + thickness);
  };
  let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  function playback() {
    $("fx").textContent = playing ? "Pause flicker" : "Play flicker";
    view.playFx(playing);
  }
  $("fx").onclick = () => {
    playing = !playing;
    playback();
  };
  playback();
  $("night").onclick = () => {
    clearReference();
    drawing = false;
    mode = "Camera";
    $("fidelity").value = "Cinematic";
    const data = nightBunker();
    change(
      data,
      data.findIndex((o) => o.fixture === "mc"),
      7,
      readLook({ preset: "Moonlight", fixtures: 1 }),
      [],
    );
    view.fit(14, 15, 3);
  };
  $("bunker").onclick = () => {
    clearReference();
    drawing = false;
    mode = "Camera";
    change(bunker(), 0, 0, lighting, []);
    view.fit(14, 15, 3);
  };

  $("dismiss").onclick = () => $("kit").close();

  function clearReference() {
    const image = $("reference");
    if (image.hasAttribute("src")) URL.revokeObjectURL(image.src);
    image.removeAttribute("src");
    image.hidden = true;
    $("photo").value = "";
  }
  $("clearPhoto").onclick = clearReference;
  $("reference").onerror = () => {
    clearReference();
    alert("Unable to display this photo.");
  };
  $("photo").onchange = () => {
    const file = $("photo").files[0];
    if (!file) return;
    clearReference();
    $("reference").src = URL.createObjectURL(file);
    $("reference").hidden = mode !== "Camera";
  };
  $("opacity").oninput = () => {
    $("reference").style.opacity = $("opacity").value;
  };

  $("wear").oninput = () => view.weather(+$("wear").value);
  let packState = "idle";
  async function ensurePack(file) {
    if (
      packState === "loading" ||
      packState === "ready" ||
      (!file && packState !== "idle")
    )
      return;
    packState = "loading";
    $("packState").textContent = "Loading…";
    try {
      if (file && file.size > 8000000) throw Error("Oversized pack");
      if (!file && (project || !import.meta.env.DEV))
        throw Error("Local pack required");
      const data = file
        ? JSON.parse(await file.text())
        : await (await fetch("/references/bunker.json")).json();
      await view.loadPack(data);
      packState = "ready";
      $("packState").textContent = "8 local maps";
      $("packButton").hidden = true;
    } catch {
      packState = "missing";
      $("packState").textContent = file
        ? "Invalid pack · procedural fallback"
        : "Procedural · local pack missing";
    }
  }
  $("packButton").onclick = () => $("packFile").click();
  $("packFile").onchange = () => {
    const file = $("packFile").files[0];
    if (file) ensurePack(file);
    $("packFile").value = "";
  };
  $("decals").onchange = () => view.photos($("decals").checked);

  for (const name of Object.keys(looks)) $("look").add(new Option(name, name));
  function loadLook(settings) {
    lighting = settings;
    $("look").value = lighting.preset;
    $("controls").replaceChildren();
    for (const [key, title, min, max, step, unit] of controls) {
      const label = document.createElement("label"),
        output = document.createElement("output"),
        slider = document.createElement("input");
      Object.assign(slider, {
        type: "range",
        min,
        max,
        step,
        value: settings[key],
      });
      slider.setAttribute("aria-label", title);
      output.value = slider.value + unit;
      let previous;
      slider.oninput = () => {
        previous ??= snapshot();
        lighting = { ...lighting, [key]: slider.valueAsNumber };
        output.value = slider.value + unit;
        view.setLook(lighting);
      };
      slider.onchange = () => {
        if (previous) {
          remember(previous);
          notify();
        }
        previous = null;
      };
      label.append(output, title, slider);
      $("controls").append(label);
    }
    view.setLook(settings);
  }
  $("look").onchange = $("resetLook").onclick = () => {
    remember();
    loadLook(readLook({ preset: $("look").value }));
    notify();
  };
  loadLook(lighting);
  render();
  return {
    current,
    updatePresets(files) {
      available = projectOptics(files);
      if (items[selected].kind === "camera") inspector(items[selected]);
    },
    picture: () => view.still(items[active], true),
    dispose() {
      closed = true;
      signal.abort();
      view.dispose();
      clearReference();
    },
  };
}
