# Stage

Run `pnpm -C apps/stage dev` from the repository root and open http://localhost:5279. The prototype uses WebGL 2 and runs independently of Studio and the Worker. Run `pnpm -C apps/stage test` and `pnpm -C apps/stage build` for local checks.

Select Camera A, open Plan, and drag the red or blue handle while watching the preview. Switch to Camera to fill the viewport with the composition. Try a 50 mm lens and compare Camera B. The active sensor width is the width **after** cropping. Vertical field of view follows from the frame ratio and focal length. The model assumes a rectilinear lens.

Orbit and Plan show editor markers and cut away parts of the room. Camera and PNG output restore the full set and hide markers. Draft reduces resolution. High adds directional shadows and supports higher pixel density. The colored point lights give approximate illumination and do not cast shadows.

Use Save scene before refreshing or closing the tab. Changes live in memory. Importing a scene replaces the current one and importing an object adds it at its saved position. Both support undo.

## Writing a Stage object

Start with [the example lamp](examples/lamp.json). Import JSON accepts plain data without scripts or external resources. The lamp is a prop. Add a Light separately for illumination.

- Use version 1 and type `object` with a single `item`, or type `scene` with an `items` array including at least one camera.
- Supply a name, kind, position, rotation and scale for each item. Use XYZ triples in metres, Euler degrees (YXZ order) and positive multipliers respectively. Y is up. Cameras face negative Z at zero rotation.
- For kind `prop`, use one or more parts. Each part requires a shape (box, cylinder or sphere), local centre position, full XYZ size and six-digit hex color. Cylinders run along Y. Place the origin at floor level for furniture. Parts with matching colors share a color control.
- For kind `camera`, include lens and width in millimetres and numeric aspect (e.g. 2.39). For kind `light`, include hex color and power from 0 to 250.
- Keep files under 5 MB and scenes within 300 items, 3,000 parts and 12 lights. See [model.js](model.js) for validation.

## Building a location

1. Choose **New room**. Enter clear interior width, depth and ceiling height plus wall thickness. The floor, ceiling, camera and four perimeter walls are independent objects. Use Undo to restore the previous scene.
2. Choose **Draw walls**. Click successive corners in Plan. The cursor snaps to existing wall endpoints, the chosen grid interval and nearby horizontal or vertical alignments. Grid lines are one metre apart. For a precise segment, fill in Length before clicking its end. The click supplies direction and the length overrides endpoint snapping for that segment. Right drag to pan. Finish with Done or Escape.
3. Select a wall. The displayed length runs between centreline intersections, so a clear width of 8 m with 15 cm walls gives 8.15 m between centrelines. The white dot marks the start. Use the inspector to add an open doorway (amber) or window (blue), then adjust offset, width, opening height and window sill elevation. Check the result in Orbit or Camera.
4. Save the scene to keep it. Snaps apply at drawing time. Moving or resizing a wall afterwards leaves adjacent walls and slabs in place. The original demonstration bar uses grouped props for its architecture. Use a new room or newly drawn walls for editable openings.

A version 1 wall item has kind `wall`, unit scale, position at its base midpoint and rotation only around Y. Include length, height, thickness, hex color and an openings array. Each opening has type `door` or `window`, offset from the local negative X end, width, height and sill (zero for a door). Measurements use metres. Export a wall to see a complete example.

## Bunkerschanze photo study

Open **Bunkerschanze** and switch between 18 views across the 12 atlas stations under Live camera. Use Camera reference in Camera mode to load a local image for visual alignment. The overlay fits inside the camera frame without stretching. Adjust the frame ratio to match the photo. The overlay stays while switching views and is excluded from saved files and exported frames.

The tree-free approach leads through the covered porch to H. Room A is behind the exterior slit. H opens straight into B. The B–C connection and the footprint of D are inferred. D opens from C through a second green door. The layout follows the relative proportions on page 1 of the supplied atlas. Dimensions, lens choices and lighting are estimates. In Plan, labels identify each room and only the active atlas camera is shown. The per-camera daylight multiplier approximates different lighting environments and does not simulate exposure.

Use Add object to generate a steel door, vaulted ceiling panel or support frame with chosen dimensions. The door pivots at its hinge. In the study, set its Y rotation to 180° to close it or 90° to open the entrance door and −90° to open the inner door. Generated assets become editable groups of primitives. Parts accept optional local rotation triples in degrees using YXZ order. Export a group with Export object for reuse.

## Comparing geometry

Load Bunkerschanze and try P4 for masonry and hardware, P8 for the corrugated vault, P9 for rack connections, P12 for steel beams and P1 for the banks. Geometry and render quality are independent. Blockout keeps the original primitives. Detailed adds procedurally generated geometry to walls and supported assets. Grass can be toggled separately on detailed banks. The finer features are illustrative estimates based on the location study.

Choose **Compare** in Camera mode. The divider shows Blockout on the left and Detailed on the right, with one camera projection. Drag the slider to either end for a full frame. PNG export uses the current split without the UI. Leaving Camera switches Compare to Detailed. Changing geometry, render quality or the divider leaves the document and undo history intact. Saved objects retain their detail recipe, while view preferences are local to the session. Load the new preset to get the recipes if using a scene saved before this update.

**Stats** runs continuous rendering until switched off. Frame time includes scheduling and browser overhead. Triangle and draw call counts include all rendered passes for the viewport, including the preview and both sides of a comparison. Compare costs more than either level alone. Compare individual settings with the same camera, canvas size and render quality. Texture memory estimates cached RGBA maps with mipmaps and the active shadow color map. It excludes depth buffers, render surfaces, geometry and browser overhead.

## Textured mode

Reload the Bunkerschanze preset for the latest wall references. Choose **Textured** or **Compare 2–3** in Camera mode. P8 shows the silver letters and pink figure, P9 the pink tag, P10 the rust streaks and P12 the red graffiti. Use Weathering to vary the procedural surface treatment and Photo decals to switch the local maps on and off. Individual walls and props have a Surface setting in the inspector. Surface overrides and decal IDs persist in scene JSON. View controls do not.

The local photo pack is optional. In a development checkout, generate it from the original directory with its numbered subfolders intact. From the repository root run

```sh
node apps/stage/bake.mjs "/path/to/Bunkerschanze"
```

This uses the workspace's Sharp dependency and the eight hand-selected quadrilaterals in bake.mjs. It writes metadata-free WebP texture data to the ignored file `apps/stage/references/bunker.json`. Treat that file and rendered PNGs as photo-derived content. The local development server serves the pack to browsers that can access it. Production builds omit it. In a built app, choose **Load texture pack** to open that JSON locally. Without it, the scene uses procedural surfaces and the editable geometric paint approximations. The pack targets this particular reference set, and some photographed light and shadow remain baked into the decals.

## Cinematic lighting

Choose **Cinematic** or **Compare 3–4** in Camera mode. P6 · A → H looks across the shaft from the slit. Try Late sun at P4 to see the light on the passage floor. Choose P8 to compare Work lights with Moonlight. The right half of Compare 3–4 uses Cinematic. Plan keeps its bright editing light and the preview shows the selected look.

The four presets set the sun, sky, practical lights, haze and exposure. Sun direction 0° places the sun toward +Z, outside the entrance. Positive angles turn it toward +X. Elevation is degrees above the horizon. Exposure scales the rendered light by two per stop before ACES filmic tone mapping. Reset restores the selected preset. The active preset and adjusted controls save in scene JSON and participate in undo and redo. Older files default to Late sun. Select Cinematic again after loading to see the settings.

Cinematic uses one lighting setup across cameras. Earlier levels retain their per-camera daylight multiplier. On a point light, Daylight spill makes its output follow sunlight and sky fill. Use these lights near openings for approximate bounce. Other point lights follow Practical lights. This is a relative preview for blocking, not a calibrated exposure or indirect lighting simulation.

Sun shadows use the scene meshes within a 16 m shadow region around the origin. Haze samples that same shadow map. Point light visibility uses a coarser depth map of wall openings and upright steel doors, updated after edits. Furniture and actors do not block those point lights. Very thin edges can leak light. Orbit cutaways affect shadows, so check the final composition in Camera. Stats includes the point light depth atlas. Draft lowers the pixel workload while keeping the lighting effects.

## 5 · Progressive camera renders

Open Bunkerschanze, select P8 in Camera and choose **Progressive** or **Compare 4–5**. The left side shows Cinematic. Drag the divider to inspect the ceiling ribs and lettering. Try P4 with Late sun for shadows. Compare Direct only with one or two bounces for light spilling into dark areas and rough reflections on metal. The current lighting rig still includes ambient fill and any authored spill lights.

Stage keeps the Cinematic preview while editing and in Orbit. After 450 ms idle in Camera, a CPU worker traces the visible geometry, including props that can block practical lights. Each completed pass replaces the preview. Changing the scene, camera or lighting starts over. Stop preserves the last complete pass. Restart begins from scratch. Export render PNG saves that entire camera frame even during comparison. If workers are unavailable or the scene exceeds 750,000 triangles, use the Cinematic fallback.

Start at 160 or 320 px. Double the width for roughly four times the work at the same samples per pixel (spp). Up to 3840 px is available for stills. Low sample counts can show grain. The first 32 passes smooth indirect lighting within each surface. Lighting, haze and reflections are approximate. The memory estimate covers triangle and index buffers, the acceleration tree, maps, accumulation and two RGBA frames. Browser, temporary build and WebGL memory are additional.

Local Chromium with SwiftShader rendered P8 at 320 × 200 with one bounce and 4 spp in 18.2 s (~20 MiB estimated). A separate table, wall and point light scene at 1920 × 1080 with one bounce and 1 spp took 6.8 s (~72 MiB). These are single runs after idle, excluding PNG encoding. Hardware GPU comparisons remain open.

## Night FX · Mini LED practicals

**Night FX** loads a separate Cinematic study at P8. Three warm panels in B, C and D mimic independent faulty bulbs. B also has steady cool fill. Use **Pause flicker** to hold all lights at their steady output for framing and stills. Playback starts paused with reduced motion enabled. Progressive uses steady light.

Select a light and choose **Fixture → Mini LED panel**. Rotate its local +Z axis toward the subject. **Silicone diffuser** widens the beam and reduces its peak. Enable **Faulty bulb** to adjust how often dropouts occur (frequency) and how quickly they recover (speed). Both controls accept 1–10 or 11 for random variation. The effect and fixture settings travel with scene JSON. Playback is local to the preview.

The housing follows the [Aputure MC dimensions](https://aputure.com/en-US/products/mc). The beam, diffuser, intensity and waveform are artistic estimates. The controls follow the MC effect mapping in packages/ext-hardware/src/lighting.ts. Stage sends no hardware commands.

## Camera planning

Select a camera. Optics offers shared generic formats and primes. **Import JSON** also accepts an OpenClapper preset file record (type preset, id, name, body) or a bare preset body. It applies to the live camera, choosing the closest available focal length. Stage retains a validated snapshot with its source ID for offline use. It does not read or write project files directly. The gate uses the existing multiplier, squeeze and centred delivery crop. Manual gate keeps the same framing on detaching.

Double-click a visible surface in Camera to focus. The distance is measured perpendicular to the camera plane in metres. In Orbit the selected camera shows that plane in turquoise. The estimated sharp interval assumes a thin lens, an effective f-number and an acceptable circle of confusion of 1/1500 of the cropped sensor diagonal. Placement and scale errors affect the result. The demo bunker dimensions remain estimates.

### Resume notes for #799

Keep the prototype isolated through blocking. Use Graphite AppFrame, panels and controls when moving into Studio. Reusable objects can be referenced Stage files. A shot should keep its own framing snapshot with a live environment reference. Progressions own changes over time. Existing Sketch, Board and Composition stay independent. Keep fixture profiles optional, prefer Cinematic thumbnails, and defer scanning and cross-project libraries.

**Depth preview** adds a real-time screen-space approximation to the shot and PNG export. Choose a close subject, a longer lens and a wider aperture to see it clearly. The blur radius is limited to 18 render pixels. Depth discontinuities, transparency, the shape of anamorphic blur and occluded backgrounds are approximate. Progressive remains a pinhole renderer. **Compare lenses** shows two stills from the current position. Use lens applies one focal length as a single undoable edit.

## Actor blocking

Choose **Actor** or select the bartender in the bar. Set standing height, pose, eyeline yaw and wardrobe. **Focus on eyes** sets the active camera's axial focus distance once. **Add mark** records the current position, rotation, pose and gaze. Move the actor and repeat. Click a numbered mark to recall it. In Plan and Orbit the selected actor shows a turquoise eyeline and orange route. Neither is drawn into camera frames. Marks are spatial notes with no timing. Existing scenes with manually assembled figures retain their original geometry.

## Local haze

Bunkerschanze uses **Interior haze**. Select it from the list to see and place the box in Plan or Orbit. Add **Haze volume** for separate areas. With one or more boxes, haze is zero outside them. Where boxes overlap the denser one wins. Density multiplies the lighting preset's Haze slider. Edge fade specifies the fraction of each dimension to fade inward. Up to six volumes are available. Removing them all returns to global haze. The effect samples light along the camera ray, so very narrow volumes can look noisy. It does not simulate airflow.

## Spotlight

Choose **Spotlight** from Add object or change an existing light's Fixture. In Cinematic the light falls off within a 9 m reach and respects the same wall and door shadows as practicals. Set the full beam angle and edge softness. In Plan or Orbit the selected light shows a guide cone. Aim at object turns the light towards an object's pivot or an actor's eyes once. Aiming does not create a tracking constraint. The beam models illumination on surfaces. Haze shafts currently use sunlight only.

## Place another Stage

Use **Add object → Place Stage…** to bring a Stage scene or object JSON into this scene as one movable placement. Duplicate it for linked copies. **Refresh all placements…** reads a revised file and updates that group of copies together. Undo reverses the update. **Make independent** splits one copy from its group. Each import creates a new group. The saved host embeds one copy of each group's scenery, so no external path or file permission is needed to reopen it. The standalone editor does not watch the filesystem.

Stage placements use the source's origin, walls and props. Cameras, lights and haze stay with their own scene. Nested links are rejected. Linked walls are rendered as geometry and do not participate in the host's automatic cutaways or point-light wall atlas. The host's item and part budgets include every placement.

### Requesting an object from an agent

Provide reference photos and at least one measured dimension. A suggested request follows.

> Read apps/stage/README.md and examples/lamp.json. Return one version 1 object JSON file. Fit the silhouette to the supplied dimensions in metres. Use a floor-centred pivot, Y up, front toward +Z and local YXZ rotations in degrees. Use simple coloured primitives without images or external links. Keep the main material colours distinct so I can edit them. Explain uncertain dimensions separately. Validate the file with node apps/stage/validate.mjs followed by the filename.

Use **Import JSON** for direct material edits or **Place Stage…** for linked copies. The validator uses the editor's parsing and resource checks. It cannot verify likeness or physical accuracy.

## Editor shell

The standalone editor mounts the shared Graphite AppFrame, menu, toolbar actions and theme in shell.jsx. It follows the system colour scheme. The scene and inspector are still standalone DOM controls using the shared styling. Save and Import operate on local files. Studio project storage, locks and its window manager are separate integration work.

## Shot drafts

Choose **Create shot from view** under the scene list to capture the active camera. Review always uses Cinematic. Enter a shot name, step between drafts or export the displayed PNG. **Copy to new camera** returns that framing to the editable scene without moving the original camera.

Drafts keep their own camera transforms, optics and focus. Reopening one renders the current scenery and lighting. Save scene includes the draft records without embedded previews or reference photos. These are local drafts inside the standalone document. They do not create or alter Studio shot files. There is no separate animation clock.
