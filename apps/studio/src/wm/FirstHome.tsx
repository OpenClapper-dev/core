import { Button, EmptyState, Icon } from "@openclapper/design";
import { useProjects } from "../projects";
import { useUser } from "../user";
import { makeProject } from "./placeMenu";

/** On the ground of Home while the account reaches no project (#748): what Home is, how a project starts and how one joins one. */
export function FirstHome() {
  const { list } = useProjects(), user = useUser();
  if (!list || list.length || user.status !== "signed-in") return null;
  return (
    <div className="st-first">
      <EmptyState icon="home" title="This is your Home" action={<Button variant="primary" icon="plus" onClick={() => void makeProject()}>New project</Button>}>
        What you make here is yours alone: scripts, boards, sketches, photos. A film is planned in a project, with its crew.
      </EmptyState>
      <p className="st-first__join"><Icon name="users" /><span>To join a project, ask its admin to add <strong>{user.me.user.email}</strong>. It then shows under Projects.</span></p>
    </div>
  );
}
