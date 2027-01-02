// UI glyphs: Tabler Icons v3.51.0 (MIT, tabler.io/icons, licence in assets/icons/LICENSE-tabler.txt), outline set,
// plus film glyphs Tabler lacks, drawn in-house to the same rules (source "custom", assets/icons/film/).
// Key = OpenClapper name; value = [Tabler name or "custom", inner SVG markup]. Inlined (about 37 KB) rather than a
// dependency; the phone maps the same Tabler names through tabler() below.
export const TABLER_VERSION = "3.51.0";
export const GLYPHS = {
  // Drawing tools of the drawing module (rewrite UX workshop U2). The Tabler ones were written out from the published set
  // and are to be checked against the package when icons are next synced; "cursor", "line-tool" and "group" are in-house.
  "cursor": ["custom", "<path d=\"M6 4l11 8.4l-5.1 1.1l3.2 5.6l-2 1.1l-3.2 -5.6l-3.9 3.5z\"/>"],
  // A composition: shapes that make one piece; a template: the one piece its instances are made from.
  "composition": ["custom", "<path d=\"M10 14h-5a1 1 0 0 1 -1 -1v-8a1 1 0 0 1 1 -1h8a1 1 0 0 1 1 1v5\"/> <path d=\"M10 15a5 5 0 1 0 10 0a5 5 0 1 0 -10 0\"/>"],
  "template": ["custom", "<path d=\"M9 6l3 3l3 -3l-3 -3z\"/> <path d=\"M3 12l3 3l3 -3l-3 -3z\"/> <path d=\"M15 12l3 3l3 -3l-3 -3z\"/> <path d=\"M9 18l3 3l3 -3l-3 -3z\"/>"],
  "taskbar": ["layout-bottombar", "<path d=\"M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12\"/> <path d=\"M4 15l16 0\"/>"],
  // The windows a taskbar has no room for: on along the bar, at the side on downwards (#735).
  "more-along": ["chevrons-right", "<path d=\"M7 7l5 5l-5 5\"/> <path d=\"M13 7l5 5l-5 5\"/>"],
  "more-down": ["chevrons-down", "<path d=\"M7 7l5 5l5 -5\"/> <path d=\"M7 13l5 5l5 -5\"/>"],
  // A timeline: clips on two tracks. A flow: two keyframes and the curve between them. A collection: photos one behind the other.
  "tracks": ["custom", "<path d=\"M4 5h9a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-9a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1z\"/><path d=\"M9 13h11a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-11a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1z\"/><path d=\"M15 13v6\"/>"],
  "keyframes": ["custom", "<path d=\"M5 15l2 2l-2 2l-2 -2z\"/><path d=\"M19 5l2 2l-2 2l-2 -2z\"/><path d=\"M7 17c5.5 0 4.5 -10 10 -10\"/>"],
  "collection": ["custom", "<path d=\"M11 12h.01\"/><path d=\"M3 10a3 3 0 0 1 3 -3h8a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-8a3 3 0 0 1 -3 -3z\"/><path d=\"M3 18l3.5 -3.5c.9 -.9 2.1 -.9 3 0l5.3 5.3\"/><path d=\"M7 3h11a3 3 0 0 1 3 3v11\"/>"],
  // A graph: a box and the two its lines go to (the properties' graph, #731).
  "graph": ["custom", "<path d=\"M4 9h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1z\"/><path d=\"M16 3h4a1 1 0 0 1 1 1v3a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1z\"/><path d=\"M16 16h4a1 1 0 0 1 1 1v3a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1z\"/><path d=\"M9 12h1a2 2 0 0 0 2 -2v-2.5a2 2 0 0 1 2 -2h1\"/><path d=\"M12 10v6.5a2 2 0 0 0 2 2h1\"/>"],
  "device-remote": ["device-remote", "<path d=\"M10 10a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\"/><path d=\"M7 5a2 2 0 0 1 2 -2h6a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-6a2 2 0 0 1 -2 -2l0 -14\"/><path d=\"M12 3v2\"/><path d=\"M10 15v.01\"/><path d=\"M10 18v.01\"/><path d=\"M14 18v.01\"/><path d=\"M14 15v.01\"/>"],
  "sparkles": ["sparkles", "<path d=\"M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6\"/>"],
  "pencil": ["pencil", "<path d=\"M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4\"/> <path d=\"M13.5 6.5l4 4\"/>"],
  "eraser": ["eraser", "<path d=\"M19 20h-10.5l-4.21 -4.3a1 1 0 0 1 0 -1.41l10 -10a1 1 0 0 1 1.41 0l5 5a1 1 0 0 1 0 1.41l-9.2 9.3\"/> <path d=\"M18 13.3l-6.3 -6.3\"/>"],
  "line-tool": ["custom", "<path d=\"M6 18l12 -12\"/> <path d=\"M4 20a1.5 1.5 0 1 0 3 -3a1.5 1.5 0 0 0 -3 3\"/> <path d=\"M17 7a1.5 1.5 0 1 0 3 -3a1.5 1.5 0 0 0 -3 3\"/>"],
  "arrow-up-right": ["arrow-up-right", "<path d=\"M17 7l-10 10\"/> <path d=\"M8 7l9 0l0 9\"/>"],
  "square": ["square", "<path d=\"M3 5a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14\"/>"],
  "circle": ["circle", "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\"/>"],
  "text": ["letter-t", "<path d=\"M6 4l12 0\"/> <path d=\"M12 4l0 16\"/>"],
  "stencil": ["custom", "<path d=\"M4 4h6v6h-6z\"/> <path d=\"M14 7a3 3 0 1 0 6 0a3 3 0 0 0 -6 0\"/> <path d=\"M7 14l3.5 6h-7z\"/> <path d=\"M14 14h6v6h-6z\"/>"],
  // Cards on a surface: the board (#610), in-house.
  "board": ["custom", "<path d=\"M3 5a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14\"/> <path d=\"M7 7h5v4h-5z\"/> <path d=\"M12 14h5v3h-5z\"/> <path d=\"M16 7v3\"/> <path d=\"M7 14v3\"/>"],
  // The script and what its breakdown makes (#619).
  "script": ["script", "<path d=\"M17 20h-11a3 3 0 0 1 0 -6h11a3 3 0 0 0 0 6h1a3 3 0 0 0 3 -3v-11a2 2 0 0 0 -2 -2h-10a2 2 0 0 0 -2 2v8\"/>"],
  "scene": ["movie", "<path d=\"M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12\"/> <path d=\"M8 4l0 16\"/> <path d=\"M16 4l0 16\"/> <path d=\"M4 8l4 0\"/> <path d=\"M4 16l4 0\"/> <path d=\"M4 12l16 0\"/> <path d=\"M16 8l4 0\"/> <path d=\"M16 16l4 0\"/>"],
  "character": ["masks-theater", "<path d=\"M13.192 9h6.616a2 2 0 0 1 1.992 2.183l-.567 6.182a4 4 0 0 1 -3.983 3.635h-1.5a4 4 0 0 1 -3.983 -3.635l-.567 -6.182a2 2 0 0 1 1.992 -2.183\"/> <path d=\"M15 13h.01\"/> <path d=\"M18 13h.01\"/> <path d=\"M15 16.5c1 .667 2 .667 3 0\"/> <path d=\"M8.632 15.982a4.037 4.037 0 0 1 -.382 .018h-1.5a4 4 0 0 1 -3.983 -3.635l-.567 -6.182a2 2 0 0 1 1.992 -2.183h6.616a2 2 0 0 1 2 2\"/> <path d=\"M6 8h.01\"/> <path d=\"M9 8h.01\"/> <path d=\"M6 12c.764 -.51 1.528 -.63 2.291 -.36\"/>"],
  "crowd": ["users-group", "<path d=\"M10 13a2 2 0 1 0 4 0a2 2 0 0 0 -4 0\"/> <path d=\"M8 21v-1a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v1\"/> <path d=\"M15 5a2 2 0 1 0 4 0a2 2 0 0 0 -4 0\"/> <path d=\"M17 10h2a2 2 0 0 1 2 2v1\"/> <path d=\"M5 5a2 2 0 1 0 4 0a2 2 0 0 0 -4 0\"/> <path d=\"M3 13v-1a2 2 0 0 1 2 -2h2\"/>"],
  "key": ["key", "<path d=\"M16.555 3.843l3.602 3.602a2.877 2.877 0 0 1 0 4.069l-2.643 2.643a2.877 2.877 0 0 1 -4.069 0l-.301 -.301l-6.558 6.558a2 2 0 0 1 -1.239 .578l-.175 .008h-1.172a1 1 0 0 1 -.993 -.883l-.007 -.117v-1.172a2 2 0 0 1 .467 -1.284l.119 -.13l.414 -.414h2v-2h2v-2l2.144 -2.144l-.301 -.301a2.877 2.877 0 0 1 0 -4.069l2.643 -2.643a2.877 2.877 0 0 1 4.069 0\"/> <path d=\"M15 9h.01\"/>"],
  "car": ["car", "<path d=\"M5 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\"/> <path d=\"M15 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\"/> <path d=\"M5 17h-2v-6l2 -5h9l4 5h1a2 2 0 0 1 2 2v4h-2m-4 0h-6m-6 -6h15m-6 0v-5\"/>"],
  "shirt": ["shirt", "<path d=\"M15 4l6 2v5h-3v8a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1v-8h-3v-5l6 -2a3 3 0 0 0 6 0\"/>"],
  "perfume": ["perfume", "<path d=\"M10 6v3\"/> <path d=\"M14 6v3\"/> <path d=\"M5 11a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2l0 -8\"/> <path d=\"M10 15a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\"/> <path d=\"M9 3h6v3h-6l0 -3\"/>"],
  "paw": ["paw", "<path d=\"M14.7 13.5c-1.1 -2 -1.441 -2.5 -2.7 -2.5c-1.259 0 -1.736 .755 -2.836 2.747c-.942 1.703 -2.846 1.845 -3.321 3.291c-.097 .265 -.145 .677 -.143 .962c0 1.176 .787 2 1.8 2c1.259 0 3 -1 4.5 -1s3.241 1 4.5 1c1.013 0 1.8 -.823 1.8 -2c0 -.285 -.049 -.697 -.146 -.962c-.475 -1.451 -2.512 -1.835 -3.454 -3.538\"/> <path d=\"M20.188 8.082a1.039 1.039 0 0 0 -.406 -.082h-.015c-.735 .012 -1.56 .75 -1.993 1.866c-.519 1.335 -.28 2.7 .538 3.052c.129 .055 .267 .082 .406 .082c.739 0 1.575 -.742 2.011 -1.866c.516 -1.335 .273 -2.7 -.54 -3.052l-.001 0\"/> <path d=\"M9.474 9c.055 0 .109 0 .163 -.011c.944 -.128 1.533 -1.346 1.32 -2.722c-.203 -1.297 -1.047 -2.267 -1.932 -2.267c-.055 0 -.109 0 -.163 .011c-.944 .128 -1.533 1.346 -1.32 2.722c.204 1.293 1.048 2.267 1.933 2.267\"/> <path d=\"M16.456 6.733c.214 -1.376 -.375 -2.594 -1.32 -2.722a1.164 1.164 0 0 0 -.162 -.011c-.885 0 -1.728 .97 -1.93 2.267c-.214 1.376 .375 2.594 1.32 2.722c.054 .007 .108 .011 .162 .011c.885 0 1.73 -.974 1.93 -2.267\"/> <path d=\"M5.69 12.918c.816 -.352 1.054 -1.719 .536 -3.052c-.436 -1.124 -1.271 -1.866 -2.009 -1.866c-.14 0 -.277 .027 -.407 .082c-.816 .352 -1.054 1.719 -.536 3.052c.436 1.124 1.271 1.866 2.009 1.866c.14 0 .277 -.027 .407 -.082\"/>"],
  "wand": ["wand", "<path d=\"M6 21l15 -15l-3 -3l-15 15l3 3\"/> <path d=\"M15 6l3 3\"/> <path d=\"M9 3a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2\"/> <path d=\"M19 13a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2\"/>"],
  "armchair": ["armchair", "<path d=\"M5 11a2 2 0 0 1 2 2v2h10v-2a2 2 0 1 1 4 0v4a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-4a2 2 0 0 1 2 -2\"/> <path d=\"M5 11v-5a3 3 0 0 1 3 -3h8a3 3 0 0 1 3 3v5\"/> <path d=\"M6 19v2\"/> <path d=\"M18 19v2\"/>"],
  "comment": ["message", "<path d=\"M8 9h8\"/> <path d=\"M8 13h6\"/> <path d=\"M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-5l-5 3v-3h-2a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3h12\"/>"],
  "group": ["custom", "<path d=\"M4 6v-1a1 1 0 0 1 1 -1h1\"/> <path d=\"M18 4h1a1 1 0 0 1 1 1v1\"/> <path d=\"M20 18v1a1 1 0 0 1 -1 1h-1\"/> <path d=\"M6 20h-1a1 1 0 0 1 -1 -1v-1\"/> <path d=\"M8 8h5v5h-5z\"/> <path d=\"M11 11h5v5h-5z\"/>"],
  "check": ["check", "<path d=\"M5 12l5 5l10 -10\"/>"],
  "close": ["x", "<path d=\"M18 6l-12 12\"/> <path d=\"M6 6l12 12\"/>"],
  "plus": ["plus", "<path d=\"M12 5l0 14\"/> <path d=\"M5 12l14 0\"/>"],
  "minus": ["minus", "<path d=\"M5 12l14 0\"/>"],
  "chevron-down": ["chevron-down", "<path d=\"M6 9l6 6l6 -6\"/>"],
  "chevron-up": ["chevron-up", "<path d=\"M6 15l6 -6l6 6\"/>"],
  "chevron-left": ["chevron-left", "<path d=\"M15 6l-6 6l6 6\"/>"],
  "chevron-right": ["chevron-right", "<path d=\"M9 6l6 6l-6 6\"/>"],
  "arrow-left": ["arrow-left", "<path d=\"M5 12l14 0\"/> <path d=\"M5 12l6 6\"/> <path d=\"M5 12l6 -6\"/>"],
  "arrow-right": ["arrow-right", "<path d=\"M5 12l14 0\"/> <path d=\"M13 18l6 -6\"/> <path d=\"M13 6l6 6\"/>"],
  // A keyframe drag kept to one axis, and a flow that loops (#426).
  "arrows-horizontal": ["arrows-horizontal", "<path d=\"M7 8l-4 4l4 4\"/> <path d=\"M17 8l4 4l-4 4\"/> <path d=\"M3 12l18 0\"/>"],
  "arrows-vertical": ["arrows-vertical", "<path d=\"M8 7l4 -4l4 4\"/> <path d=\"M8 17l4 4l4 -4\"/> <path d=\"M12 3l0 18\"/>"],
  "repeat": ["repeat", "<path d=\"M4 12v-3a3 3 0 0 1 3 -3h13m-3 -3l3 3l-3 3\"/> <path d=\"M20 12v3a3 3 0 0 1 -3 3h-13m3 3l-3 -3l3 -3\"/>"],
  "arrow-up": ["arrow-up", "<path d=\"M12 5l0 14\"/> <path d=\"M18 11l-6 -6\"/> <path d=\"M6 11l6 -6\"/>"],
  "arrow-down": ["arrow-down", "<path d=\"M12 5l0 14\"/> <path d=\"M18 13l-6 6\"/> <path d=\"M6 13l6 6\"/>"],
  "more": ["dots", "<path d=\"M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/>"],
  "more-vertical": ["dots-vertical", "<path d=\"M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M11 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M11 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/>"],
  "menu": ["menu-2", "<path d=\"M4 6l16 0\"/> <path d=\"M4 12l16 0\"/> <path d=\"M4 18l16 0\"/>"],
  "grip": ["grip-vertical", "<path d=\"M8 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M8 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M8 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M14 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M14 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M14 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/>"],
  "search": ["search", "<path d=\"M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0\"/> <path d=\"M21 21l-6 -6\"/>"],
  "filter": ["filter", "<path d=\"M4 4h16v2.172a2 2 0 0 1 -.586 1.414l-4.414 4.414v7l-6 2v-8.5l-4.48 -4.928a2 2 0 0 1 -.52 -1.345v-2.227\"/>"],
  "sort": ["arrows-sort", "<path d=\"M3 9l4 -4l4 4m-4 -4v14\"/> <path d=\"M21 15l-4 4l-4 -4m4 4v-14\"/>"],
  "sliders": ["adjustments-horizontal", "<path d=\"M12 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\"/> <path d=\"M4 6l8 0\"/> <path d=\"M16 6l4 0\"/> <path d=\"M6 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\"/> <path d=\"M4 12l2 0\"/> <path d=\"M10 12l10 0\"/> <path d=\"M15 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\"/> <path d=\"M4 18l11 0\"/> <path d=\"M19 18l1 0\"/>"],
  "refresh": ["refresh", "<path d=\"M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4\"/> <path d=\"M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4\"/>"],
  "undo": ["arrow-back-up", "<path d=\"M9 14l-4 -4l4 -4\"/> <path d=\"M5 10h11a4 4 0 1 1 0 8h-1\"/>"],
  "redo": ["arrow-forward-up", "<path d=\"M15 14l4 -4l-4 -4\"/> <path d=\"M19 10h-11a4 4 0 1 0 0 8h1\"/>"],
  "edit": ["pencil", "<path d=\"M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4\"/> <path d=\"M13.5 6.5l4 4\"/>"],
  "copy": ["copy", "<path d=\"M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667l0 -8.666\"/> <path d=\"M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1\"/>"],
  "trash": ["trash", "<path d=\"M4 7l16 0\"/> <path d=\"M10 11l0 6\"/> <path d=\"M14 11l0 6\"/> <path d=\"M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12\"/> <path d=\"M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3\"/>"],
  "download": ["download", "<path d=\"M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2\"/> <path d=\"M7 11l5 5l5 -5\"/> <path d=\"M12 4l0 12\"/>"],
  "upload": ["upload", "<path d=\"M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2\"/> <path d=\"M7 9l5 -5l5 5\"/> <path d=\"M12 4l0 12\"/>"],
  "external": ["external-link", "<path d=\"M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6\"/> <path d=\"M11 13l9 -9\"/> <path d=\"M15 4h5v5\"/>"],
  "link": ["link", "<path d=\"M9 15l6 -6\"/> <path d=\"M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464\"/> <path d=\"M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463\"/>"],
  "eye": ["eye", "<path d=\"M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0\"/> <path d=\"M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6\"/>"],
  "eye-off": ["eye-off", "<path d=\"M10.585 10.587a2 2 0 0 0 2.829 2.828\"/> <path d=\"M16.681 16.673a8.717 8.717 0 0 1 -4.681 1.327c-3.6 0 -6.6 -2 -9 -6c1.272 -2.12 2.712 -3.678 4.32 -4.674m2.86 -1.146a9.055 9.055 0 0 1 1.82 -.18c3.6 0 6.6 2 9 6c-.666 1.11 -1.379 2.067 -2.138 2.87\"/> <path d=\"M3 3l18 18\"/>"],
  "lock": ["lock", "<path d=\"M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6\"/> <path d=\"M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0\"/> <path d=\"M8 11v-4a4 4 0 1 1 8 0v4\"/>"],
  "unlock": ["lock-open", "<path d=\"M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2l0 -6\"/> <path d=\"M11 16a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M8 11v-5a4 4 0 0 1 8 0\"/>"],
  "user": ["user", "<path d=\"M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0\"/> <path d=\"M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2\"/>"],
  "users": ["users", "<path d=\"M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0\"/> <path d=\"M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2\"/> <path d=\"M16 3.13a4 4 0 0 1 0 7.75\"/> <path d=\"M21 21v-2a4 4 0 0 0 -3 -3.85\"/>"],
  "info": ["info-circle", "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0\"/> <path d=\"M12 9h.01\"/> <path d=\"M11 12h1v4h1\"/>"],
  "success": ["circle-check", "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\"/> <path d=\"M9 12l2 2l4 -4\"/>"],
  "error": ["circle-x", "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\"/> <path d=\"M10 10l4 4m0 -4l-4 4\"/>"],
  "warning": ["alert-triangle", "<path d=\"M12 9v4\"/> <path d=\"M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0\"/> <path d=\"M12 16h.01\"/>"],
  "alert": ["alert-circle", "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0\"/> <path d=\"M12 8v4\"/> <path d=\"M12 16h.01\"/>"],
  "help": ["help-circle", "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0\"/> <path d=\"M12 16v.01\"/> <path d=\"M12 13a2 2 0 0 0 .914 -3.782a1.98 1.98 0 0 0 -2.414 .483\"/>"],
  "star": ["star", "<path d=\"M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873l-6.158 -3.245\"/>"],
  "tag": ["tag", "<path d=\"M6.5 7.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592 -5.592a2.41 2.41 0 0 0 0 -3.408l-7.71 -7.71a2 2 0 0 0 -1.414 -.586h-5.172a3 3 0 0 0 -3 3\"/>"],
  "folder": ["folder", "<path d=\"M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2\"/>"],
  "folder-open": ["folder-open", "<path d=\"M5 19l2.757 -7.351a1 1 0 0 1 .936 -.649h12.307a1 1 0 0 1 .986 1.164l-.996 5.211a2 2 0 0 1 -1.964 1.625h-14.026a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2h4l3 3h7a2 2 0 0 1 2 2v2\"/>"],
  "folder-plus": ["folder-plus", "<path d=\"M12 19h-7a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2h4l3 3h7a2 2 0 0 1 2 2v3.5\"/> <path d=\"M16 19h6\"/> <path d=\"M19 16v6\"/>"],
  "file": ["file", "<path d=\"M14 3v4a1 1 0 0 0 1 1h4\"/> <path d=\"M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2\"/>"],
  "file-text": ["file-text", "<path d=\"M14 3v4a1 1 0 0 0 1 1h4\"/> <path d=\"M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2\"/> <path d=\"M9 9l1 0\"/> <path d=\"M9 13l6 0\"/> <path d=\"M9 17l6 0\"/>"],
  "file-plus": ["file-plus", "<path d=\"M14 3v4a1 1 0 0 0 1 1h4\"/> <path d=\"M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2\"/> <path d=\"M12 11l0 6\"/> <path d=\"M9 14l6 0\"/>"],
  "files": ["files", "<path d=\"M15 3v4a1 1 0 0 0 1 1h4\"/> <path d=\"M18 17h-7a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2h4l5 5v7a2 2 0 0 1 -2 2\"/> <path d=\"M16 17v2a2 2 0 0 1 -2 2h-7a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2h2\"/>"],
  "image": ["photo", "<path d=\"M15 8h.01\"/> <path d=\"M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-12\"/> <path d=\"M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5\"/> <path d=\"M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3\"/>"],
  "stage": ["custom", "<path d=\"M3 4h18\"/> <path d=\"M4 4v10c3 -1 5 -5 5 -10\"/> <path d=\"M20 4v10c-3 -1 -5 -5 -5 -10\"/> <path d=\"M5 17h14l2 3h-18l2 -3\"/>"],
  "home": ["home", "<path d=\"M5 12l-2 0l9 -9l9 9l-2 0\"/> <path d=\"M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7\"/> <path d=\"M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6\"/>"],
  "grid": ["layout-grid", "<path d=\"M4 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4\"/> <path d=\"M14 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4\"/> <path d=\"M4 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4\"/> <path d=\"M14 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4\"/>"],
  "list": ["list", "<path d=\"M9 6l11 0\"/> <path d=\"M9 12l11 0\"/> <path d=\"M9 18l11 0\"/> <path d=\"M5 6l0 .01\"/> <path d=\"M5 12l0 .01\"/> <path d=\"M5 18l0 .01\"/>"],
  "layers": ["stack-2", "<path d=\"M12 4l-8 4l8 4l8 -4l-8 -4\"/> <path d=\"M4 12l8 4l8 -4\"/> <path d=\"M4 16l8 4l8 -4\"/>"],
  "window": ["app-window", "<path d=\"M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10\"/> <path d=\"M6 8h.01\"/> <path d=\"M9 8h.01\"/>"],
  "maximize": ["square", "<path d=\"M3 5a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14\"/>"],
  "restore": ["box-multiple", "<path d=\"M7 5a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2l0 -10\"/> <path d=\"M17 17v2a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2h2\"/>"],
  // The task view (virtual desktops): its own glyph, "layers" is the Layers panel's.
  "task-view": ["versions", "<path d=\"M10 7a2 2 0 0 1 2 -2h6a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-6a2 2 0 0 1 -2 -2l0 -10\"/> <path d=\"M7 7l0 10\"/> <path d=\"M4 8l0 8\"/>"],
  "activity": ["activity", "<path d=\"M3 12h4l3 8l4 -16l3 8h4\"/>"],
  "apps": ["apps", "<path d=\"M4 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4\"/> <path d=\"M4 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4\"/> <path d=\"M14 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4\"/> <path d=\"M14 7l6 0\"/> <path d=\"M17 4l0 6\"/>"],
  "sidebar": ["layout-sidebar", "<path d=\"M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12\"/> <path d=\"M9 4l0 16\"/>"],
  "columns": ["layout-columns", "<path d=\"M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12\"/> <path d=\"M12 4l0 16\"/>"],
  "rows": ["layout-rows", "<path d=\"M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12\"/> <path d=\"M4 12l16 0\"/>"],
  "camera": ["camera", "<path d=\"M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2\"/> <path d=\"M9 13a3 3 0 1 0 6 0a3 3 0 0 0 -6 0\"/>"],
  "video": ["video", "<path d=\"M15 10l4.553 -2.276a1 1 0 0 1 1.447 .894v6.764a1 1 0 0 1 -1.447 .894l-4.553 -2.276v-4\"/> <path d=\"M3 8a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2l0 -8\"/>"],
  "lens": ["aperture", "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\"/> <path d=\"M3.6 15h10.55\"/> <path d=\"M6.551 4.938l3.26 10.034\"/> <path d=\"M17.032 4.636l-8.535 6.201\"/> <path d=\"M20.559 14.51l-8.535 -6.201\"/> <path d=\"M12.257 20.916l3.261 -10.034\"/>"],
  "play": ["player-play", "<path d=\"M7 4v16l13 -8l-13 -8\"/>"],
  "pause": ["player-pause", "<path d=\"M6 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12\"/> <path d=\"M14 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12\"/>"],
  "stop": ["player-stop", "<path d=\"M5 7a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2l0 -10\"/>"],
  "record": ["player-record", "<path d=\"M5 12a7 7 0 1 0 14 0a7 7 0 1 0 -14 0\"/>"],
  "skip-forward": ["player-skip-forward", "<path d=\"M4 5v14l12 -7l-12 -7\"/> <path d=\"M20 5l0 14\"/>"],
  "skip-back": ["player-skip-back", "<path d=\"M20 5v14l-12 -7l12 -7\"/> <path d=\"M4 5l0 14\"/>"],
  "pin": ["map-pin", "<path d=\"M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0\"/> <path d=\"M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0\"/>"],
  "pins": ["map-pins", "<path d=\"M10.828 9.828a4 4 0 1 0 -5.656 0l2.828 2.829l2.828 -2.829\"/> <path d=\"M8 7l0 .01\"/> <path d=\"M18.828 17.828a4 4 0 1 0 -5.656 0l2.828 2.829l2.828 -2.829\"/> <path d=\"M16 15l0 .01\"/>"],
  "map": ["map", "<path d=\"M3 7l6 -3l6 3l6 -3v13l-6 3l-6 -3l-6 3v-13\"/> <path d=\"M9 4v13\"/> <path d=\"M15 7v13\"/>"],
  "route": ["route", "<path d=\"M3 19a2 2 0 1 0 4 0a2 2 0 0 0 -4 0\"/> <path d=\"M19 7a2 2 0 1 0 0 -4a2 2 0 0 0 0 4\"/> <path d=\"M11 19h5.5a3.5 3.5 0 0 0 0 -7h-8a3.5 3.5 0 0 1 0 -7h4.5\"/>"],
  "location": ["current-location", "<path d=\"M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0\"/> <path d=\"M4 12a8 8 0 1 0 16 0a8 8 0 1 0 -16 0\"/> <path d=\"M12 2l0 2\"/> <path d=\"M12 20l0 2\"/> <path d=\"M20 12l2 0\"/> <path d=\"M2 12l2 0\"/>"],
  "compass": ["compass", "<path d=\"M8 16l2 -6l6 -2l-2 6l-6 2\"/> <path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\"/> <path d=\"M12 3l0 2\"/> <path d=\"M12 19l0 2\"/> <path d=\"M3 12l2 0\"/> <path d=\"M19 12l2 0\"/>"],
  "world": ["world", "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0\"/> <path d=\"M3.6 9h16.8\"/> <path d=\"M3.6 15h16.8\"/> <path d=\"M11.5 3a17 17 0 0 0 0 18\"/> <path d=\"M12.5 3a17 17 0 0 1 0 18\"/>"],
  "building": ["building", "<path d=\"M3 21l18 0\"/> <path d=\"M9 8l1 0\"/> <path d=\"M9 12l1 0\"/> <path d=\"M9 16l1 0\"/> <path d=\"M14 8l1 0\"/> <path d=\"M14 12l1 0\"/> <path d=\"M14 16l1 0\"/> <path d=\"M5 21v-16a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v16\"/>"],
  "mountain": ["mountain", "<path d=\"M3 20h18l-6.921 -14.612a2.3 2.3 0 0 0 -4.158 0l-6.921 14.612\"/> <path d=\"M7.5 11l2 2.5l2.5 -2.5l2 3l2.5 -2\"/>"],
  "trees": ["trees", "<path d=\"M16 5l3 3l-2 1l4 4l-3 1l4 4h-9\"/> <path d=\"M15 21l0 -3\"/> <path d=\"M8 13l-2 -2\"/> <path d=\"M8 12l2 -2\"/> <path d=\"M8 21v-13\"/> <path d=\"M5.824 16a3 3 0 0 1 -2.743 -3.69a3 3 0 0 1 .304 -4.833a3 3 0 0 1 4.615 -3.707a3 3 0 0 1 4.614 3.707a3 3 0 0 1 .305 4.833a3 3 0 0 1 -2.919 3.695h-4l-.176 -.005\"/>"],
  "clock": ["clock", "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0\"/> <path d=\"M12 7v5l3 3\"/>"],
  "calendar": ["calendar", "<path d=\"M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12\"/> <path d=\"M16 3v4\"/> <path d=\"M8 3v4\"/> <path d=\"M4 11h16\"/>"],
  "calendar-event": ["calendar-event", "<path d=\"M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12\"/> <path d=\"M16 3l0 4\"/> <path d=\"M8 3l0 4\"/> <path d=\"M4 11l16 0\"/> <path d=\"M8 15h2v2h-2l0 -2\"/>"],
  "history": ["history", "<path d=\"M12 8l0 4l2 2\"/> <path d=\"M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5\"/>"],
  "hourglass": ["hourglass", "<path d=\"M6.5 7h11\"/> <path d=\"M6.5 17h11\"/> <path d=\"M6 20v-2a6 6 0 1 1 12 0v2a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1\"/> <path d=\"M6 4v2a6 6 0 1 0 12 0v-2a1 1 0 0 0 -1 -1h-10a1 1 0 0 0 -1 1\"/>"],
  "alarm": ["alarm", "<path d=\"M5 13a7 7 0 1 0 14 0a7 7 0 1 0 -14 0\"/> <path d=\"M12 10l0 3l2 0\"/> <path d=\"M7 4l-2.75 2\"/> <path d=\"M17 4l2.75 2\"/>"],
  "sun": ["sun", "<path d=\"M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0\"/> <path d=\"M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7\"/>"],
  "moon": ["moon", "<path d=\"M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454l0 .008\"/>"],
  "moon-stars": ["moon-stars", "<path d=\"M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454l0 .008\"/> <path d=\"M17 4a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2\"/> <path d=\"M19 11h2m-1 -1v2\"/>"],
  "sunrise": ["sunrise", "<path d=\"M3 17h1m16 0h1m-15.4 -6.4l.7 .7m12.1 -.7l-.7 .7m-9.7 5.7a4 4 0 0 1 8 0\"/> <path d=\"M3 21l18 0\"/> <path d=\"M12 9v-6l3 3m-6 0l3 -3\"/>"],
  "sunset": ["sunset", "<path d=\"M3 17h1m16 0h1m-15.4 -6.4l.7 .7m12.1 -.7l-.7 .7m-9.7 5.7a4 4 0 0 1 8 0\"/> <path d=\"M3 21l18 0\"/> <path d=\"M12 3v6l3 -3m-6 0l3 3\"/>"],
  "sun-high": ["sun-high", "<path d=\"M14.828 14.828a4 4 0 1 0 -5.656 -5.656a4 4 0 0 0 5.656 5.656\"/> <path d=\"M6.343 17.657l-1.414 1.414\"/> <path d=\"M6.343 6.343l-1.414 -1.414\"/> <path d=\"M17.657 6.343l1.414 -1.414\"/> <path d=\"M17.657 17.657l1.414 1.414\"/> <path d=\"M4 12h-2\"/> <path d=\"M12 4v-2\"/> <path d=\"M20 12h2\"/> <path d=\"M12 20v2\"/>"],
  "sun-low": ["sun-low", "<path d=\"M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0\"/> <path d=\"M4 12h.01\"/> <path d=\"M12 4v.01\"/> <path d=\"M20 12h.01\"/> <path d=\"M12 20v.01\"/> <path d=\"M6.31 6.31l-.01 -.01\"/> <path d=\"M17.71 6.31l-.01 -.01\"/> <path d=\"M17.7 17.7l.01 .01\"/> <path d=\"M6.3 17.7l.01 .01\"/>"],
  "cloud": ["cloud", "<path d=\"M6.657 18c-2.572 0 -4.657 -2.007 -4.657 -4.483c0 -2.475 2.085 -4.482 4.657 -4.482c.393 -1.762 1.794 -3.2 3.675 -3.773c1.88 -.572 3.956 -.193 5.444 1c1.488 1.19 2.162 3.007 1.77 4.769h.99c1.913 0 3.464 1.56 3.464 3.486c0 1.927 -1.551 3.487 -3.465 3.487h-11.878\"/>"],
  "cloud-rain": ["cloud-rain", "<path d=\"M7 18a4.6 4.4 0 0 1 0 -9a5 4.5 0 0 1 11 2h1a3.5 3.5 0 0 1 0 7\"/> <path d=\"M11 13v2m0 3v2m4 -5v2m0 3v2\"/>"],
  "cloud-snow": ["cloud-snow", "<path d=\"M7 18a4.6 4.4 0 0 1 0 -9a5 4.5 0 0 1 11 2h1a3.5 3.5 0 0 1 0 7\"/> <path d=\"M11 15v.01m0 3v.01m0 3v.01m4 -4v.01m0 3v.01\"/>"],
  "cloud-storm": ["cloud-storm", "<path d=\"M7 18a4.6 4.4 0 0 1 0 -9a5 4.5 0 0 1 11 2h1a3.5 3.5 0 0 1 0 7h-1\"/> <path d=\"M13 14l-2 4l3 0l-2 4\"/>"],
  "wind": ["wind", "<path d=\"M5 8h8.5a2.5 2.5 0 1 0 -2.34 -3.24\"/> <path d=\"M3 12h15.5a2.5 2.5 0 1 1 -2.34 3.24\"/> <path d=\"M4 16h5.5a2.5 2.5 0 1 1 -2.34 3.24\"/>"],
  "temperature": ["temperature", "<path d=\"M10 13.5a4 4 0 1 0 4 0v-8.5a2 2 0 0 0 -4 0v8.5\"/> <path d=\"M10 9l4 0\"/>"],
  "droplet": ["droplet", "<path d=\"M7.502 19.423c2.602 2.105 6.395 2.105 8.996 0c2.602 -2.105 3.262 -5.708 1.566 -8.546l-4.89 -7.26c-.42 -.625 -1.287 -.803 -1.936 -.397a1.376 1.376 0 0 0 -.41 .397l-4.893 7.26c-1.695 2.838 -1.035 6.441 1.567 8.546\"/>"],
  "haze": ["haze", "<path d=\"M3 12h1\"/> <path d=\"M12 3v1\"/> <path d=\"M20 12h1\"/> <path d=\"M5.6 5.6l.7 .7\"/> <path d=\"M18.4 5.6l-.7 .7\"/> <path d=\"M8 12a4 4 0 1 1 8 0\"/> <path d=\"M3 16h18\"/> <path d=\"M3 20h18\"/>"],
  "snowflake": ["snowflake", "<path d=\"M10 4l2 1l2 -1\"/> <path d=\"M12 2v6.5l3 1.72\"/> <path d=\"M17.928 6.268l.134 2.232l1.866 1.232\"/> <path d=\"M20.66 7l-5.629 3.25l.01 3.458\"/> <path d=\"M19.928 14.268l-1.866 1.232l-.134 2.232\"/> <path d=\"M20.66 17l-5.629 -3.25l-2.99 1.738\"/> <path d=\"M14 20l-2 -1l-2 1\"/> <path d=\"M12 22v-6.5l-3 -1.72\"/> <path d=\"M6.072 17.732l-.134 -2.232l-1.866 -1.232\"/> <path d=\"M3.34 17l5.629 -3.25l-.01 -3.458\"/> <path d=\"M4.072 9.732l1.866 -1.232l.134 -2.232\"/> <path d=\"M3.34 7l5.629 3.25l2.99 -1.738\"/>"],
  "umbrella": ["umbrella", "<path d=\"M4 12a8 8 0 0 1 16 0l-16 0\"/> <path d=\"M12 12v6a2 2 0 0 0 4 0\"/>"],
  "save": ["device-floppy", "<path d=\"M6 4h10l4 4v10a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2\"/> <path d=\"M10 14a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\"/> <path d=\"M14 4l0 4l-6 0l0 -4\"/>"],
  "share": ["share", "<path d=\"M3 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0\"/> <path d=\"M15 6a3 3 0 1 0 6 0a3 3 0 1 0 -6 0\"/> <path d=\"M15 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0\"/> <path d=\"M8.7 10.7l6.6 -3.4\"/> <path d=\"M8.7 13.3l6.6 3.4\"/>"],
  "scissors": ["scissors", "<path d=\"M3 7a3 3 0 1 0 6 0a3 3 0 1 0 -6 0\"/> <path d=\"M3 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0\"/> <path d=\"M8.6 8.6l10.4 10.4\"/> <path d=\"M8.6 15.4l10.4 -10.4\"/>"],
  "clipboard": ["clipboard", "<path d=\"M9 5h-2a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-12a2 2 0 0 0 -2 -2h-2\"/> <path d=\"M9 5a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2a2 2 0 0 1 -2 2h-2a2 2 0 0 1 -2 -2\"/>"],
  "archive": ["archive", "<path d=\"M3 6a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2\"/> <path d=\"M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-10\"/> <path d=\"M10 12l4 0\"/>"],
  "rotate": ["rotate", "<path d=\"M19.95 11a8 8 0 1 0 -.5 4m.5 5v-5h-5\"/>"],
  "rotate-cw": ["rotate-clockwise", "<path d=\"M4.05 11a8 8 0 1 1 .5 4m-.5 5v-5h5\"/>"],
  "crop": ["crop", "<path d=\"M8 5v10a1 1 0 0 0 1 1h10\"/> <path d=\"M5 8h10a1 1 0 0 1 1 1v10\"/>"],
  "zoom-in": ["zoom-in", "<path d=\"M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0\"/> <path d=\"M7 10l6 0\"/> <path d=\"M10 7l0 6\"/> <path d=\"M21 21l-6 -6\"/>"],
  "zoom-out": ["zoom-out", "<path d=\"M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0\"/> <path d=\"M7 10l6 0\"/> <path d=\"M21 21l-6 -6\"/>"],
  "expand": ["arrows-maximize", "<path d=\"M16 4l4 0l0 4\"/> <path d=\"M14 10l6 -6\"/> <path d=\"M8 20l-4 0l0 -4\"/> <path d=\"M4 20l6 -6\"/> <path d=\"M16 20l4 0l0 -4\"/> <path d=\"M14 14l6 6\"/> <path d=\"M8 4l-4 0l0 4\"/> <path d=\"M4 4l6 6\"/>"],
  "collapse": ["arrows-minimize", "<path d=\"M5 9l4 0l0 -4\"/> <path d=\"M3 3l6 6\"/> <path d=\"M5 15l4 0l0 4\"/> <path d=\"M3 21l6 -6\"/> <path d=\"M19 9l-4 0l0 -4\"/> <path d=\"M15 9l6 -6\"/> <path d=\"M19 15l-4 0l0 4\"/> <path d=\"M15 15l6 6\"/>"],
  "bookmark": ["bookmark", "<path d=\"M18 7v14l-6 -4l-6 4v-14a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4\"/>"],
  "heart": ["heart", "<path d=\"M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572\"/>"],
  "flag": ["flag", "<path d=\"M5 5a5 5 0 0 1 7 0a5 5 0 0 0 7 0v9a5 5 0 0 1 -7 0a5 5 0 0 0 -7 0v-9\"/> <path d=\"M5 21v-7\"/>"],
  "pinned": ["pinned", "<path d=\"M9 4v6l-2 4v2h10v-2l-2 -4v-6\"/> <path d=\"M12 16l0 5\"/> <path d=\"M8 4l8 0\"/>"],
  "send": ["send", "<path d=\"M10 14l11 -11\"/> <path d=\"M21 3l-6.5 18a.55 .55 0 0 1 -1 0l-3.5 -7l-7 -3.5a.55 .55 0 0 1 0 -1l18 -6.5\"/>"],
  "printer": ["printer", "<path d=\"M17 17h2a2 2 0 0 0 2 -2v-4a2 2 0 0 0 -2 -2h-14a2 2 0 0 0 -2 2v4a2 2 0 0 0 2 2h2\"/> <path d=\"M17 9v-4a2 2 0 0 0 -2 -2h-6a2 2 0 0 0 -2 2v4\"/> <path d=\"M7 15a2 2 0 0 1 2 -2h6a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-6a2 2 0 0 1 -2 -2l0 -4\"/>"],
  "settings": ["settings", "<path d=\"M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065\"/> <path d=\"M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0\"/>"],
  "logout": ["logout", "<path d=\"M14 8v-2a2 2 0 0 0 -2 -2h-7a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2 -2v-2\"/> <path d=\"M9 12h12l-3 -3\"/> <path d=\"M18 15l3 -3\"/>"],
  "login": ["login", "<path d=\"M15 8v-2a2 2 0 0 0 -2 -2h-7a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2 -2v-2\"/> <path d=\"M21 12h-13l3 -3\"/> <path d=\"M11 15l-3 -3\"/>"],
  "command": ["command", "<path d=\"M7 9a2 2 0 1 1 2 -2v10a2 2 0 1 1 -2 -2h10a2 2 0 1 1 -2 2v-10a2 2 0 1 1 2 2h-10\"/>"],
  "keyboard": ["keyboard", "<path d=\"M2 8a2 2 0 0 1 2 -2h16a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2l0 -8\"/> <path d=\"M6 10l0 .01\"/> <path d=\"M10 10l0 .01\"/> <path d=\"M14 10l0 .01\"/> <path d=\"M18 10l0 .01\"/> <path d=\"M6 14l0 .01\"/> <path d=\"M18 14l0 .01\"/> <path d=\"M10 14l4 .01\"/>"],
  "note": ["note", "<path d=\"M13 20l7 -7\"/> <path d=\"M13 20v-6a1 1 0 0 1 1 -1h6v-7a2 2 0 0 0 -2 -2h-12a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h7\"/>"],
  "notes": ["notes", "<path d=\"M5 5a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2l0 -14\"/> <path d=\"M9 7l6 0\"/> <path d=\"M9 11l6 0\"/> <path d=\"M9 15l4 0\"/>"],
  "palette": ["palette", "<path d=\"M12 21a9 9 0 0 1 0 -18c4.97 0 9 3.582 9 8c0 1.06 -.474 2.078 -1.318 2.828c-.844 .75 -1.989 1.172 -3.182 1.172h-2.5a2 2 0 0 0 -1 3.75a1.3 1.3 0 0 1 -1 2.25\"/> <path d=\"M7.5 10.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M11.5 7.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M15.5 10.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/>"],
  "brush": ["brush", "<path d=\"M3 21v-4a4 4 0 1 1 4 4h-4\"/> <path d=\"M21 3a16 16 0 0 0 -12.8 10.2\"/> <path d=\"M21 3a16 16 0 0 1 -10.2 12.8\"/> <path d=\"M10.6 9a9 9 0 0 1 4.4 4.4\"/>"],
  "ruler": ["ruler-measure", "<path d=\"M19.875 12c.621 0 1.125 .512 1.125 1.143v5.714c0 .631 -.504 1.143 -1.125 1.143h-15.875a1 1 0 0 1 -1 -1v-5.857c0 -.631 .504 -1.143 1.125 -1.143h15.75\"/> <path d=\"M9 12v2\"/> <path d=\"M6 12v3\"/> <path d=\"M12 12v3\"/> <path d=\"M18 12v3\"/> <path d=\"M15 12v2\"/> <path d=\"M3 3v4\"/> <path d=\"M3 5h18\"/> <path d=\"M21 3v4\"/>"],
  "focus": ["focus-centered", "<path d=\"M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M4 8v-2a2 2 0 0 1 2 -2h2\"/> <path d=\"M4 16v2a2 2 0 0 0 2 2h2\"/> <path d=\"M16 4h2a2 2 0 0 1 2 2v2\"/> <path d=\"M16 20h2a2 2 0 0 0 2 -2v-2\"/>"],
  "frame": ["frame", "<path d=\"M4 7l16 0\"/> <path d=\"M4 17l16 0\"/> <path d=\"M7 4l0 16\"/> <path d=\"M17 4l0 16\"/>"],
  "crosshair": ["crosshair", "<path d=\"M4 8v-2a2 2 0 0 1 2 -2h2\"/> <path d=\"M4 16v2a2 2 0 0 0 2 2h2\"/> <path d=\"M16 4h2a2 2 0 0 1 2 2v2\"/> <path d=\"M16 20h2a2 2 0 0 0 2 -2v-2\"/> <path d=\"M9 12l6 0\"/> <path d=\"M12 9l0 6\"/>"],
  "swatch": ["color-swatch", "<path d=\"M19 3h-4a2 2 0 0 0 -2 2v12a4 4 0 0 0 8 0v-12a2 2 0 0 0 -2 -2\"/> <path d=\"M13 7.35l-2 -2a2 2 0 0 0 -2.828 0l-2.828 2.828a2 2 0 0 0 0 2.828l9 9\"/> <path d=\"M7.3 13h-2.3a2 2 0 0 0 -2 2v4a2 2 0 0 0 2 2h12\"/> <path d=\"M17 17l0 .01\"/>"],
  "ban": ["ban", "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\"/> <path d=\"M5.7 5.7l12.6 12.6\"/>"],
  "loader": ["loader-2", "<path d=\"M12 3a9 9 0 1 0 9 9\"/>"],
  "bell": ["bell", "<path d=\"M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3h-16a4 4 0 0 0 2 -3v-3a7 7 0 0 1 4 -6\"/> <path d=\"M9 17v1a3 3 0 0 0 6 0v-1\"/>"],
  "bell-off": ["bell-off", "<path d=\"M9.346 5.353c.21 -.129 .428 -.246 .654 -.353a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3m-1 3h-13a4 4 0 0 0 2 -3v-3a6.996 6.996 0 0 1 1.273 -3.707\"/> <path d=\"M9 17v1a3 3 0 0 0 6 0v-1\"/> <path d=\"M3 3l18 18\"/>"],
  "cloud-off": ["cloud-off", "<path d=\"M9.58 5.548c.24 -.11 .492 -.207 .752 -.286c1.88 -.572 3.956 -.193 5.444 1c1.488 1.19 2.162 3.007 1.77 4.769h.99c1.913 0 3.464 1.56 3.464 3.486c0 .957 -.383 1.824 -1.003 2.454m-2.997 1.033h-11.343c-2.572 -.004 -4.657 -2.011 -4.657 -4.487c0 -2.475 2.085 -4.482 4.657 -4.482c.13 -.582 .37 -1.128 .7 -1.62\"/> <path d=\"M3 3l18 18\"/>"],
  "wifi": ["wifi", "<path d=\"M12 18l.01 0\"/> <path d=\"M9.172 15.172a4 4 0 0 1 5.656 0\"/> <path d=\"M6.343 12.343a8 8 0 0 1 11.314 0\"/> <path d=\"M3.515 9.515c4.686 -4.687 12.284 -4.687 17 0\"/>"],
  "wifi-off": ["wifi-off", "<path d=\"M12 18l.01 0\"/> <path d=\"M9.172 15.172a4 4 0 0 1 5.656 0\"/> <path d=\"M6.343 12.343a7.963 7.963 0 0 1 3.864 -2.14m4.163 .155a7.965 7.965 0 0 1 3.287 2\"/> <path d=\"M3.515 9.515a12 12 0 0 1 3.544 -2.455m3.101 -.92a12 12 0 0 1 10.325 3.374\"/> <path d=\"M3 3l18 18\"/>"],
  "cloud-upload": ["cloud-upload", "<path d=\"M7 18a4.6 4.4 0 0 1 0 -9a5 4.5 0 0 1 11 2h1a3.5 3.5 0 0 1 0 7h-1\"/> <path d=\"M9 15l3 -3l3 3\"/> <path d=\"M12 12l0 9\"/>"],
  "cloud-download": ["cloud-download", "<path d=\"M19 18a3.5 3.5 0 0 0 0 -7h-1a5 4.5 0 0 0 -11 -2a4.6 4.4 0 0 0 -2.1 8.4\"/> <path d=\"M12 13l0 9\"/> <path d=\"M9 19l3 3l3 -3\"/>"],
  "database": ["database", "<path d=\"M4 6a8 3 0 1 0 16 0a8 3 0 1 0 -16 0\"/> <path d=\"M4 6v6a8 3 0 0 0 16 0v-6\"/> <path d=\"M4 12v6a8 3 0 0 0 16 0v-6\"/>"],
  "server": ["server", "<path d=\"M3 7a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v2a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-2\"/> <path d=\"M3 15a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v2a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3l0 -2\"/> <path d=\"M7 8l0 .01\"/> <path d=\"M7 16l0 .01\"/>"],
  "file-zip": ["file-zip", "<path d=\"M6 20.735a2 2 0 0 1 -1 -1.735v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2h-1\"/> <path d=\"M11 17a2 2 0 0 1 2 2v2a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1v-2a2 2 0 0 1 2 -2\"/> <path d=\"M11 5l-1 0\"/> <path d=\"M13 7l-1 0\"/> <path d=\"M11 9l-1 0\"/> <path d=\"M13 11l-1 0\"/> <path d=\"M11 13l-1 0\"/> <path d=\"M13 15l-1 0\"/>"],
  "mobile": ["device-mobile", "<path d=\"M6 5a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2v-14\"/> <path d=\"M11 4h2\"/> <path d=\"M12 17v.01\"/>"],
  "desktop": ["device-desktop", "<path d=\"M3 5a1 1 0 0 1 1 -1h16a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-10\"/> <path d=\"M7 20h10\"/> <path d=\"M9 16v4\"/> <path d=\"M15 16v4\"/>"],
  "tablet": ["device-tablet", "<path d=\"M5 4a1 1 0 0 1 1 -1h12a1 1 0 0 1 1 1v16a1 1 0 0 1 -1 1h-12a1 1 0 0 1 -1 -1v-16\"/> <path d=\"M11 17a1 1 0 1 0 2 0a1 1 0 0 0 -2 0\"/>"],
  "flashlight": ["flashlight", "<path d=\"M8 3h8v3l-2 3v10a2 2 0 0 1 -2 2a2 2 0 0 1 -2 -2v-10l-2 -3z\"/> <path d=\"M8 6h8\"/> <path d=\"M12 12v2\"/>"],
  "bulb": ["bulb", "<path d=\"M3 12h1m8 -9v1m8 8h1m-15.4 -6.4l.7 .7m12.1 -.7l-.7 .7\"/> <path d=\"M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0 -1 3a2 2 0 0 1 -4 0a3.5 3.5 0 0 0 -1 -3\"/> <path d=\"M9.7 17l4.6 0\"/>"],
  "battery": ["battery", "<path d=\"M6 7h11a2 2 0 0 1 2 2v.5a.5 .5 0 0 0 .5 .5a.5 .5 0 0 1 .5 .5v3a.5 .5 0 0 1 -.5 .5a.5 .5 0 0 0 -.5 .5v.5a2 2 0 0 1 -2 2h-11a2 2 0 0 1 -2 -2v-6a2 2 0 0 1 2 -2\"/>"],
  "battery-charging": ["battery-charging", "<path d=\"M16 7h1a2 2 0 0 1 2 2v.5a.5 .5 0 0 0 .5 .5a.5 .5 0 0 1 .5 .5v3a.5 .5 0 0 1 -.5 .5a.5 .5 0 0 0 -.5 .5v.5a2 2 0 0 1 -2 2h-2\"/> <path d=\"M8 7h-2a2 2 0 0 0 -2 2v6a2 2 0 0 0 2 2h1\"/> <path d=\"M12 8l-2 4h3l-2 4\"/>"],
  "plug": ["plug", "<path d=\"M9.785 6l8.215 8.215l-2.054 2.054a5.81 5.81 0 1 1 -8.215 -8.215l2.054 -2.054\"/> <path d=\"M4 20l3.5 -3.5\"/> <path d=\"M15 4l-3.5 3.5\"/> <path d=\"M20 9l-3.5 3.5\"/>"],
  "bluetooth": ["bluetooth", "<path d=\"M7 8l10 8l-5 4l0 -16l5 4l-10 8\"/>"],
  "antenna": ["antenna", "<path d=\"M20 4v8\"/> <path d=\"M16 4.5v7\"/> <path d=\"M12 5v16\"/> <path d=\"M8 5.5v5\"/> <path d=\"M4 6v4\"/> <path d=\"M20 8h-16\"/>"],
  "usb": ["usb", "<path d=\"M10 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\"/> <path d=\"M12 17v-11.5\"/> <path d=\"M7 10v3l5 3\"/> <path d=\"M12 14.5l5 -2v-2.5\"/> <path d=\"M16 10h2v-2h-2l0 2\"/> <path d=\"M6 9a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\"/> <path d=\"M10 5.5h4l-2 -2.5l-2 2.5\"/>"],
  "sd-card": ["device-sd-card", "<path d=\"M7 21h10a2 2 0 0 0 2 -2v-14a2 2 0 0 0 -2 -2h-6.172a2 2 0 0 0 -1.414 .586l-3.828 3.828a2 2 0 0 0 -.586 1.414v10.172a2 2 0 0 0 2 2\"/> <path d=\"M13 6v2\"/> <path d=\"M16 6v2\"/> <path d=\"M10 7v1\"/>"],
  "drone": ["drone", "<path d=\"M10 10h4v4h-4l0 -4\"/> <path d=\"M10 10l-3.5 -3.5\"/> <path d=\"M9.96 6a3.5 3.5 0 1 0 -3.96 3.96\"/> <path d=\"M14 10l3.5 -3.5\"/> <path d=\"M18 9.96a3.5 3.5 0 1 0 -3.96 -3.96\"/> <path d=\"M14 14l3.5 3.5\"/> <path d=\"M14.04 18a3.5 3.5 0 1 0 3.96 -3.96\"/> <path d=\"M10 14l-3.5 3.5\"/> <path d=\"M6 14.04a3.5 3.5 0 1 0 3.96 3.96\"/>"],
  "microphone": ["microphone", "<path d=\"M9 5a3 3 0 0 1 3 -3a3 3 0 0 1 3 3v5a3 3 0 0 1 -3 3a3 3 0 0 1 -3 -3l0 -5\"/> <path d=\"M5 10a7 7 0 0 0 14 0\"/> <path d=\"M8 21l8 0\"/> <path d=\"M12 17l0 4\"/>"],
  "volume": ["volume", "<path d=\"M15 8a5 5 0 0 1 0 8\"/> <path d=\"M17.7 5a9 9 0 0 1 0 14\"/> <path d=\"M6 15h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5\"/>"],
  "volume-off": ["volume-off", "<path d=\"M15 8a5 5 0 0 1 1.912 4.934m-1.377 2.602a5 5 0 0 1 -.535 .464\"/> <path d=\"M17.7 5a9 9 0 0 1 2.362 11.086m-1.676 2.299a9 9 0 0 1 -.686 .615\"/> <path d=\"M9.069 5.054l.431 -.554a.8 .8 0 0 1 1.5 .5v2m0 4v8a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l1.294 -1.664\"/> <path d=\"M3 3l18 18\"/>"],
  "slideshow": ["slideshow", "<path d=\"M15 6l.01 0\"/> <path d=\"M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3l0 -8\"/> <path d=\"M3 13l4 -4a3 5 0 0 1 3 0l4 4\"/> <path d=\"M13 12l2 -2a3 5 0 0 1 3 0l3 3\"/> <path d=\"M8 21l.01 0\"/> <path d=\"M12 21l.01 0\"/> <path d=\"M16 21l.01 0\"/>"],
  "brightness": ["brightness", "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\"/> <path d=\"M12 3l0 18\"/> <path d=\"M12 9l4.65 -4.65\"/> <path d=\"M12 14.3l7.37 -7.37\"/> <path d=\"M12 19.6l8.85 -8.85\"/>"],
  "contrast": ["contrast", "<path d=\"M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0\"/> <path d=\"M12 17a5 5 0 0 0 0 -10v10\"/>"],
  "color-filter": ["color-filter", "<path d=\"M13.58 13.79c.27 .68 .42 1.43 .42 2.21c0 1.77 -.77 3.37 -2 4.46a5.93 5.93 0 0 1 -4 1.54c-3.31 0 -6 -2.69 -6 -6c0 -2.76 1.88 -5.1 4.42 -5.79\"/> <path d=\"M17.58 10.21c2.54 .69 4.42 3.03 4.42 5.79c0 3.31 -2.69 6 -6 6a5.93 5.93 0 0 1 -4 -1.54\"/> <path d=\"M6 8a6 6 0 1 0 12 0a6 6 0 1 0 -12 0\"/>"],
  "puzzle": ["puzzle", "<path d=\"M4 7h3a1 1 0 0 0 1 -1v-1a2 2 0 0 1 4 0v1a1 1 0 0 0 1 1h3a1 1 0 0 1 1 1v3a1 1 0 0 0 1 1h1a2 2 0 0 1 0 4h-1a1 1 0 0 0 -1 1v3a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-1a2 2 0 0 0 -4 0v1a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1h1a2 2 0 0 0 0 -4h-1a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1\"/>"],
  "extension": ["puzzle", "<path d=\"M4 7h3a1 1 0 0 0 1 -1v-1a2 2 0 0 1 4 0v1a1 1 0 0 0 1 1h3a1 1 0 0 1 1 1v3a1 1 0 0 0 1 1h1a2 2 0 0 1 0 4h-1a1 1 0 0 0 -1 1v3a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-1a2 2 0 0 0 -4 0v1a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1h1a2 2 0 0 0 0 -4h-1a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1\"/>"],
  "phone": ["phone", "<path d=\"M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5l1.5 -2.5l5 2v4a2 2 0 0 1 -2 2a16 16 0 0 1 -15 -15a2 2 0 0 1 2 -2\"/>"],
  "mail": ["mail", "<path d=\"M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10\"/> <path d=\"M3 7l9 6l9 -6\"/>"],
  // Film-specific. "custom" = drawn in-house to Tabler rules (assets/icons/film/).
  "shortcut": ["arrow-up-right","<path d=\"M17 7l-10 10\" /> <path d=\"M8 7l9 0l0 9\" />"],
  "thirds": ["grid-3x3","<path d=\"M3 8h18\" /> <path d=\"M3 16h18\" /> <path d=\"M8 3v18\" /> <path d=\"M16 3v18\" />"],
  "aspect": ["aspect-ratio","<path d=\"M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10\" /> <path d=\"M7 12v-3h3\" /> <path d=\"M17 12v3h-3\" />"],
  "exposure": ["exposure","<path d=\"M3.6 20.4l16.8 -16.8\" /> <path d=\"M6 8h4m-2 -2v4\" /> <path d=\"M14 16h4\" /> <path d=\"M3 5a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2l0 -14\" />"],
  "histogram": ["chart-histogram","<path d=\"M3 3v18h18\" /> <path d=\"M20 18v3\" /> <path d=\"M16 16v5\" /> <path d=\"M12 13v8\" /> <path d=\"M8 16v5\" /> <path d=\"M3 11c6 0 5 -5 9 -5s3 5 9 5\" />"],
  "focus-assist": ["focus-centered","<path d=\"M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0\" /> <path d=\"M4 8v-2a2 2 0 0 1 2 -2h2\" /> <path d=\"M4 16v2a2 2 0 0 0 2 2h2\" /> <path d=\"M16 4h2a2 2 0 0 1 2 2v2\" /> <path d=\"M16 20h2a2 2 0 0 0 2 -2v-2\" />"],
  "color-temp": ["temperature-sun","<path d=\"M4 13.5a4 4 0 1 0 4 0v-8.5a2 2 0 1 0 -4 0v8.5\" /> <path d=\"M4 9h4\" /> <path d=\"M13 16a4 4 0 1 0 0 -8a4.07 4.07 0 0 0 -1 .124\" /> <path d=\"M13 3v1\" /> <path d=\"M21 12h1\" /> <path d=\"M13 20v1\" /> <path d=\"M19.4 5.6l-.7 .7\" /> <path d=\"M18.7 17.7l.7 .7\" />"],
  "crop-wide": ["crop-16-9","<path d=\"M4 10a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -4\" />"],
  "camera-settings": ["camera-cog","<path d=\"M12 20h-7a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v3\" /> <path d=\"M14.973 13.406a3 3 0 1 0 -2.973 2.594\" /> <path d=\"M17.001 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\" /> <path d=\"M19.001 15.5v1.5\" /> <path d=\"M19.001 21v1.5\" /> <path d=\"M22.032 17.25l-1.299 .75\" /> <path d=\"M17.27 20l-1.3 .75\" /> <path d=\"M15.97 17.25l1.3 .75\" /> <path d=\"M20.733 20l1.3 .75\" />"],
  "practical": ["bulb","<path d=\"M3 12h1m8 -9v1m8 8h1m-15.4 -6.4l.7 .7m12.1 -.7l-.7 .7\" /> <path d=\"M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0 -1 3a2 2 0 0 1 -4 0a3.5 3.5 0 0 0 -1 -3\" /> <path d=\"M9.7 17l4.6 0\" />"],
  "framing": ["custom","<path d=\"M3 9v-2a1 1 0 0 1 1 -1h3\"/><path d=\"M17 6h3a1 1 0 0 1 1 1v2\"/><path d=\"M21 15v2a1 1 0 0 1 -1 1h-3\"/><path d=\"M7 18h-3a1 1 0 0 1 -1 -1v-2\"/><path d=\"M12 10v4\"/><path d=\"M10 12h4\"/>"],
  "sensor-size": ["custom","<path d=\"M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2z\"/><path d=\"M8 10a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-6a1 1 0 0 1 -1 -1z\"/>"],
  "focal-reducer": ["custom","<path d=\"M3 6h4l8 3v6l-8 3h-4z\"/><path d=\"M15 10h3v4h-3\"/><path d=\"M21 10v4\"/>"],
  // What everyone on a set wears: a person of the production, and the team. The bare head is the account, two heads are members.
  "crew-pass": ["custom","<path d=\"M7 6h10a2 2 0 0 1 2 2v11a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2\"/><path d=\"M10 6v-2a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v2\"/><path d=\"M10 11.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0\"/><path d=\"M9 18a3 2.5 0 0 1 6 0\"/>"],
  "light-fixture": ["custom","<path d=\"M5 6a2 2 0 0 1 2 -2h6a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-6a2 2 0 0 1 -2 -2z\"/><path d=\"M15 5l4 -2v10l-4 -2\"/><path d=\"M10 12v5\"/><path d=\"M10 17l-4 4\"/><path d=\"M10 17l4 4\"/>"],
  "camera-layout": ["custom","<path d=\"M2 7a2 2 0 0 1 2 -2h16a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2z\"/><path d=\"M17 5v14\"/><path d=\"M2 15h15\"/><path d=\"M19.5 12h.01\"/>"],
  "slate": ["custom","<path d=\"M4 11h16v7a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z\"/><path d=\"M4 11l15.6 -3.1l-.5 -2.9a1 1 0 0 0 -1.2 -.8l-13.7 2.7a1 1 0 0 0 -.8 1.2z\"/><path d=\"M8.6 6.9l2.4 3\"/><path d=\"M13.6 5.9l2.4 3\"/>"],
  "reel": ["custom","<path d=\"M3 11a8 8 0 1 0 16 0a8 8 0 1 0 -16 0\"/><path d=\"M11 19h10\"/><path d=\"M11 6.5h.01\"/><path d=\"M15.5 11h.01\"/><path d=\"M11 15.5h.01\"/><path d=\"M6.5 11h.01\"/>"],
  "film-frame": ["custom","<path d=\"M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2z\"/><path d=\"M7 8.5h.01\"/><path d=\"M12 8.5h.01\"/><path d=\"M17 8.5h.01\"/><path d=\"M7 15.5h.01\"/><path d=\"M12 15.5h.01\"/><path d=\"M17 15.5h.01\"/>"],
  "zebra": ["custom","<path d=\"M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2z\"/><path d=\"M7 5l-4 4\"/><path d=\"M15 5l-12 12\"/><path d=\"M21 7l-12 12\"/><path d=\"M21 15l-4 4\"/>"],
  "anamorphic": ["custom","<path d=\"M3 8a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2z\"/><path d=\"M8 12h8\"/><path d=\"M10 10l-2 2l2 2\"/><path d=\"M14 10l2 2l-2 2\"/>"]
} as const satisfies Record<string, readonly [string, string]>;

/** Every glyph name a component may ask for. */
export type IconName = keyof typeof GLYPHS;

/**
 * The glyph of every file type, extensions' included, and so of the app that opens it: the one table both clients read, so
 * a thing looks the same on each (docs/design.md, "Icons"). A type that is not in it shows as the plain `file`.
 */
export const TYPE_GLYPHS = {
  folder: "folder", "content-folder": "folder", shortcut: "shortcut", photo: "image", collection: "collection", filter: "filter",
  shot: "film-frame", progression: "slideshow", set: "stage", location: "location", person: "crew-pass", timeline: "tracks", shotlist: "list",
  sketch: "brush", composition: "composition", template: "template", board: "board",
  script: "script", scene: "scene", character: "character", extra: "crowd", prop: "key", vehicle: "car", costume: "shirt", makeup: "perfume", animal: "paw", sound: "volume", effect: "wand", dressing: "armchair",
  preset: "lens", layout: "camera-layout", device: "mobile", property: "tag", naming: "edit", settings: "settings", preferences: "settings",
  flow: "keyframes", remote: "device-remote",
} as const satisfies Record<string, IconName>;
export const typeGlyph = (type: string): IconName => (TYPE_GLYPHS as Record<string, IconName>)[type] ?? "file";
/** The Script app's colour: what a script's breakdown makes has it too, told apart by the glyph. */
const SCRIPT = 14;
/**
 * The colour of every file type (`--app-0` to `--app-14`), extensions' included: that of the app that opens it (#536,
 * docs/design.md, "Icons"); one that no app of its own opens (a collection, a filter, a progression) has its own. Compositions
 * and templates share Sketch's, and people the camera layouts' cyan, since every app colour is taken; the glyph tells them apart.
 */
export const TYPE_COLORS: Record<string, number> = {
  folder: 5, "content-folder": 5, shortcut: 0, preferences: 0, settings: 0, device: 9, layout: 10, photo: 4, collection: 4, shot: 1, filter: 8, property: 0, naming: 0,
  sketch: 7, composition: 7, template: 7, board: 13, preset: 8, set: 2, location: 3, person: 10, timeline: 6, progression: 10, shotlist: 11, flow: 11, remote: 9,
  script: SCRIPT, scene: SCRIPT, character: SCRIPT, extra: SCRIPT, prop: SCRIPT, vehicle: SCRIPT, costume: SCRIPT, makeup: SCRIPT, animal: SCRIPT, sound: SCRIPT, effect: SCRIPT, dressing: SCRIPT,
};
export const typeColor = (type: string): number => TYPE_COLORS[type] ?? 0;

/**
 * What a folder's icon shows (#746): a fixed one the glyph and the colour of the type whose files start in it, the Desktop
 * and Settings theirs in the system's grey. A folder of one's own (`fixed` null) is plain: the folders' blue and the glyph
 * `folder`, which is not drawn on it. So a glyph on a folder means a fixed one. A folder in the content of a file is plain too, in the colour of that file's type (#774):
 * whoever draws one knows whose it is (`contentFolderLook`).
 */
export function folderLook(fixed: string | null | undefined): { glyph: IconName; color: number } {
  if (!fixed) return { glyph: "folder", color: TYPE_COLORS.folder };
  if (fixed === "breakdown") return { glyph: "files", color: SCRIPT };
  return { glyph: fixed === "desktop" ? "desktop" : typeGlyph(fixed), color: typeColor(fixed) };
}
/** A folder in the content of a file of this type (#774): told from one's own folders by the colour, from the fixed ones by having no glyph. */
export const contentFolderLook = (ownerType: string | undefined): { glyph: IconName; color: number } => ({ glyph: "folder", color: ownerType ? typeColor(ownerType) : TYPE_COLORS.folder });
/** The folder on a 32 grid, for both clients: a tab and the back behind it, the front over both; the glyph stands in the middle of the front. */
export const FOLDER_SHAPE = {
  back: "M0 6a4 4 0 0 1 4-4h7.6a3 3 0 0 1 2.3 1.1L16.3 6H28a4 4 0 0 1 4 4v6H0z",
  front: "M0 12.5A3.5 3.5 0 0 1 3.5 9h25a3.5 3.5 0 0 1 3.5 3.5V26a5 5 0 0 1-5 5H5a5 5 0 0 1-5-5z",
  /** Where the front starts and ends. */
  top: 9, bottom: 31,
  /** How much of the colour the back has; the rest is the tile's dark. */
  shade: 0.58,
} as const;
/** The size of the glyph on a tile or folder of this size, and how far it stands from the top of the area it is centred in, on whole pixels. */
export function glyphOn(size: number, from: number, to: number, share: number): { size: number; left: number; top: number } {
  const even = 2 * Math.round((size * share) / 2), g = size <= 16 ? 10 : size <= 20 ? 12 : (size - even) % 2 === 0 ? even : even - 1;
  return { size: g, left: (size - g) / 2, top: Math.round(from + (to - from - g) / 2) };
}

/** A glyph's drawing as path data on the 24 grid: what is stroked, and what is filled (left out when nothing is). */
export function glyphPaths(markup: string): { path: string; solid?: string } {
  let path = "", solid = "";
  // Every path of the set starts with an absolute M, so one after the other they are one path.
  for (const [, attrs] of markup.matchAll(/<path ([^>]*)\/>/g)) {
    const d = /\bd="([^"]*)"/.exec(attrs)?.[1] ?? "";
    if (!attrs.includes('stroke="none"')) path += d;
    if (attrs.includes('fill="currentColor"')) solid += d;
  }
  return solid ? { path, solid } : { path };
}

/** The Tabler name behind an alias, for @tabler/icons-react-native on the phone; null for custom glyphs. */
export const tabler = (name: IconName): string | null => (GLYPHS[name][0] === "custom" ? null : GLYPHS[name][0]);
