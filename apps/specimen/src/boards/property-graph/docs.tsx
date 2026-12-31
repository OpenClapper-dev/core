// The two tables of the graph board: every action with its ways (the pointer, a menu, a key, the form), and the keys.
import type { ComponentChildren } from "preact";
import { Kbd } from "@openclapper/design";

const Says = ({ children }: { children: ComponentChildren }) => <span className="pg-says">{children}</span>;
const no = <em>–</em>;

/** One row per thing the graph can do, with every way to do it: nothing needs a drag. */
export function ActionsDoc() {
  return (
    <div className="pg-doc">
      <h3>Every action and its ways</h3>
      <table>
        <thead><tr><th>Action</th><th>With the pointer</th><th>Menu</th><th>Key</th><th>In the form</th></tr></thead>
        <tbody>
          <tr><th>New reference between two types</th><td><strong>Drag</strong> from the type's port onto a type: <Says>New reference to sets</Says></td><td>The type › New reference to ›</td><td>{no}</td><td>New property, then Field type and Refers to</td></tr>
          <tr><th>Add a property to another type</th><td><strong>Drag</strong> its row onto the type: <Says>Add to photos</Says></td><td>The row › Add to ›</td><td>{no}</td><td>On: tick the type</td></tr>
          <tr><th>New property of another field type</th><td>+ in the type's head</td><td>The type › New property › Text, Number …</td><td>{no}</td><td>New property (on shots, or the type the list is narrowed to)</td></tr>
          <tr><th>Rename</th><td>Double click on the row</td><td>The row › Rename</td><td><Kbd keys="F2" /></td><td>Name</td></tr>
          <tr><th>Refer to another type</th><td><strong>Drag</strong> the end of the selected edge onto a type: <Says>Refer to locations instead</Says></td><td>The row › Refers to › (tick several)</td><td>{no}</td><td>Refers to</td></tr>
          <tr><th>One or several files</th><td>{no}</td><td>{no}</td><td>{no}</td><td>Several files</td></tr>
          <tr><th>Another place among the type's properties</th><td><strong>Drag</strong> the row inside its type: <Says>Move here</Says></td><td>The row › Move up, Move down</td><td><Kbd keys="Alt + ↑" /> <Kbd keys="Alt + ↓" /></td><td>{no} (new: the list has no way to do it today)</td></tr>
          <tr><th>Hide on a type</th><td>{no}</td><td>The row › Hide on shots</td><td>{no}</td><td>On: the eye</td></tr>
          <tr><th>Remove from a type</th><td>{no}</td><td>The row › Remove from shots</td><td>{no}</td><td>On: untick the type</td></tr>
          <tr><th>Delete</th><td>{no}</td><td>The row › Delete</td><td><Kbd keys="Del" /></td><td>Delete</td></tr>
          <tr><th>Options, what a choice depends on, a pattern, the section, the unit</th><td>{no}</td><td>{no}</td><td>{no}</td><td>As today</td></tr>
          <tr><th>Move a type</th><td><strong>Drag</strong> its head (no label: the node itself moves)</td><td>View › Arrange puts all back</td><td><Kbd keys="Alt + ↑" /> and the other arrows, on the head</td><td>{no}</td></tr>
          <tr><th>Show only a type's references</th><td>The arrow in its head</td><td>The type › Only its references</td><td><Kbd keys="↵" /> on the head</td><td>{no}</td></tr>
        </tbody>
      </table>
      <p>A change that some files' values do not fit (another target, another field type, Delete) asks first, with the same migration step and the same question as the form: the graph calls what the form calls. A drop that would change nothing is not taken, and the label says <Says>Not here</Says>.</p>
    </div>
  );
}

const KEYS: [keys: string, does: string][] = [
  ["Tab", "The next type's head, then on to the zoom buttons; with Shift back"],
  ["↓ / ↑", "From the head into its properties and through them; ↑ on the first goes back to the head"],
  ["→", "On a reference: to the head of the type it refers to"],
  ["↵ / Space", "On a property: select it, the form at the side shows it. On a head: only its references, and back"],
  ["F2", "Rename in place; ↵ saves, Esc puts the name back"],
  ["Alt + ↑ / Alt + ↓", "On a property: one place up or down among its type's properties"],
  ["Alt + ← ↑ → ↓", "On a head: move the type by a step"],
  ["Shift + F10 / the menu key", "The menu of the property or the type: everything a drag does is in it"],
  ["Del", "Delete the property (asks, as the form does)"],
  ["Esc", "Ends a drag and puts everything back; closes a menu"],
  ["Ctrl + wheel", "Zoom around the pointer; the wheel alone pans, Shift with it sideways"],
];
/** The keys of the graph. */
export function KeysDoc() {
  return (
    <div className="pg-doc">
      <h3>Keys of the graph</h3>
      <table><tbody>{KEYS.map(([keys, does]) => <tr key={keys}><th>{keys.split(" / ").map((k) => <Kbd key={k} keys={k} />)}</th><td>{does}</td></tr>)}</tbody></table>
      <p>These run in the frames of this board. In the build F2, Del and the zoom get their entries in the shortcut table (a scope “Properties”), so the menus show them.</p>
    </div>
  );
}
