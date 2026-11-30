"use client";
import {positionLabel} from "./positions";
import FacilityControls from "./FacilityControls";
import PerformanceControls, {AircraftTypeSelect} from "./PerformanceControls";
import {approachOptions} from "./aviation";
import {ALTITUDES, altitudeLabel} from "./radar";
import {magneticHeadingLabel} from "./magnetic-headings";
import {useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode} from "react";
import Link from "next/link";
import {ArrowsClockwise} from "@phosphor-icons/react/dist/csr/ArrowsClockwise";
import {ArrowSquareOut} from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import {CaretLeft} from "@phosphor-icons/react/dist/csr/CaretLeft";
import {CaretRight} from "@phosphor-icons/react/dist/csr/CaretRight";
import {FlagCheckered} from "@phosphor-icons/react/dist/csr/FlagCheckered";
import PauseControls, {PauseVisibilitySelect, type PauseVisibility} from "./PauseControls";

import {Plus} from "@phosphor-icons/react/dist/csr/Plus";
import {Users} from "@phosphor-icons/react/dist/csr/Users";
import {X} from "@phosphor-icons/react/dist/csr/X";
import {engineFor, readbackText} from "./engine";
import {getAirport, defaultRunway, runwayEnds, frequenciesFor, trainingMode} from "./airports";
import {RadarSeedControls, RadarStaffControls} from "./RadarControls";
import {radarEnvironmentFor, radarGuidanceLabel} from "./radar";

import {catalogFor, positionReportText} from "./catalog";
import {groundReady} from "./ground-ready";
import {canRouteGround, groundRouteKind} from "./ground-route";
import ScenarioFlightPlan from "./ScenarioFlightPlan";


import {arrivalWorkflow} from "./arrival-workflow";
import {MAX_AIRCRAFT,  intentionsOf, patternLegLabel, pendingCommands, stripRunway, type Action, type Aircraft, type Exercise, type Frequency, type Instruction, type Leg, type Runway, type Direction} from "./model";
import {sessionPath} from "./sessions";
import {InterceptFeedback, MessageLog} from "./MessagePanel";
import IntentionsControls from "./IntentionsControls";
import AutomaticHelp from "./AutomaticHelp";
import ReadbackTiming from "./ReadbackTiming";
import {DEFAULT_READBACK_DELAY} from "./model";
import LandingOutcomeControl from "./LandingOutcomeControl";
import SpeedControls from "./SpeedControls";
import DeleteAircraftDialog from "./DeleteAircraftDialog";
import styles from "./Simulator.module.css";
import workspace from "./StaffWorkspace.module.css";
import {DotsThree} from "@phosphor-icons/react/dist/csr/DotsThree";
import {MagnifyingGlass} from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
interface Props {exercise: Exercise; selected: Aircraft | undefined; dispatch: (a: Action) => void | boolean | Promise<boolean>; onSelect: (id: string | null) => void; editMode: string; onEditMode: (mode: string) => void; onPlanTaxi: (aircraftId: string, runway?: Runway) => void; owner: boolean; status: string; prepareSpeech?: (text: string) => () => void}


/** A tool the Session menu opens, such as controller positions or scenario events. */
export interface ToolbarPanel {id: string; label: string; icon?: ReactNode; status?: string; /** How many things wait on the mentor; shown on the Session menu button. */ alert?: number; render: (open: boolean, onClose: () => void) => ReactNode}

function StaffMenu({children, alert = 0}: {children: ReactNode; alert?: number}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (ref.current?.open && !ref.current.contains(event.target as Node) && !document.querySelector("dialog[open]")) ref.current.open = false;
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  return <details ref={ref} className={workspace.sessionMenu} data-simulator-tour="session-menu" onKeyDown={event => {
    if (event.key === "Escape" && ref.current?.open && !document.querySelector("dialog[open]")) {
      event.stopPropagation(); ref.current.open = false; ref.current.querySelector("summary")?.focus();
    }
  }}><summary aria-label="Session menu" title="Session menu"><DotsThree aria-hidden="true" weight="bold"/><span className={styles.toolbarText}>Session</span>{alert ? <span className={styles.menuAlert} aria-label={`${alert} need you`}>{alert}</span> : null}</summary><div className={workspace.sessionMenuContent}>{children}</div></details>;
}

function aircraftPhase(a: Aircraft) {
  if (a.radar?.departure) return a.radar.departure.phase === "roll" ? "Takeoff roll" : "Initial climb";
  if (a.mode === "pattern") return a.leg === "final" ? "Final" : "Pattern";
  if (a.mode === "parked") return "Parked";
  if (a.mode === "taxi") return "Taxi";
  if (a.mode === "pushback") return "Pushback";
  if (["lineup", "takeoff", "rollout"].includes(a.mode) && !a.originDeparture) return "Ground";
  if (a.originDeparture) return a.originDeparture.phase === "roll" ? "Takeoff roll" : intentionsOf(a).call === "transition" ? "Departed · transit" : "Departed";
  if (a.transitionAltitude !== undefined) return "Transit";
  if (!a.radar && a.mode === "heading" && intentionsOf(a).call === "transition") return "Wants transit";
  return "Airborne";
}

export function StaffToolbar({exercise, dispatch, owner, status, onReset, audio, sessionId, sessionTitle, scenario = false, onRestart, onFinish, mentee, panels = [], tutorial, observer, demonstrate}: Pick<Props, "exercise" | "dispatch" | "owner" | "status"> & {/** The mentee controls pill. */ mentee?: ReactNode; /** Tools opened from the Session menu, drawn beside it. */ panels?: ToolbarPanel[]; demonstrate?: {on: boolean; available: boolean; onToggle: () => void; busy?: string; onWatch?: () => void}; onReset: () => void; audio: ReactNode; sessionId: string; sessionTitle?: string; scenario?: boolean; onRestart?: () => void; onFinish?: () => void; tutorial?: ReactNode; observer?: {label: string; enabled: boolean; connected: boolean; onToggle: () => void}}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [pauseVisibility, setPauseVisibility] = useState<PauseVisibility>(exercise.pauseVisibility ?? "visible");
  const [panel, setPanel] = useState<string | null>(null);
  const elapsed = `${String(Math.floor(exercise.elapsed / 60)).padStart(2, "0")}:${String(Math.floor(exercise.elapsed % 60)).padStart(2, "0")}`;
  return <header data-simulator-tour="toolbar" className={`${styles.staffToolbar} ${workspace.toolbar}`}><Link data-simulator-tour="return-sessions" href="/sweatbox/staff" aria-label="Return to sessions">ATCMH Sweatbox</Link>{observer ? <div className={styles.ownerObserver}><span>{observer.label}</span><button type="button" aria-pressed={observer.enabled} disabled={!observer.connected} onClick={observer.onToggle}>{observer.enabled ? "Disable controls" : "Enable controls"}</button></div> : null}<span className={`${styles.exerciseStatus} ${workspace.clock}`} data-running={exercise.running || undefined} title={status}><span>{owner ? exercise.running ? "Running" : "Paused" : status}</span> <time>{elapsed}</time></span><PauseControls exercise={exercise} owner={owner} dispatch={dispatch} visibility={pauseVisibility}/>{demonstrate ? <button type="button" role="switch" className={styles.demoSwitch} aria-checked={demonstrate.on} disabled={!demonstrate.available && !demonstrate.on} title={demonstrate.busy ? `${demonstrate.busy} is demonstrating` : demonstrate.available || demonstrate.on ? "Take the controller seat while your mentee watches" : "Your mentee must be connected, and the exercise running"} onClick={demonstrate.onToggle}><span aria-hidden="true"/><span className={styles.toolbarText}>Demonstrate</span></button> : null}{demonstrate?.busy ? <span className={styles.demoBusy} role="status">{demonstrate.busy} is demonstrating{demonstrate.onWatch ? <button type="button" onClick={demonstrate.onWatch}>Watch</button> : null}</span> : null}<span className={styles.toolbarSpacer} aria-hidden="true"/>{mentee}{audio}{tutorial}<StaffMenu alert={panels.reduce((sum, item) => sum + (item.alert ?? 0), 0)}>
    {sessionTitle ? <p className={workspace.menuSessionName}>{sessionTitle}</p> : null}
    <p className={workspace.menuHeading}>Run</p>
    <div className={workspace.menuRow}><PauseVisibilitySelect exercise={exercise} owner={owner} dispatch={dispatch} visibility={pauseVisibility} onVisibility={setPauseVisibility}/></div>
    <div data-simulator-tour="automatic" className={`${styles.automaticRow} ${workspace.menuRow}`}><button className={styles.autoReadback} role="switch" aria-checked={!!exercise.autoReadback} disabled={!owner} onClick={() => dispatch({kind: "auto-readback", enabled: !exercise.autoReadback})}><span><strong>Automatic pilot actions</strong></span><span className={styles.autoReadbackSwitch} aria-hidden="true"/></button><AutomaticHelp/></div>
    <ReadbackTiming delay={exercise.readbackDelay ?? DEFAULT_READBACK_DELAY} enabled={owner} dispatch={dispatch}/>
    {panels.length ? <><p className={workspace.menuHeading}>Exercise</p>{panels.map(item => <button key={item.id} type="button" className={workspace.menuItem} onClick={event => {event.currentTarget.closest("details")?.removeAttribute("open"); setPanel(item.id);}}>{item.icon}{item.label}{item.status ? <small className={workspace.menuTrail}>{item.status}</small> : null}</button>)}</> : null}
    <div className={workspace.menuFacilities}><FacilityControls exercise={exercise} dispatch={dispatch} connected={owner}/></div>
    <span className={workspace.menuDivider} aria-hidden="true"/>
    {!observer ? <a className={workspace.menuItem} href={sessionPath("mentee", sessionId)} target="_blank" rel="noreferrer"><Users aria-hidden="true"/>Open mentee view<ArrowSquareOut className={workspace.menuTrail} aria-hidden="true"/></a> : null}
    <div className={workspace.menuLinks}><a href="/sweatbox/about" target="_blank" rel="noreferrer" title="Independent training tool; simulation only">About & sources</a></div>
    <span className={workspace.menuDivider} aria-hidden="true"/>
    {onFinish ? <button className={workspace.menuItem} disabled={!owner} onClick={event => {event.currentTarget.closest("details")?.removeAttribute("open"); onFinish();}}><FlagCheckered aria-hidden="true"/>Finish attempt…</button> : null}
    <button className={`${workspace.menuItem} ${workspace.menuDanger}`} disabled={!owner} onClick={() => setConfirmReset(true)}><ArrowsClockwise aria-hidden="true"/>{scenario ? "Restart attempt…" : "Reset exercise…"}</button>
  </StaffMenu>{panels.map(item => <span key={item.id} className={styles.toolbarPanel}>{item.render(panel === item.id, () => setPanel(current => current === item.id ? null : current))}</span>)}{confirmReset ? <div className={styles.resetBackdrop}><section role="alertdialog" aria-modal="true" aria-labelledby="reset-exercise-title" aria-describedby="reset-exercise-description" className={styles.resetDialog} onKeyDown={e => {if (e.key === "Escape") setConfirmReset(false); if (e.key === "Tab") {const buttons = e.currentTarget.querySelectorAll("button"); if (e.shiftKey && document.activeElement === buttons[0]) {e.preventDefault(); buttons[1].focus();} else if (!e.shiftKey && document.activeElement === buttons[1]) {e.preventDefault(); buttons[0].focus();}}}}><h2 id="reset-exercise-title">{scenario ? "Restart attempt?" : "Reset exercise?"}</h2><p id="reset-exercise-description">Restore the sample traffic and clear this session’s changes and messages.</p><div><button autoFocus onClick={() => setConfirmReset(false)}>Cancel</button><button className={styles.primaryButton} disabled={!owner} onClick={() => {if (scenario) onRestart?.(); else dispatch({kind: "reset"}); onReset(); setConfirmReset(false);}}>{scenario ? "Restart attempt" : "Reset exercise"}</button></div></section></div> : null}</header>;
}

export function TrafficRoster({exercise, selected, onSelect, dispatch, owner, onSpawn}: Pick<Props, "exercise" | "selected" | "onSelect" | "dispatch" | "owner"> & {onSpawn: () => void}) {
  const AIRPORT = getAirport(exercise), FREQUENCIES = frequenciesFor(AIRPORT);
  const [query, setQuery] = useState("");
  const matches = exercise.aircraft.filter(a => `${a.callsign} ${a.type} ${positionLabel(exercise, a) ?? ""} ${exercise.radarEnvironment?.controllerPositions?.find(p => p.id === a.positionId)?.traineeName ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  const fullStop = !!exercise.fullStopAll;
  return <aside data-simulator-tour="traffic" className={`${styles.trafficRoster} ${workspace.roster}`} aria-label="Traffic"><header><h1>Aircraft <small>{exercise.aircraft.length}</small></h1><div className={workspace.rosterActions}><button className={`${workspace.addButton} ${workspace.fullStop}`} aria-pressed={fullStop} aria-label="All aircraft full stop" title={fullStop ? "All aircraft full stop is on. Click to restore each aircraft's landing." : "All aircraft full stop"} disabled={!owner || !fullStop && !exercise.aircraft.length} onClick={() => dispatch({kind: "all-full-stop", enabled: !fullStop})}>FS</button><button className={workspace.addButton} disabled={!owner || exercise.aircraft.length >= MAX_AIRCRAFT} onClick={onSpawn}><Plus aria-hidden="true"/>Add</button></div></header>
    <label className={workspace.search}><span className={workspace.srOnly}>Search aircraft</span><input type="search" placeholder="Search callsign, type or position" value={query} onChange={event => setQuery(event.target.value)}/><MagnifyingGlass aria-hidden="true"/></label>

    <div className={`${styles.trafficList} ${workspace.list}`}>
      {matches.map(a => {
        const unanswered = pendingCommands(exercise, a.id).length;
        const unable = a.radar?.patternJoin?.status === "unable";
        return <button key={a.id} className={`${styles.trafficCard} ${workspace.row} ${a.id === selected?.id ? workspace.selectedRow : ""}`} aria-pressed={a.id === selected?.id} onClick={() => onSelect(a.id)}>
          <span className={workspace.rowLine}><strong>{a.callsign}</strong><span className={workspace.rowPhase}>{aircraftPhase(a)}</span></span>
          <span className={workspace.rowLine}><small>{a.type} · {positionLabel(exercise, a) ?? (a.frequency ? `${FREQUENCIES[a.frequency].label} ${FREQUENCIES[a.frequency].value}` : "No frequency")}{exercise.radarEnvironment?.controllerPositions?.find(p => p.id === a.positionId)?.traineeName ? ` · ${exercise.radarEnvironment.controllerPositions.find(p => p.id === a.positionId)!.traineeName}` : ""}</small>{unanswered > 0 ? <em className={workspace.pendingPill}>{unanswered} {unanswered === 1 ? "reply" : "replies"}</em> : null}</span>
          {pendingCommands(exercise, a.id).findLast(m => m.instruction?.type === "frequency" && m.instruction.targetPositionId)?.instruction?.type === "frequency" ? <small>Handoff pending</small> : null}
          {unable ? <span className={workspace.warning} role="alert">Unable to join</span> : null}
        </button>;
      })}
      {!exercise.aircraft.length ? <p className={workspace.rosterEmpty}>No aircraft yet. Add traffic to begin.</p> : query.trim() && !matches.length ? <p className={workspace.rosterEmpty}>No matching aircraft.</p> : null}
    </div>
  </aside>;
}

type Tab = "Radio" | "Flight" | "Setup";
interface Task {id: string; label: string}
const tabs: readonly Tab[] = ["Radio", "Flight", "Setup"];
const radioTasks: readonly Task[] = [
  {id: "reply", label: "Reply"}, {id: "request", label: "Pilot request"},
  {id: "aircraft-log", label: "History"}, {id: "expectations", label: "Expectations"},
];
const setupTasks: readonly Task[] = [{id: "intentions", label: "Intentions"}, {id: "routes", label: "Routes & position"}, {id: "speeds", label: "Speeds"}, {id: "details", label: "Details"}];
const flightTasksFor = (a: Aircraft | undefined): readonly Task[] => a?.radar
  ? [{id: "flight", label: "Vectors & speed"}, {id: "navigation", label: "Approach & recovery"}]
  : [{id: "flight", label: "Heading & speed"}, {id: "pattern", label: "Pattern & landing"}];

/** Arrow-key movement for a group of buttons, retaining normal Tab order. */
function moveFocus(event: KeyboardEvent<HTMLElement>, orientation: "vertical" | "horizontal") {
  const next = orientation === "vertical" ? "ArrowDown" : "ArrowRight", previous = orientation === "vertical" ? "ArrowUp" : "ArrowLeft";
  if (![next, previous, "Home", "End"].includes(event.key)) return;
  const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
  const index = items.indexOf(document.activeElement as HTMLButtonElement);
  if (index < 0) return;
  event.preventDefault();
  const target = event.key === "Home" ? items[0] : event.key === "End" ? items.at(-1) : items[(index + (event.key === next ? 1 : items.length - 1)) % items.length];
  target?.focus();
}

export default function StaffPanel(props: Props) {
  const {selected: a, onEditMode} = props;
  const frequencies = frequenciesFor(getAirport(props.exercise));
  const [tab, setTab] = useState<Tab>("Radio");
  const [radioTask, setRadioTask] = useState<string>("reply"), [setupTask, setSetupTask] = useState<string>("intentions");
  const [flightTask, setFlightTask] = useState("flight");
  const [collapsed, setCollapsed] = useState(false);
  const id = useId();
  const flightTasks = flightTasksFor(a);
  const activeFlight = flightTasks.some(task => task.id === flightTask) ? flightTask : "flight";
  const section = tab === "Radio" ? radioTask : tab === "Setup" ? setupTask : activeFlight;
  const waiting = a ? pendingCommands(props.exercise, a.id).length : 0;
  const tasks = tab === "Radio" ? radioTasks : tab === "Setup" ? setupTasks : flightTasks;
  const changeTab = (next: Tab) => {setTab(next); setCollapsed(false); onEditMode("");};
  const chooseTask = (task: string) => {
    if (tab === "Radio") setRadioTask(task); else if (tab === "Setup") setSetupTask(task); else setFlightTask(task);
    onEditMode("");
  };
  const taskButton = (task: Task) => <button key={task.id} type="button" aria-current={section === task.id ? "true" : undefined} onClick={() => chooseTask(task.id)}>{task.label}</button>;
  return <section data-simulator-tour="aircraft-controls" className={`${styles.staffPanel} ${workspace.panel}`} aria-label="Staff controls" data-section={a ? section : "global-log"} data-collapsed={collapsed}>
    <header className={workspace.identity}>
      <div className={workspace.who}>
        {a ? <div className={workspace.selectedIdentity}><strong>{a.callsign}</strong><small>{a.type} · {aircraftPhase(a)}</small></div> : <div className={workspace.selectedIdentity}><strong>No aircraft selected</strong><small>Pick a callsign in the list or on the radar</small></div>}
        <button type="button" className={workspace.collapse} aria-label={collapsed ? "Show controls" : "Hide controls"} title={collapsed ? "Show controls" : "Hide controls"} aria-expanded={!collapsed} aria-controls={`${id}-content`} onClick={() => {setCollapsed(value => !value); onEditMode("");}}>{collapsed ? <CaretLeft aria-hidden="true"/> : <CaretRight aria-hidden="true"/>}</button>
      </div>
      {a && !collapsed ? <div key={a.id} className={workspace.identityFacts}><label className={workspace.frequency}>Frequency<select aria-label="Aircraft frequency" disabled={!props.owner} value={a.frequency ?? "none"} onChange={e => props.dispatch({kind: "edit", aircraftId: a.id, patch: {frequency: e.target.value === "none" ? null : e.target.value as Frequency}})}>
          <option value="ground">{frequencies.ground.label} · {frequencies.ground.value}</option><option value="tower">{frequencies.tower.label} · {frequencies.tower.value}</option>
          {trainingMode(props.exercise) !== "local" ? <><option value="approach">Approach</option><option value="center">Center</option></> : null}
          <option value="none">No frequency</option>{a.frequency === "atis" ? <option value="atis" disabled>ATIS</option> : null}
        </select></label>{props.exercise.positions?.length ? <label>Controller position<select aria-label="Aircraft controller position" disabled={!props.owner} value={a.positionId ?? ""} onChange={e => {if (e.target.value) props.dispatch({kind: "edit", aircraftId: a.id, patch: {positionId: e.target.value, frequency: "approach"}});}}><option value="" disabled>External / unassigned</option>{props.exercise.positions.map(p => <option key={p.id} value={p.id}>{p.name} · {p.mhz}</option>)}</select></label> : null}<div className={workspace.runway}><small>Runway</small><span>{stripRunway(a)}</span></div></div> : null}
      {a && !collapsed ? <div role="tablist" aria-label="Aircraft controls" className={workspace.tabs}>
        {tabs.map(label => <button key={label} role="tab" id={`${id}-${label}`} aria-selected={tab === label} aria-controls={`${id}-content`} tabIndex={tab === label ? 0 : -1} onClick={() => changeTab(label)} onKeyDown={event => {
          const index = tabs.indexOf(label);
          const next = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs.at(-1) : event.key === "ArrowRight" ? tabs[(index + 1) % tabs.length] : event.key === "ArrowLeft" ? tabs[(index + tabs.length - 1) % tabs.length] : undefined;
          if (next) {event.preventDefault(); changeTab(next); document.getElementById(`${id}-${next}`)?.focus();}
        }}>{label}{label === "Radio" && waiting > 0 ? <em className={workspace.count}><span className={workspace.srOnly}>, </span>{waiting}<span className={workspace.srOnly}> awaiting {waiting === 1 ? "reply" : "replies"}</span></em> : null}</button>)}
      </div> : null}
    </header>
    {!collapsed ? <>
      {a ? <nav className={workspace.taskRail} aria-label={`${tab} tasks`} onKeyDown={event => moveFocus(event, "horizontal")}>
        {tasks.map(taskButton)}
      </nav> : null}
      <div key={a?.id ?? "log"} className={`${styles.controlContent} ${workspace.content}`} id={`${id}-content`} role={a ? "tabpanel" : undefined} aria-labelledby={a ? `${id}-${tab}` : undefined} data-log={!a || undefined}>
        {!a ? <><MessageLog showUnableReasons airport={getAirport(props.exercise)} messages={props.exercise.messages} frequency="all" title="Session message log"/><InterceptFeedback notes={props.exercise.interceptFeedback}/></> : section === "aircraft-log" ? <><MessageLog showUnableReasons airport={getAirport(props.exercise)} key={a.id} messages={props.exercise.messages} frequency="all" aircraftId={a.id} title={`${a.callsign} message history`}/><InterceptFeedback notes={props.exercise.interceptFeedback} aircraftId={a.id}/></> : <AircraftControls key={a.id} {...props} selected={a} section={section}/>}
      </div>
    </> : null}
  </section>;
}

/** Staff override for the aircraft this one follows, for when the engine or the controller got the order wrong. */
function SequenceControl({aircraft: a, exercise, onManeuver}: {aircraft: Aircraft; exercise: Exercise; onManeuver: (command: Instruction) => void}) {
  const {sequenceCandidates, followedAircraft, sequenceIssue} = engineFor(exercise);
  const candidates = sequenceCandidates(a, exercise.aircraft), following = followedAircraft(a, exercise.aircraft), issue = sequenceIssue(a, exercise.aircraft);
  if (!candidates.length && !a.sequence) return null;
  const departure = ["parked", "pushback", "taxi", "lineup"].includes(a.mode);
  const choose = (id: string) => {
    const index = candidates.findIndex(other => other.id === id);
    onManeuver(id ? {type: "sequence", number: Math.min(8, Math.max(0, index) + 2), followingId: id, ...(departure ? {departure: true} : {})} : {type: "sequence", number: 1, ...(departure ? {departure: true} : {})});
  };
  const describe = (other: Aircraft) => departure ? other.callsign : `${other.callsign} · ${patternLegLabel(other).replace(/^\w/, letter => letter.toUpperCase())}`;
  const id = `${a.id}-sequence`;
  return <div className={workspace.controlGroup} data-sequence-control>
    <h3 id={id}>Traffic to follow</h3>
    <label>Follows<select aria-labelledby={id} value={following?.id ?? ""} onChange={event => choose(event.target.value)}>
      <option value="">No one · number 1</option>
      {candidates.map(other => <option key={other.id} value={other.id}>{describe(other)}</option>)}
      {following && !candidates.some(other => other.id === following.id) ? <option value={following.id}>{following.callsign}</option> : null}
    </select></label>
    {issue ? <p className={workspace.sequenceWarning} role="status"><strong>{following ? "Check this sequence" : "Sequence not understood"}</strong>{issue}</p> : null}
    <p className={styles.controlHint}>Staff override · sets who {a.callsign} follows without a radio call.</p>
  </div>;
}

function AircraftControls({exercise, selected: a, dispatch, onSelect, editMode, onEditMode, onPlanTaxi, owner, section, prepareSpeech}: Props & {selected: Aircraft; section: string}) {
  const replyId = useId();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [headingDraft, setHeading] = useState<string | null>(null);
  const heading = headingDraft ?? String(magneticHeadingLabel(a.targetHeading, getAirport(exercise)));
  const AIRPORT = getAirport(exercise);
  const {runwayGeometry, sequenceStatus, validateAssignment: validateInstruction} = engineFor(exercise);
  const {pilotRequests, pilotRequestText} = catalogFor(AIRPORT, exercise.radarEnvironment, exercise.weather);
  const [requestId, setRequestId] = useState(a.frequency === "ground" ? "taxi-runway" : "runway-change");
  const remainingInPattern = intentionsOf(a).flight === "pattern";
  const [direction, setDirection] = useState<Direction>(a.radar?.departureDirection ?? "north");
  const [includeRunway, setIncludeRunway] = useState(true);
  const [entry,setEntry]=useState<"Left Traffic"|"Right Traffic"|"Straight In">("Straight In"), [takeoffDirection,setTakeoffDirection]=useState<Direction|"Straight Out">("north");
  const [inbound,setInbound]=useState<"default"|"runway"|"ils"|"gps"|"visual">("default"), [requestAltitude,setRequestAltitude]=useState(5000),[position,setPosition]=useState<NonNullable<import("./model").PilotRequestSelection["position"]>>("Final"),[outcome,setOutcome]=useState<Aircraft["landing"]|undefined>(),[confirmed,setConfirmed]=useState(false),[approachId,setApproachId]=useState("");
  const approaches=approachOptions(a,AIRPORT,(exercise.radarEnvironment??radarEnvironmentFor(AIRPORT)).approaches);
  const [runway, setRunway] = useState<Runway>(a.runway ?? defaultRunway(AIRPORT));
  const pushback = groundRouteKind(a, AIRPORT) === "pushback";
  const edit = (patch: Partial<Aircraft>) => dispatch({kind: "edit", aircraftId: a.id, patch});
  const maneuver = (command: Instruction) => dispatch({kind: "maneuver", aircraftId: a.id, command});
  const extendingDownwind = a.mode === "pattern" && a.leg === "downwind" && a.extended;
  const downwindAction: Instruction = extendingDownwind ? {type: "pattern", leg: "base"} : {type: "extend", leg: "downwind"};
  const requests = pilotRequests(a), request = requests.find(r => r.id === requestId) ?? requests[0];
  const preview = request ? pilotRequestText(a, request, runway, remainingInPattern, {direction, takeoffDirection, entry, includeRunway, exercise, inbound, altitude:ALTITUDES.find(v=>(v.unit==="feet"?v.value:v.value*100)===requestAltitude),position,outcome,approachId}) : a.radar?.departure ? "Pilot checks in after the initial climb, at 1,000 ft AGL." : "Choose a controller frequency to send a request.";
  const sentRequest = [...exercise.messages].reverse().find(m => m.aircraftId === a.id && m.sender === "pilot" && !m.commandId && m.text === preview);
  const waiting = pendingCommands(exercise, a.id);
  const lastCommand = waiting.at(-1);
  const handoffPositionId = lastCommand?.instruction?.type === "frequency" ? lastCommand.instruction.targetPositionId : undefined;
  const latestController = exercise.messages.filter(m => m.aircraftId === a.id && m.sender === "controller" && !m.retractedBy).at(-1);
  const radio = latestController?.instruction?.type === "radio" ? latestController.instruction.message : undefined;
  const assignmentError = lastCommand?.instruction ? validateInstruction(a, lastCommand.instruction, lastCommand.frequency) : "Older message: use flight controls to assign manually.";
  const canMessage = !!a.frequency && a.frequency !== "atis";
  const speechDraft = request ? preview : "";
  useEffect(() => {if (owner && canMessage && section === "request" && speechDraft) return prepareSpeech?.(speechDraft);}, [owner, canMessage, section, speechDraft, prepareSpeech]);
  const arrival = arrivalWorkflow(exercise, a);
  const reply = (unable = false, assign = false) => {if (lastCommand) dispatch({kind: "pilot", aircraftId: a.id, text: unable ? `Unable, ${a.callsign}` : readbackText(a.callsign, lastCommand.text, lastCommand.instruction), replyTo: lastCommand.id, assign});};
  const handoff = lastCommand?.instruction?.type === "frequency" && lastCommand.instruction.frequency ? lastCommand.instruction : undefined;
  const followLabel = handoff ? handoff.whenReady ? "Readback & queue switch" : "Readback & switch" : "Readback & follow";
  const followEffect = handoff ? handoff.whenReady ? "Transmit and switch frequency when ready" : "Transmit and switch frequency" : "Transmit and apply the instruction";
  return <fieldset disabled={!owner} className={`${styles.controlFields} ${workspace.fields}`}>
    {section === "expectations" && sequenceStatus(a, exercise.aircraft) ? <p className={styles.controlHint} role="status">{sequenceStatus(a, exercise.aircraft)}</p> : null}
    {section === "expectations" ? <>
      <SequenceControl aircraft={a} exercise={exercise} onManeuver={maneuver}/>
      {arrival ? <section className={styles.arrivalExpectations} aria-label="Mentor arrival expectations"><strong>Expected replies · mentor only · runway {arrival.runway}</strong><ol><li>Pattern Entry · {arrival.entry ? "Sent" : "Awaiting"}</li><li>Sequence · {arrival.sequenceRequired ? arrival.sequence ? "Sent" : "Awaiting — aircraft is not first" : "Not required — aircraft is first"}</li><li>{arrival.option ? "Option" : "Landing"} Clearance · {arrival.clearance ? "Sent in order" : "Awaiting"}</li></ol></section> : null}
      {!arrival ? <p className={styles.controlHint}>No arrival expectations for this aircraft.</p> : null}
    </> : null}
    {section === "request" ? <section className={workspace.task} aria-label="Pilot request">
      {!a.radar && request?.id === "report-position" ? <div className={styles.requestPreview}><label>Current position<output>{positionReportText(a, AIRPORT)}</output></label><button disabled={!a.active || a.frequency !== "tower" || !["pattern", "heading", "go-around"].includes(a.mode)} onClick={() => dispatch({kind: "report-position", aircraftId: a.id})}>Report current position</button></div> : null}
      <div className={workspace.formRow}><label className={workspace.wide}>Request<select aria-label="Pilot request" disabled={!request} value={request?.id ?? ""} onChange={e => {setRequestId(e.target.value);setConfirmed(false);}}>{requests.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>{request?.id === "departure-direction" ? <label>Departure direction<select aria-label="Departure direction" value={direction} onChange={e => setDirection(e.target.value as Direction)}>{["north", "east", "south", "west"].map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></label> : request?.runway && (request.id !== "taxi-runway" || includeRunway) ? <label>Requested runway<select value={runway} onChange={e => setRunway(e.target.value as Runway)}>{runwayEnds(AIRPORT).map(end => <option key={end.id}>{end.id}</option>)}</select></label> : null}
      {request?.id === "inbound-land" || request?.id === "inbound-option" ? <label>Inbound call<select aria-label="Inbound call" value={inbound} onChange={e=>setInbound(e.target.value as typeof inbound)}><option value="default">Send</option><option value="runway">Request Specific Runway</option><option value="ils">On the ILS</option><option value="gps">On the GPS</option><option value="visual">On the Visual</option></select></label>:null}
      {request?.id === "altitude-change"?<label>Requested altitude<select value={requestAltitude} onChange={e=>setRequestAltitude(Number(e.target.value))}>{ALTITUDES.map(v=><option key={altitudeLabel(v)} value={v.unit==="feet"?v.value:v.value*100}>{altitudeLabel(v)}</option>)}</select></label>:null}
      {request?.id === "request-approach"?<label>Requested approach<select aria-label="Requested approach" value={approachId} onChange={e=>setApproachId(e.target.value)}><option value="">Pilot preference</option>{approaches.map(p=><option key={p.id} value={p.id}>{p.type.toUpperCase()} · {p.airportIcao??AIRPORT.icao} {p.runway}</option>)}</select></label>:null}
      {request?.id === "report-position" || request?.id === "unicom-position"?<><label>Position<select aria-label="Reported position" value={position} onChange={e=>setPosition(e.target.value as typeof position)}>{["Right Downwind","Left Downwind","Right Base","Left Base","Final",...(request?.id==="unicom-position"?["Left Crosswind","Right Crosswind"]:[])].map(p=><option key={p}>{p}</option>)}</select></label><label>Landing intention<select value={outcome??""} onChange={e=>setOutcome(e.target.value?e.target.value as Aircraft["landing"]:undefined)}><option value="">Send</option><option value="touch-and-go">Touch &amp; Go</option><option value="full-stop">Full Stop</option></select></label></>:null}
      {request?.id === "unicom-inbound" ? <><label>Landing intention<select value={outcome??"full-stop"} onChange={e=>setOutcome(e.target.value as Aircraft["landing"])}><option value="full-stop">Landing</option><option value="touch-and-go">Touch and Goes</option></select></label><label>Pattern entry<select value={entry} onChange={e=>setEntry(e.target.value as typeof entry)}>{["Left Traffic","Right Traffic","Straight In"].map(value=><option key={value}>{value}</option>)}</select></label></>:null}
      {request?.id === "unicom-takeoff" ? <><label><input type="checkbox" checked={remainingInPattern} onChange={e=>edit({intentions:{...intentionsOf(a),flight:e.target.checked?"pattern":"departure"}})}/>Remaining in the Pattern</label>{!remainingInPattern?<label>Departure direction<select value={takeoffDirection} onChange={e=>setTakeoffDirection(e.target.value as typeof takeoffDirection)}>{["north","east","south","west","Straight Out"].map(value=><option key={value}>{value}</option>)}</select></label>:null}</>:null}
      {request?.id === "minimum-fuel" || request?.id === "emergency-fuel"?<label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Confirm? (Warning: Remaining Fuel Quantity of {Math.round(a.fuel?.enduranceMinutes??0)} mn is known by ATC)</label>:null}
      {request?.id === "departure" ? <label className={styles.checkLabel}><input type="checkbox" checked={remainingInPattern} onChange={e => edit({intentions: {...intentionsOf(a), flight: e.target.checked ? "pattern" : "departure"}})}/>Remaining in the pattern</label> : null}
      {request?.id === "taxi-runway" ? <label className={styles.checkLabel}><input type="checkbox" checked={includeRunway} onChange={e => setIncludeRunway(e.target.checked)}/>Include requested runway</label> : null}
      </div>
      {(request?.id === "taxi-runway" || request?.id === "pushback") && !exercise.publishedDraft ? <p className={styles.controlHint}>No ATIS published.</p> : null}
      <div className={workspace.sendRow}><label>Message preview<output>{preview}</output></label><button className={styles.primaryButton} disabled={!canMessage || !request || (["minimum-fuel","emergency-fuel"].includes(request.id)&&!confirmed)} onClick={() => request && dispatch({kind: "pilot", aircraftId: a.id, text: preview, request: {id: request.id, runway, direction, takeoffDirection, entry, remainingInPattern, includeRunway, inbound,altitude:ALTITUDES.find(v=>(v.unit==="feet"?v.value:v.value*100)===requestAltitude),position,outcome,confirmed,approachId:approachId||undefined}})}>{sentRequest ? "Send again" : "Send request"}</button></div>
      {!canMessage ? <p className={styles.controlHint}>Select a controller frequency to send messages.</p> : null}
    </section> : null}
    {section === "reply" ? <section className={workspace.reply} aria-label="Reply to controller">
      <div className={workspace.replyMessage}>
        <h3>{lastCommand ? waiting.length > 1 ? `${waiting.length} awaiting reply` : "Awaiting reply" : radio ? "Last controller message" : "Controller reply"}</h3>
        <output data-transmission={!!lastCommand || !!radio}>{lastCommand?.text ?? (radio ? latestController?.text : undefined) ?? "No command awaiting response"}</output>
      </div>
      {a.emergency ? <p className={styles.controlHint} role="status">{a.emergency === "engine" ? "Engine failure declared · climb rate halved" : "Medical emergency declared"}</p> : null}
      {lastCommand ? <div className={workspace.replyActions}>
        {[
          {id: "follow", label: followLabel, detail: followEffect, onClick: () => reply(false, true), disabled: !!assignmentError},
          {id: "readback", label: "Readback only", detail: handoff ? "Transmit and stay on this frequency" : "Transmit without applying the instruction", onClick: () => reply()},
          {id: "unable", label: "Unable", detail: "Tell the controller you cannot comply", onClick: () => reply(true)},
        ].map(({id, label, detail, onClick, disabled}) => <button key={id} type="button" data-follow={id === "follow"} disabled={!canMessage || disabled} onClick={onClick} aria-labelledby={`${replyId}-${id}`} aria-describedby={`${replyId}-${id}-detail`}>
          <span><strong id={`${replyId}-${id}`}>{label}</strong><small id={`${replyId}-${id}-detail`}>{detail}</small></span><CaretRight aria-hidden="true"/>
        </button>)}
      </div> : null}
      {!canMessage || lastCommand && assignmentError ? <p className={styles.controlHint} role="status">{!canMessage ? "Select a controller frequency to send messages." : assignmentError}</p> : null}
      <div className={workspace.replySettings}>
        <h3>Pilot settings</h3>
        <label className={workspace.replyAutomation}>Automation<select aria-label="Pilot actions for this aircraft" disabled={!owner} value={a.automatic === undefined ? "session" : a.automatic ? "on" : "off"} onChange={event => dispatch({kind: "aircraft-automatic", aircraftId: a.id, enabled: event.target.value === "session" ? null : event.target.value === "on"})}>
          <option value="session">Follows the session ({exercise.autoReadback ? "automatic" : "by hand"})</option><option value="on">Always automatic</option><option value="off">By hand</option>
        </select></label>
        <div>
          <label className={styles.checkLabel} title="The next automatic readback gets one value wrong, and the pilot waits for a correction"><input type="checkbox" disabled={!owner} checked={!!a.pilotFault?.wrongReadback} onChange={event => edit({pilotFault: {...a.pilotFault, wrongReadback: event.target.checked}})}/>Wrong next readback</label>
          <label className={styles.checkLabel} title="No readbacks or calls; instructions are not followed until the radio is restored"><input type="checkbox" disabled={!owner} checked={!!a.pilotFault?.radioFailure} onChange={event => edit({pilotFault: {...a.pilotFault, radioFailure: event.target.checked}})}/>Radio failure</label>
          <label className={styles.checkLabel} title="Hold this aircraft still while the rest of the session keeps running"><input type="checkbox" disabled={!owner} checked={!!a.frozen} onChange={event => edit({frozen: event.target.checked})}/>Freeze in place</label>
        </div>
      </div>
    </section> : null}
    {section === "intentions" ? a.radar ? <RadarSeedControls aircraft={a} airport={AIRPORT} environment={exercise.radarEnvironment ?? radarEnvironmentFor(AIRPORT)} onEdit={edit} staffCompact includeRoutes={false}/> : <IntentionsControls airport={AIRPORT} aircraft={a} onEdit={edit} staffCompact/> : null}
    {(section === "flight" || section === "navigation") && a.radar ? <RadarStaffControls aircraft={a} exercise={exercise} onManeuver={maneuver} staffView={section === "navigation" ? "navigation" : "flight"}/> : null}
    {section === "flight" && !a.radar ? <section className={workspace.flightSection} aria-label="Flight controls"><div className={workspace.flightForm}>
      <div className={workspace.controlGroup}><h3>Heading</h3><div className={workspace.vectorGroup}><label>Heading (°M)<input aria-label="Heading override" type="number" min="0" max="360" step="10" value={heading} onChange={event => setHeading(event.target.value)}/></label><button className={workspace.primary} disabled={!heading.trim() || !!validateInstruction(a, {type: "heading", value: Number(heading)})} onClick={() => {maneuver({type: "heading", value: Number(heading)}); setHeading(null);}}>Set heading</button></div></div>
      <LocalSpeed aircraft={a} onSpeed={value => maneuver({type: "speed", value})}/>
      {["parked", "pushback", "taxi", "lineup"].includes(a.mode) ? <label>Engines<select aria-label="Simulated engines" value={(a.enginesRunning ?? groundReady(a, AIRPORT)) ? "running" : "off"} onChange={event => edit({enginesRunning: event.target.value === "running"})}><option value="off">Off · routed pushback while stopped</option><option value="running">Running · taxi routing</option></select></label> : null}
    </div><p>Staff override · changes aircraft movement without a radio call. Pattern legs and landing are in Pattern & landing.</p></section> : null}
    {section === "speeds" ? a.radar ? <RadarSeedControls aircraft={a} airport={AIRPORT} environment={exercise.radarEnvironment ?? radarEnvironmentFor(AIRPORT)} onEdit={edit} staffView="speeds"/> : <SpeedControls airport={AIRPORT} aircraft={a} onEdit={edit} onSpeed={value => maneuver({type: "speed", value})}/> : null}
    {section === "speeds" ? <div className={workspace.performance}><h3>Performance &amp; fuel</h3><PerformanceControls aircraft={a} onEdit={edit} typeSelect={false}/></div> : null}
    {section === "pattern" && !a.radar ? <section className={workspace.patternView} aria-label="Pattern controls">
      <div className={workspace.formRow}><label>Assigned runway<select aria-label="Assigned runway" value={a.runway ?? defaultRunway(AIRPORT)} onChange={e => maneuver({type: "runway", runway: e.target.value as Runway})}>{runwayEnds(AIRPORT).map(end => <option key={end.id}>{end.id}</option>)}</select></label><label>Pattern direction<select value={a.hand} onChange={e => edit({hand: e.target.value as "left" | "right"})}><option value="left">Left traffic</option><option value="right">Right traffic</option></select></label><LandingOutcomeControl compact value={a.landing} onChange={outcome => maneuver({type: "outcome", outcome})}/></div>
      <div className={workspace.controlGroup}><h3 id={`${a.id}-legs`}>Pattern leg</h3><div className={workspace.segmented} role="group" aria-labelledby={`${a.id}-legs`}>{(["upwind", "crosswind", "downwind", "base", "final"] as Leg[]).map(leg => <button key={leg} disabled={!!validateInstruction(a, {type: "pattern", leg})} aria-pressed={a.mode === "pattern" && a.leg === leg} onClick={() => maneuver({type: "pattern", leg})}>{leg}</button>)}</div></div>
      <div className={workspace.controlGroup}><h3>Pattern & landing actions</h3><div className={workspace.actionRow}><button disabled={!!validateInstruction(a, {type: "extend", leg: "upwind"})} onClick={() => maneuver({type: "extend", leg: "upwind"})}>Extend upwind</button><button disabled={!!validateInstruction(a, downwindAction)} onClick={() => maneuver(downwindAction)}>{extendingDownwind ? "Turn base" : "Extend downwind"}</button><span className={workspace.actionDivider} aria-hidden="true"/><button className={a.clearedToLand ? styles.cancelLanding : styles.allowLanding} disabled={!!validateInstruction(a, {type: "land"})} onClick={() => a.clearedToLand ? edit({clearedToLand: false, optionHand: undefined}) : maneuver({type: "land"})}>{a.clearedToLand ? "Cancel landing" : "Allow landing"}</button><button className={styles.goAround} disabled={!!validateInstruction(a, {type: "go-around"})} onClick={() => maneuver({type: "go-around"})}>Go around</button></div></div>
      <SequenceControl aircraft={a} exercise={exercise} onManeuver={maneuver}/>
      <p className={styles.flightStatus} role="status">{a.clearedToLand ? a.clearedForOption ? "Option permitted" : "Landing permitted · full stop" : "Landing not permitted"} · {Math.round(a.altitude)} ft MSL{sequenceStatus(a, exercise.aircraft) ? ` · ${sequenceStatus(a, exercise.aircraft)}` : ""}</p>
    </section> : null}
    {section === "routes" ? <>
      <div className={workspace.routeGrid}>{!a.radar ? <section aria-label="Taxi route"><h3>Taxi route</h3><p className={styles.controlHint}>Press and hold the aircraft on the scope, then drag it to where it should taxi. The route follows the taxiways; drag the green line to change it and tick holds before starting.</p>{pushback ? null : <div className={workspace.vectorGroup}><label>Taxi destination<select value={runway} onChange={e => setRunway(e.target.value as Runway)}>{runwayEnds(AIRPORT).map(end => <option key={end.id} value={end.id}>Runway {end.id}</option>)}</select></label><button disabled={!canRouteGround(a, AIRPORT)} onClick={() => onPlanTaxi(a.id, runway)}>Plan on scope</button></div>}{pushback ? <div className={workspace.actionRow}><button disabled={!canRouteGround(a, AIRPORT)} onClick={() => onPlanTaxi(a.id)}>Plan pushback on scope</button></div> : null}<div className={workspace.actionRow}>{([{type: "taxi", label: "Start taxi"}, {type: "stop", label: "Stop"}, {type: "cross", label: "Release crossing"}] as const).map(c => <button key={c.type} disabled={!!validateInstruction(a, {type: c.type})} onClick={() => maneuver({type: c.type})}>{c.label}</button>)}<button disabled={!a.taxiPath.length} onClick={() => edit({taxiPath: [], taxiIndex: 0, holding: true, speed: 0, targetSpeed: 0})}>Clear path</button></div></section> : null}<ScenarioFlightPlan live aircraft={a} airport={AIRPORT} onEdit={edit}/><section aria-label="Position"><h3>Position</h3><div className={workspace.actionRow}><button aria-pressed={editMode === "position"} onClick={() => onEditMode(editMode === "position" ? "" : "position")}>Reposition on radar</button><button onClick={() => {const g = runwayGeometry(a.runway ?? defaultRunway(AIRPORT)); edit({position: g.threshold, heading: g.heading, targetHeading: g.heading});}}>At runway threshold</button></div>{editMode === "position" ? <p className={styles.controlHint} role="status">Click the scope to place the aircraft.</p> : null}</section></div>
    </> : null}
    {section === "details" ? <>
      <dl className={workspace.operationalDetails}><div><dt>Next landing</dt><dd>{a.landing === "full-stop" ? "Full stop" : "Touch and go"}</dd></div>{a.radar ? <div><dt>Guidance</dt><dd>{radarGuidanceLabel(a, exercise.radarEnvironment ?? radarEnvironmentFor(AIRPORT))}</dd></div> : null}{a.radar?.flight ? <div><dt>Flight intention</dt><dd>{a.radar.flight === "departure" ? "Depart sector" : "Return for approach"}</dd></div> : null}{lastCommand?.instruction?.type === "frequency" && lastCommand.instruction.frequency ? <div><dt>{lastCommand.instruction.whenReady ? "Contact when ready" : "Awaiting switch"}</dt><dd>{lastCommand.instruction.targetPositionId ? exercise.positions?.find(p => p.id === handoffPositionId)?.name : frequenciesFor(AIRPORT)[lastCommand.instruction.frequency].label}{lastCommand.instruction.mhz ? ` · ${lastCommand.instruction.mhz}` : ""}</dd></div> : null}</dl>
      <div className={workspace.formRow}><label className={workspace.wide}>Callsign<input aria-label="Callsign" defaultValue={a.callsign} maxLength={80} onBlur={e => edit({callsign: e.target.value.trim() || a.callsign})}/></label><AircraftTypeSelect aircraft={a} onEdit={edit}/><label>Altitude (ft MSL)<input aria-label="Aircraft altitude" type="number" min="0" max="60000" defaultValue={Math.round(a.altitude)} onBlur={e => {if (e.target.value.trim() && e.currentTarget.checkValidity()) edit({altitude: Number(e.target.value)}); else if (!e.currentTarget.validity.valid) e.currentTarget.reportValidity();}}/></label></div>
      <p className={styles.controlHint}>Changes save when you leave a field. {AIRPORT.icao} elevation {AIRPORT.elevation} ft.</p>
      {deleteOpen ? <DeleteAircraftDialog aircraft={a} enabled={owner} dispatch={dispatch} onDeleted={() => {onSelect(null); onEditMode("");}} onClose={() => setDeleteOpen(false)}/> : null}
      <div className={workspace.removeArea}><p>Earlier messages stay in the session log.</p><button className={styles.removeButton} onClick={() => setDeleteOpen(true)}><X aria-hidden="true"/>Remove aircraft…</button></div>
    </> : null}
  </fieldset>;
}

function LocalSpeed({aircraft, onSpeed}: {aircraft: Aircraft; onSpeed: (speed: number) => void}) {
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? String(Math.round(aircraft.targetSpeed));
  const valid = value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 600;
  return <div className={workspace.controlGroup}><h3>Speed</h3><div className={workspace.speedGroup}><label>Speed (kt)<input aria-label="Speed override" type="number" min="0" max="600" value={value} onChange={event => setDraft(event.target.value)}/></label><button disabled={!valid} onClick={() => {onSpeed(Number(value)); setDraft(null);}}>Set speed</button></div></div>;
}
