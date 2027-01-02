import { eyesOf } from "./blocking.js";
import { depthPreview } from "./depth.js";
import { buildPanel, bulbLevel } from "./practical.js";
import { snapshot } from "./trace/snapshot.js";
import { progressive } from "./trace/progressive.js";
import { cinematicLighting, looks } from "./cinema.js";
import { materialLibrary } from "./materials.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { detailedParts } from "./detail.js";
import { metrics } from "./metrics.js";
import { wallParts } from "./walls.js";
import { planTools } from "./plan.js";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { angleOfViewDeg } from "@openclapper/fov-math";

const makeGeometry = () => ({
  box: new T.BoxGeometry(),
  edge: new RoundedBoxGeometry(1, 1, 1, 1, 0.009),
  bevel: new RoundedBoxGeometry(1, 1, 1, 1, 0.065),
  blade: new T.ConeGeometry(0.5, 1, 4),
  rock: new T.OctahedronGeometry(0.59),
  rib: new T.CylinderGeometry(0.5, 0.5, 1, 6, 1, true, Math.PI, Math.PI),
  pin: new T.CylinderGeometry(0.5, 0.5, 1, 7),
  sphere: new T.SphereGeometry(0.5, 16, 12),
  cylinder: new T.CylinderGeometry(0.5, 0.5, 1, 20),
});
const rad = Math.PI / 180;
export function viewport(host, preview, select, commit, addWall) {
  let disposed = false;
  const geometries = makeGeometry();
  const root = host.getRootNode();
  const surface = document.createElement("canvas");
  const context = surface.getContext("webgl2", { antialias: true });
  if (!context) {
    host.textContent =
      "Stage requires WebGL 2. Check hardware acceleration in your browser.";
    throw Error("WebGL 2 unavailable");
  }
  const renderer = new T.WebGLRenderer({
    canvas: surface,
    context,
    antialias: true,
  });
  const stats = metrics(renderer, root.getElementById("monitor"));
  let look = looks["Late sun"];
  let photos = true,
    compare = false,
    leftLevel,
    rightLevel;
  const wipe = root.getElementById("wipe");
  let grass = true,
    fraction = 0.5,
    fidelity = "Blockout";
  const canvas = renderer.domElement;
  host.append(canvas);
  renderer.autoClear = false;
  const scene = new T.Scene();
  const guides = new T.Group();
  scene.add(guides);
  function updateGuides(o) {
    for (const child of guides.children) {
      child.geometry.dispose();
      child.material.dispose();
    }
    guides.clear();
    if (!o.actor && o.fixture !== "spot") return;

    const line = (points, color) => {
      const path = new T.Line(
        new T.BufferGeometry().setFromPoints(points),
        new T.LineBasicMaterial({
          color,
          transparent: true,
          opacity: 0.9,
          depthTest: false,
        }),
      );
      path.renderOrder = 12;
      guides.add(path);
    };
    if (o.fixture === "spot") {
      const start = new T.Vector3(...o.position),
        rotation = new T.Euler(...o.rotation.map((n) => n * rad), "YXZ");
      const distance = Math.min(3, 2 / Math.tan((o.beam * Math.PI) / 360)),
        radius = distance * Math.tan((o.beam * Math.PI) / 360);
      const ring = Array.from({ length: 33 }, (_, i) =>
        new T.Vector3(
          radius * Math.sin((i * Math.PI) / 16),
          radius * Math.cos((i * Math.PI) / 16),
          distance,
        )
          .applyEuler(rotation)
          .add(start),
      );
      line(ring, 0xffcb70);
      for (let i = 0; i < 32; i += 8) line([start, ring[i]], 0xffcb70);
      return;
    }
    const { eye, direction } = eyesOf(o);
    line([eye, eye.clone().addScaledVector(direction, 2)], 0x62eee1);
    const route = o.actor.marks.map((m) => new T.Vector3(...m.position));
    if (!route.length) return;
    line([...route, new T.Vector3(...o.position)], 0xffb05a);
    const points = new T.Points(
      new T.BufferGeometry().setFromPoints(route),
      new T.PointsMaterial({
        color: 0xffb05a,
        size: 8,
        sizeAttenuation: false,
        transparent: true,
        depthTest: false,
      }),
    );
    points.renderOrder = 13;
    guides.add(points);
  }
  const plane = new T.LineLoop(
    new T.BufferGeometry().setFromPoints(
      [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
      ].map(([x, y]) => new T.Vector3(x, y, 0)),
    ),
    new T.LineBasicMaterial({
      color: 0x65efde,
      transparent: true,
      opacity: 0.8,
      depthTest: false,
    }),
  );
  plane.renderOrder = 10;
  scene.add(plane);
  scene.background = new T.Color("#323b44");
  const sun = new T.DirectionalLight("#fff0ce", 1.45);
  sun.position.set(-5, 8, 3);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.018;
  sun.shadow.mapSize.set(1024, 1024);
  const grid = new T.GridHelper(40, 40, 0x82919c, 0x53616b);
  grid.position.y = -0.14;
  const sky = new T.HemisphereLight(0xfff5ea, 0xedc7b5, 1.36);
  scene.add(grid, sun, sky);
  const lights = cinematicLighting(renderer, scene, sun, sky);
  const library = materialLibrary(lights.patch);
  const orbit = new T.PerspectiveCamera(43, 1, 0.04, 200);
  orbit.position.set(6, 6.7, 10);
  const plan = new T.OrthographicCamera(-6, 6, 6, -6, 0.01, 200);
  plan.position.y = 50;
  plan.up.set(0, 0, -1);
  const shot = new T.PerspectiveCamera(45, 1, 0.025, 2000);
  const controls = [orbit, plan].map((cam) => new OrbitControls(cam, canvas));
  controls[0].target.set(0, 1, -0.3);
  controls[1].enableRotate = false;
  controls[1].mouseButtons.LEFT = T.MOUSE.PAN;
  const gizmo = new TransformControls(orbit, canvas);
  gizmo.setSize(0.75);
  const helper = gizmo.getHelper();
  scene.add(helper);
  let items = [],
    groups = [],
    selected,
    active,
    mode,
    quality,
    tool,
    hidePreview = false,
    queued = false;
  const trace = progressive(host, () =>
    snapshot(groups, shot, sun, sky, look, library.wear.value),
  );
  const drafting = planTools(canvas, plan, addWall, invalidate);
  let drawing = false;
  const mistEdges = new T.EdgesGeometry(geometries.box);
  const mistWire = new T.LineBasicMaterial({
    color: 0x9caef8,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const materials = new Map();
  const haloCanvas = document.createElement("canvas");
  haloCanvas.width = haloCanvas.height = 128;
  const ctx = haloCanvas.getContext("2d");
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [r, a] of [
    [0, 1],
    [0.12, 0.52],
    [0.35, 0.14],
    [1, 0],
  ])
    gradient.addColorStop(r, "rgba(255,255,255," + a + ")");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const haloMap = new T.CanvasTexture(haloCanvas);
  function mesh(parent, shape, color, size, position) {
    if (!materials.has(color))
      materials.set(color, new T.MeshStandardMaterial({ color }));
    const m = new T.Mesh(geometries[shape], materials.get(color));
    m.userData.shape = shape;
    m.position.fromArray(position);
    m.scale.fromArray(size);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const surfaceMaterial = new T.MeshStandardMaterial();
  const transform = new T.Object3D();
  const tint = new T.Color();
  // Keep the object's transform and picking identity on its parent. Batch by
  // primitive within each editable object, with per-instance material color.
  function batch(g, parts, level, o, placed = false) {
    for (const [shape, list] of Object.entries(
      Object.groupBy(parts, (p) => p.shape),
    )) {
      const m = new T.InstancedMesh(
        geometries[shape],
        level === "Textured" ? library.material(o) : surfaceMaterial,
        list.length,
      );
      m.castShadow = m.receiveShadow = true;
      m.userData.shape = shape;
      m.userData.level = level;
      if (placed) {
        m.position.fromArray(o.position);
        m.rotation.set(...o.rotation.map((a) => a * rad), "YXZ");
        m.scale.fromArray(o.scale);
      }
      list.forEach((p, i) => {
        transform.position.fromArray(p.position);
        transform.scale.fromArray(p.size);
        transform.rotation.set(
          ...(p.rotation ?? [0, 0, 0]).map((v) => v * rad),
          "YXZ",
        );
        transform.updateMatrix();
        m.setMatrixAt(i, transform.matrix);
        m.setColorAt(i, tint.set(p.color));
      });
      g.add(m);
    }
  }
  function showLevel(level) {
    if (level === "Cinematic") level = "Textured";
    groups.forEach((g, i) => {
      if (!g.userData.asset) return;
      if (!g.userData[level]) {
        const instance = items[i].kind === "instance";
        for (const o of instance ? items[i].source : [items[i]])
          batch(
            g,
            level !== "Blockout"
              ? detailedParts(o)
              : o.kind === "wall"
                ? wallParts(o)
                : o.parts,
            level,
            o,
            instance,
          );
        g.userData[level] = true;
      }
      if (level === "Textured" && items[i].decal && !g.userData.photo) {
        const mesh = library.decal(items[i].decal);
        if (mesh) {
          g.userData.photo = mesh;
          g.add(mesh);
        }
      }
      const showPhoto = photos && level === "Textured" && g.userData.photo;
      for (const m of g.children)
        m.visible = showPhoto
          ? m === showPhoto
          : m.userData.level === level &&
            !m.userData.photo &&
            (grass || m.userData.shape !== "blade");
    });
  }
  function rebuild(data) {
    gizmo.detach();
    for (const g of groups) {
      scene.remove(g);
      for (const m of g.children) if (m.isInstancedMesh) m.dispose();
    }
    materials.forEach((m) => m.dispose());
    materials.clear();
    items = data;
    lights.geometry(items);
    groups = data.map((o) => {
      const g = new T.Group();
      scene.add(g);
      g.position.fromArray(o.position);
      g.rotation.set(...o.rotation.map((v) => v * rad), "YXZ");
      g.scale.fromArray(o.scale);
      if (o.kind === "prop" || o.kind === "wall" || o.kind === "instance") {
        g.userData.asset = true;
      } else if (o.kind === "haze") {
        g.userData.haze = { density: o.density, edge: o.edge };
        const wire = new T.LineSegments(mistEdges, mistWire);
        wire.raycast = () => {};
        g.add(wire);
      } else if (o.kind === "camera") {
        mesh(g, "box", "#e8a24d", [0.36, 0.25, 0.42], [0, 0, 0.32]);
        mesh(g, "cylinder", "#222222", [0.19, 0.18, 0.19], [0, 0, 0.08]);
        g.children[1].rotation.x = Math.PI / 2;
        for (const s of [-1, 1]) {
          mesh(
            g,
            "box",
            "#ffc587",
            [0.022, 0.025, 1.3 * Math.hypot(1, o.width / (2 * o.lens))],
            [(s * 0.65 * o.width) / (2 * o.lens), 0, -0.65],
          );
          g.children.at(-1).rotation.y = -s * Math.atan(o.width / (2 * o.lens));
        }
      } else {
        mesh(g, "sphere", o.color, [0.18, 0.18, 0.18], [0, 0, 0]);
        g.children[0].castShadow = false;
        g.add(new T.PointLight(o.color, o.power, 9));
        if (o.fixture === "mc") {
          const face = buildPanel(g, o, mesh);
          face.material = new T.MeshBasicMaterial({ color: o.color });
          const halo = new T.Sprite(
            new T.SpriteMaterial({
              map: haloMap,
              color: o.color,
              transparent: true,
              blending: T.AdditiveBlending,
              depthWrite: false,
              toneMapped: false,
            }),
          );
          halo.scale.setScalar(o.diffuser ? 0.54 : 0.38);
          halo.raycast = () => {};
          g.add(halo);
          materials.set(halo.id, halo.material);
          g.userData.halo = halo;
          materials.set(face.id, face.material);
          g.userData.face = face;
        }
      }
      return g;
    });
  }
  function update(
    data,
    index,
    cam,
    view,
    level,
    operation,
    building,
    geometry,
  ) {
    stats.reset();
    const progressiveLevel =
      geometry === "Progressive" || geometry === "Compare45";
    trace.update(
      progressiveLevel && view === "Camera",
      geometry === "Compare45",
    );
    root.getElementById("stats").disabled = trace.active;
    stats.toggle(
      !trace.active &&
        root.getElementById("stats").getAttribute("aria-pressed") === "true",
    );
    fidelity = progressiveLevel ? "Cinematic" : geometry;
    const levels = {
      Compare: ["Blockout", "Detailed"],
      Compare23: ["Detailed", "Textured"],
      Compare34: ["Textured", "Cinematic"],
    }[fidelity];
    compare = !!levels;
    [leftLevel, rightLevel] = levels ?? [fidelity, fidelity];
    root.getElementById("before").textContent = leftLevel;
    root.getElementById("after").textContent = rightLevel;
    wipe.hidden = !compare && geometry !== "Compare45";
    if (trace.active) trace.divide(fraction);
    if (data !== items) rebuild(data);
    showLevel(compare ? leftLevel : fidelity);
    gizmo.detach();
    selected = index;
    updateGuides(items[selected]);
    active = cam;
    mode = view;
    tick();
    quality = level;
    tool = operation;
    drawing = building;
    drafting.update(items, drawing);
    controls[1].mouseButtons.LEFT = drawing ? null : T.MOUSE.PAN;
    const isWall = items[selected].kind === "wall";
    controls.forEach((c, i) => {
      c.enabled = mode === ["Orbit", "Plan"][i];
    });
    gizmo.camera = mode === "Plan" ? plan : orbit;
    gizmo.enabled = mode !== "Camera" && !drawing;
    gizmo.setMode(tool);
    gizmo.showY = mode !== "Plan" || tool === "rotate";
    gizmo.showX = gizmo.showZ =
      (mode !== "Plan" && !isWall) || tool !== "rotate";
    if (gizmo.enabled) gizmo.attach(groups[selected]);

    resize();
  }
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h || !items.length) return;
    renderer.setPixelRatio(
      quality === "Draft"
        ? 0.65
        : quality === "High"
          ? Math.min(2, devicePixelRatio)
          : 1,
    );
    renderer.setSize(w, h);
    orbit.aspect = w / h;
    const half = Math.max(5, (6 * h) / w);
    Object.assign(plan, {
      left: (-half * w) / h,
      right: (half * w) / h,
      top: half,
      bottom: -half,
    });
    controls.forEach((c) => {
      c.object.updateProjectionMatrix();
      c.update();
    });
    invalidate();
  }
  let blurPass;
  function draw(override) {
    renderer.info.reset();
    const w = host.clientWidth,
      h = host.clientHeight;
    const cam = override ?? items[active],
      group = groups[active];
    const main = mode === "Plan" ? plan : orbit;
    if (override) {
      shot.position.fromArray(cam.position);
      shot.rotation.set(...cam.rotation.map((n) => n * rad), "YXZ");
    } else {
      shot.position.copy(group.position);
      shot.quaternion.copy(group.quaternion);
    }
    shot.aspect = cam.aspect;
    shot.fov = angleOfViewDeg(cam.width / cam.aspect, cam.lens);
    shot.updateProjectionMatrix();
    guides.visible = mode !== "Camera";
    plane.visible = mode !== "Camera" && selected === active && !!cam.focus;
    if (plane.visible) {
      const width = (cam.focus * cam.width) / cam.lens;
      plane.scale.set(width, width / cam.aspect, 1);
      plane.quaternion.copy(shot.quaternion);
      plane.position
        .set(0, 0, -cam.focus)
        .applyQuaternion(plane.quaternion)
        .add(shot.position);
    }
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
    renderer.setClearColor(0x08090a);
    renderer.clear();
    drafting.paint(mode, selected);
    preview.hidden = mode === "Camera" || hidePreview || drawing;
    if (mode !== "Camera") {
      grid.visible = true;
      const atlas = items.some((o) => o.label === "A · Gap room");
      helper.visible = gizmo.enabled;
      grid.position.y = mode === "Plan" ? 0.003 : -0.14;
      groups.forEach((g, i) => {
        const o = items[i];
        g.visible = true;
        // Cut away overhead and near-side architecture in the editor only.
        if (o.cutaway && i !== selected) {
          const { x, z } = main.position;
          const near = {
            front: z > g.position.z,
            back: z < g.position.z,
            left: x < g.position.x,
            right: x > g.position.x,
          };
          g.visible =
            o.cutaway !== "roof" && (mode === "Plan" || !near[o.cutaway]);
        }
        if (o.kind === "camera" && i !== active && atlas) g.visible = false;
        if (o.kind === "haze") g.visible = i === selected;
        g.userData.pickable = g.visible;
        if (o.kind === "light") g.children[0].visible = !g.userData.face;
      });
      lights.apply(
        fidelity === "Cinematic" && mode === "Orbit" ? look : null,
        quality,
        null,
        items,
        groups,
      );
      renderer.render(scene, main);
    }
    guides.visible = false;
    plane.visible = false;
    if (preview.hidden && mode !== "Camera") return;
    const width = preview.hidden
      ? Math.min(w, h * cam.aspect)
      : Math.min(preview.clientWidth, h * 0.7 * cam.aspect);
    const height = width / cam.aspect;
    preview.parentElement.style.setProperty("--frame-width", width + "px");
    preview.parentElement.style.setProperty("--frame-height", height + "px");
    preview.style.maxWidth = h * 0.7 * cam.aspect + "px";
    preview.style.height = height + "px";
    preview.dataset.caption = cam.name + "  /  " + cam.lens + " mm";
    const rect = preview.hidden
      ? [(w - width) / 2, (h - height) / 2, width, height]
      : [w - width - 18, 18, width, height];
    groups.forEach((g, i) => {
      g.visible = items[i].kind !== "camera" && !g.userData.haze;
      if (items[i].kind === "light") g.children[0].visible = false;
    });
    grid.visible = helper.visible = false;
    renderer.setScissorTest(true);
    renderer.setScissor(...rect);
    renderer.setViewport(...rect);
    renderer.clear();
    const renderShot = (level) => {
      lights.apply(
        level === "Cinematic" ? look : null,
        quality,
        cam,
        items,
        groups,
      );
      if (cam.dof && !trace.active) {
        blurPass ??= depthPreview(renderer);
        blurPass(scene, shot, cam, width, height);
      } else renderer.render(scene, shot);
    };
    if (compare) {
      const [x, y] = rect;
      const boundary = x + width * fraction;
      host.style.setProperty("--divider", boundary + "px");
      for (const [level, left, span] of [
        [leftLevel, x, width * fraction],
        [rightLevel, boundary, width * (1 - fraction)],
      ]) {
        if (!span) continue;
        showLevel(level);
        renderer.setScissor(left, y, span, height);
        renderShot(level);
      }
    } else renderShot(fidelity);
    renderer.setScissorTest(false);
    helper.visible = !preview.hidden;
  }
  let playing = false,
    fxTimer;
  function tick() {
    clearTimeout(fxTimer);
    const run =
      playing &&
      !trace.active &&
      (fidelity === "Cinematic" || rightLevel === "Cinematic");
    let animated = false,
      changed = false;
    const time = performance.now() / 1000;
    items.forEach((o, i) => {
      if (o.effect !== "faulty_bulb") return;
      animated = true;
      const value = run ? bulbLevel(o, time, i) : 1;
      const state = groups[i].userData;
      if (value !== state.level) {
        state.level = value;
        changed = true;
      }
    });
    if (run && animated) fxTimer = setTimeout(tick, 55);
    if (changed) invalidate();
  }
  function invalidate() {
    if (disposed) return;
    trace.reset();
    if (!queued) {
      queued = true;
      requestAnimationFrame((now) => {
        if (disposed) return;
        queued = false;
        draw();
        if (
          !trace.active &&
          stats.report(
            now,
            fidelity,
            sun.castShadow ? sun.shadow : null,
            library.mib() + lights.mib(),
          )
        )
          invalidate();
      });
    }
  }
  controls.forEach((c) => c.addEventListener("change", invalidate));
  gizmo.addEventListener("change", invalidate);
  let moved = false,
    start;
  gizmo.addEventListener("dragging-changed", (e) => {
    controls[mode === "Plan" ? 1 : 0].enabled = !e.value;
    if (e.value) moved = true;
    else {
      const g = groups[selected];
      const vec = (v) =>
        v
          .toArray()
          .slice(0, 3)
          .map((n) => +n.toFixed(4));
      commit({
        position: vec(g.position),
        rotation: vec(g.rotation).map((n) => +(n / rad).toFixed(2)),
        scale: vec(g.scale).map((n) => Math.max(0.001, n)),
      });
    }
  });
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      start = [e.clientX, e.clientY];
      moved = false;
    },
    true,
  );
  canvas.addEventListener("pointerup", (e) => {
    if (
      drawing ||
      e.button !== 0 ||
      !start ||
      moved ||
      mode === "Camera" ||
      Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 4
    )
      return;
    const ray = new T.Raycaster();
    ray.setFromCamera(
      {
        x: (2 * e.offsetX) / canvas.clientWidth - 1,
        y: 1 - (2 * e.offsetY) / canvas.clientHeight,
      },
      mode === "Plan" ? plan : orbit,
    );
    const hit = ray.intersectObjects(
      groups
        .filter((g) => g.userData.pickable)
        .flatMap((g) => g.children.filter((m) => m.visible)),
      false,
    )[0];
    if (hit) select(groups.indexOf(hit.object.parent));
  });
  canvas.addEventListener("dblclick", (e) => {
    if (mode !== "Camera") return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      frame = Math.min(w, h * shot.aspect);
    const x = (2 * e.offsetX - w) / frame,
      y = ((h - 2 * e.offsetY) * shot.aspect) / frame;
    if (Math.max(Math.abs(x), Math.abs(y)) > 1) return;
    const ray = new T.Raycaster();
    ray.setFromCamera({ x, y }, shot);
    const hit = ray.intersectObjects(
      groups
        .filter((g) => g.visible)
        .flatMap((g) => g.children.filter((m) => m.visible && m.isMesh)),
      false,
    )[0];
    if (!hit) return;
    // Focus is measured along the optical axis, even at frame edges.
    const focus = -shot.worldToLocal(hit.point).z;
    select(active);
    commit({
      focus: +focus.toFixed(3),
      aperture: items[active].aperture ?? 2.8,
    });
  });
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  return {
    update,
    playFx(on) {
      playing = on;
      tick();
    },
    dispose() {
      disposed = true;
      clearTimeout(fxTimer);
      observer.disconnect();
      trace.update(false, false);
      controls.forEach((c) => c.dispose());
      gizmo.dispose();
      scene.traverse((m) => {
        if (m.isInstancedMesh) m.dispose();
        m.geometry?.dispose();
        if (m.material?.isMaterial) {
          m.material.map?.dispose();
          m.material.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
    restart: drafting.reset,
    setLook(settings) {
      look = settings;
      invalidate();
    },
    weather(value) {
      library.wear.value = value;
      invalidate();
    },
    async loadPack(data) {
      await library.load(data);
      if (disposed) return;
      showLevel(compare ? leftLevel : fidelity);
      invalidate();
    },
    photos(enabled) {
      photos = enabled;
      showLevel(compare ? leftLevel : fidelity);
      invalidate();
    },
    grass(enabled) {
      grass = enabled;
      showLevel(compare ? leftLevel : fidelity);
      invalidate();
    },
    frame: trace.frame,
    divide(value) {
      fraction = value;
      if (trace.active) {
        trace.divide(value);
        return;
      }
      invalidate();
    },
    monitor(on) {
      stats.toggle(on);
      if (trace.active) return;
      invalidate();
    },
    fit(width, depth, centerZ = 0) {
      controls[1].target.set(0, 0, centerZ);
      plan.position.set(0, 50, centerZ);
      plan.zoom = Math.min(
        (plan.right * 1.55) / width,
        (plan.top * 1.55) / depth,
      );
      plan.updateProjectionMatrix();
      controls[1].update();
      controls[0].target.set(0, 1, 0);
      orbit.position
        .set(6, 6.7, 10)
        .multiplyScalar(Math.max(width / 9, depth / 7));
      controls[0].update();
      invalidate();
    },
    toggle() {
      hidePreview = !hidePreview;
      invalidate();
      return hidePreview;
    },
    still(override, cinematic = false) {
      const old = mode,
        previous = fidelity,
        split = compare;
      try {
        if (cinematic) {
          compare = false;
          fidelity = "Cinematic";
          showLevel(fidelity);
        }
        mode = "Camera";
        draw(override);
        const out = document.createElement("canvas");
        out.width = Math.min(canvas.width, canvas.height * shot.aspect);
        out.height = out.width / shot.aspect;
        out
          .getContext("2d")
          .drawImage(
            canvas,
            (out.width - canvas.width) / 2,
            (out.height - canvas.height) / 2,
          );
        return out.toDataURL();
      } finally {
        mode = old;
        fidelity = previous;
        compare = split;
        if (cinematic) showLevel(split ? leftLevel : fidelity);
        if (!trace.active) invalidate();
        else if (cinematic) draw();
      }
    },
  };
}
