import { render } from "preact";
import { Button, TextInput } from "@openclapper/design";

export function shotPanel({ shots, create, review }) {
  render(
    <>
      <h3>
        Shot drafts <small>{shots.length}</small>
      </h3>
      <Button
        id="makeShot"
        size="sm"
        icon="film-frame"
        disabled={shots.length >= 200}
        onClick={create}
      >
        Create shot from view
      </Button>
      {shots.map((s, i) => (
        <Button
          key={s.id}
          size="sm"
          variant="quiet"
          title={s.name}
          onClick={() => review(i)}
        >
          {s.name} · {s.camera.lens} mm
        </Button>
      ))}
    </>,
    document.getElementById("shots"),
  );
}

export function showShot({
  shot,
  index,
  count,
  picture,
  review,
  rename,
  load,
  remove,
  save,
}) {
  const dialog = document.getElementById("review");
  const cam = shot.camera;
  render(
    <>
      <div class="row">
        <Button disabled={!index} onClick={() => review(index - 1)}>
          Previous
        </Button>
        <span>
          {index + 1} / {count}
        </span>
        <Button
          disabled={index + 1 === count}
          onClick={() => review(index + 1)}
        >
          Next
        </Button>
        <Button onClick={() => dialog.close()}>Close</Button>
      </div>
      <img src={picture} alt={shot.name} />
      <TextInput
        key={shot.id}
        aria-label="Shot name"
        required
        maxLength={80}
        value={shot.name}
        onCommit={rename}
      />
      <p>
        Cinematic · {cam.lens} mm · {cam.aspect.toFixed(2)}:1 ·{" "}
        {cam.position[1].toFixed(2)} m high
        {cam.focus ? " · focus " + cam.focus.toFixed(2) + " m" : ""}
      </p>
      <div class="row">
        <Button
          variant="primary"
          onClick={() => save(picture, shot.name + ".png")}
        >
          Export PNG
        </Button>
        <Button
          onClick={() => {
            dialog.close();
            load();
          }}
        >
          Copy to new camera
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            dialog.close();
            remove();
          }}
        >
          Delete draft
        </Button>
      </div>
    </>,
    dialog,
  );
  if (!dialog.open) dialog.showModal();
}
