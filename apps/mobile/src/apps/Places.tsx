import { TYPE_GLYPHS } from "@openclapper/design/glyphs";
import { StartScreen } from "./StartScreen";
import { registerApp } from "./registry";

/** Shots, Sets and Locations on the phone (docs/features/shots.md): each its start screen, and one touch form for all three (`PlaceForm`). */
const Shots = ({ active }: { active: boolean }) => <StartScreen type="shot" active={active} />;
const Sets = ({ active }: { active: boolean }) => <StartScreen type="set" active={active} />;
const Locations = ({ active }: { active: boolean }) => <StartScreen type="location" active={active} />;
registerApp({ id: "shots", label: "Shots", icon: TYPE_GLYPHS.shot, needsProject: true, Screen: Shots });
registerApp({ id: "sets", label: "Sets", icon: TYPE_GLYPHS.set, needsProject: true, Screen: Sets });
registerApp({ id: "locations", label: "Locations", icon: TYPE_GLYPHS.location, needsProject: true, Screen: Locations });
