// The start-up clapper (#523): the owner's pick of three prototypes, here to judge and to tune before it goes into
// the Studio's and the phone app's start-up.
import { useEffect, useState } from "preact/hooks";
import { BootClapper, Button, Switch } from "@openclapper/design";
import { L, Pair } from "../../kit";

const STEPS = ["Signing in", "Projects", "Desktop"];

function Demo() {
  const [run, setRun] = useState(0);
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [landed, setLanded] = useState(false);
  const [hold, setHold] = useState(false);
  // A pretend start-up: a step every 1.8 s, done after the last; "Keep loading" stays on the last step.
  useEffect(() => {
    setStep(0); setDone(false); setLanded(false);
    const timers = [setTimeout(() => setStep(1), 1800), setTimeout(() => setStep(2), 3600)];
    if (!hold) timers.push(setTimeout(() => setDone(true), 5400));
    return () => timers.forEach(clearTimeout);
  }, [run, hold]);
  return (
    <div>
      <L>loading · steps on the slate, stripes rolling slowly · then Action and one clap</L>
      <div style={{ display: "grid", placeItems: "center", minHeight: 220 }}>
        <BootClapper key={run} step={STEPS[step]} done={done} onDone={() => setLanded(true)} />
      </div>
      <div className="r" style={{ gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <Button size="sm" variant="primary" disabled={done} onClick={() => setDone(true)}>Finish loading now</Button>
        <Button size="sm" onClick={() => setRun((n) => n + 1)}>Start again</Button>
        <Switch checked={hold} onChange={setHold}>Keep loading</Switch>
        <span className="oc-meta">{landed ? "onDone fired: the app would appear now" : done ? "clapping" : "loading"}</span>
      </div>
      <L>small · 96 px (the words get tight below about 160 px)</L>
      <div className="r" style={{ gap: 24 }}><BootClapper size={96} step="Projects" /><BootClapper size={96} step="Projects" done /></div>
    </div>
  );
}

export default function Card() { return <Pair Demo={Demo} />; }
