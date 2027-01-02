import { render } from "preact";
import { AppFrame, Button, ToolbarSpacer, Icon } from "@openclapper/design";

export function mountStage(root) {
  const command = (id, label, icon) => ({
    id,
    label,
    icon,
    run: () => root.getElementById(id).click(),
  });
  const examples = [
    command("bunker", "Bunkerschanze"),
    command("night", "Night FX", "moon"),
    command("reset", "Reset bar"),
  ];
  const edits = [
    command("undo", "Undo", "undo"),
    command("redo", "Redo", "redo"),
  ];
  const files = [
    command("new", "New room"),
    command("load", "Import JSON"),
    command("save", "Save scene", "save"),
  ];
  const draw = command("draw", "Draw walls");
  const menus = [
    { id: "file", label: "File", entries: files },
    { id: "edit", label: "Edit", entries: [...edits, draw] },
    { id: "examples", label: "Examples", entries: examples },
  ];
  function tools(commands) {
    return commands.map(({ id, label, icon }) => (
      <Button
        key={id}
        id={id}
        icon={icon}
        title={
          id === "night"
            ? "Bunkerschanze with flickering practical lights"
            : undefined
        }
        variant={id === "save" ? "primary" : "quiet"}
        size="sm"
        label={label}
      >
        {id === "undo" || id === "redo" ? null : label}
      </Button>
    ));
  }
  // Preserve the WebGL canvas and its controls while the standalone frame mounts.

  const editor = root.querySelector("main");
  const options = (
    <>
      <Icon name="stage" />
      <strong>Stage</strong>
      {tools(examples)}
      {tools(edits)}
      <ToolbarSpacer />
      {tools([draw, ...files])}
    </>
  );
  render(
    <AppFrame
      name="Stage"
      slate={{ kind: "app", glyph: "stage", color: 3 }}
      menus={menus}
      options={options}
    >
      <div
        class="stage-workspace"
        ref={(host) => {
          if (host) host.append(editor);
        }}
      />
    </AppFrame>,
    root.getElementById("shell"),
  );
  for (const button of root.querySelectorAll("main button, dialog button"))
    button.classList.add("oc-btn", "oc-btn--sm");
}
