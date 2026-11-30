"use client";
import {departureAirports, nearestDepartureAirport} from "./departure-airports";
import {facilityActive} from "./facility-activity";
import GroundRouteOverlay, {GroundHoldLabels} from "./GroundRouteOverlay";
import GroundRouteEditor, {useGroundRoute, type GroundRouteMode, type SendGroundClearance, type PlanGroundTaxi} from "./GroundRouteEditor";
import {buildGroundRoute, canRouteGround, destinationAt, groundPointKey, groundRouteKind, hitGroundRoute, snapGroundControl} from "./ground-route";
import {followedCamera, type DemoGroundDraft, type DemoState} from "./demonstration";
import {TraineeFollowFrame, TraineeScopeLayer, traineePeek, type TraineeScopeView} from "./TraineeOverlay";
import {planParkingRoute} from "./taxi-routing";
import type {MapCamera} from "./scope-camera";
import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from "react";
import {createContext, useContext} from "react";
import type {ControllerAgentSummary} from "./controller-agent-evidence";
import AircraftSymbol from "./AircraftSymbol";
import AircraftLabelIdentity from "./AircraftLabelIdentity";
import {aircraftLabel} from "./aircraft-label";
import {Gear} from "@phosphor-icons/react/dist/csr/Gear";
import {MagnifyingGlassPlus} from "@phosphor-icons/react/dist/csr/MagnifyingGlassPlus";
import {MagnifyingGlassMinus} from "@phosphor-icons/react/dist/csr/MagnifyingGlassMinus";
import {Crosshair} from "@phosphor-icons/react/dist/csr/Crosshair";
import {distance, engineFor} from "./engine";
import {defaultAirport, runwayEnds} from "./airports";
import {aircraftTagVisible, EXERCISE_WEATHER, type Airport, type Aircraft, type Frequency, type GroundRoute, type Point, type TaxiPoint, type RadarEnvironment} from "./model";
import {airborne, vectorPreview} from "./radar";
import {outsideVectorCircle as outsideGroundDragDeadZone, VECTOR_HOLD_MS, type VectorTarget} from "./vector-drag";
import VectorPreviewBox, {VectorDetails} from "./VectorPreviewBox";
import {radarSeparationAlerts, terrainClearance} from "./radar-safety";
import SeparationPanel, {SeparationTagLines} from "./SeparationAlerts";
import {currentIncidents} from "./separation-incidents";
import {useAircraftTerrain} from "./use-aircraft-terrain";
import {assignedTaxiPath, remainingTaxiPath, taxiPathEditable} from "./taxi-path-editing";
import styles from "./Simulator.module.css";
import AircraftPopupPresence from "./AircraftPopupPresence";
import {airportApproachGuides, airportRunwayLengths, approachStyle, hitAirportSymbols, layoutAirportSymbols, mapCameraAltitude, mapPathVisible, runwayNumbersVisible, visibleRunwayAirports} from "./scope-airport-rendering";
import {IF_COLORS, IF_MAP_COLORS} from "./if-colors";
import {aircraftAppearance} from "./aircraft-flashing";
import {runwayWindColor} from "./atis-options";
import {gateAtPoint, type GateTarget} from "./gate-placement";
import {AIRCRAFT_RING_RADIUS, AIRCRAFT_RING_STROKE, outsideAircraftRing, scopeFollowTarget, scopeNavigationFixes, VECTOR_TARGET_RADIUS} from "./scope-overlays";
import {hitFixSymbol, layoutFixLabels, projectFixSymbols, selectScopeFixes} from "./scope-fix-labels";
import {drawCompassRoses, projectCompassRoses} from "./navigation-roses";
import {drawNavigationSymbol} from "./navigation-symbols";
import type {ScopeContext} from "./MentorContextMenu";
import {useNavigationCatalog} from "./use-navigation-catalog";
import {radarEnvironmentFor} from "./radar";
import {holdingPattern} from "./holding";
import {useScopeCamera} from "./use-scope-camera";
import {scopeOptionRows, trafficFilters, toggleTrafficFilter, trafficVisible} from "./scope-options";
import {facilities} from "./aviation";
import {projectAirspaces, airspaceOutlines, hitAirspaces} from "./scope-airspaces";
import {useScopeMapData} from "./use-scope-map-data";
import {drawTerrain, stepTerrainReference, terrainExtremes} from "./terrain-display";
import {TerrainButton, TerrainReadout} from "./TerrainReadout";
import {windAltitudeChoices, windAtAltitude, type ScopeMapData, type ScopeWinds} from "./scope-map-data";
import {procedureKey, procedureColor, visibleProcedures, weatherCategory, type AirportProcedure, type AirportProcedures, type ScopeAirport} from "./airport-display";
import AirportDetails, {AirportPopup} from "./AirportPanels";
import {useAirportDisplay} from "./use-airport-display";
import ScopeProcedures from "./ScopeProcedures";
import {drawCoastlines} from "./coastlines";
import {useCoastlines} from "./use-coastlines";
import {readScopePreferences, scopePreferenceKey} from "./scope-preferences";
import {useSaveScopePreferences} from "./use-scope-preferences";
import {useProjectedPath} from "./use-projected-path";
import {useFlightPlanPreview} from "./flight-plan-preview";

export {initialOptions, trafficVisible} from "./scope-options";
export type {ScopeOptions} from "./scope-options";

const iconFlashClasses = {pending: styles.pendingAircraft, reminder: styles.reminderAircraft, extended: styles.extendedAircraftPulse};
const labelFlashClasses = {pending: styles.pendingAircraftLabel, reminder: styles.reminderAircraftLabel, extended: styles.extendedAircraftLabel};
export const ScopeAiContext = createContext<{forecast?: ControllerAgentSummary["forecast"]; frozen?: boolean}>({});
interface Props {endless?: boolean; staffAlertsEnabled?: boolean; controllerPositionId?: string; /** Every position a bandboxing controller holds; defaults to controllerPositionId alone. */ controllerPositionIds?: readonly string[]; controllers?: import("./positions").PositionPresence[]; traineeName?: string; controlledServices?: string[]; labelFrequency?: Frequency; messages?: readonly import("./model").Message[]; accountId?: string; overlay?: import("react").ReactNode; /** Top right: seat notices and toasts. */ notices?: import("react").ReactNode; missingStripControls?: readonly string[]; elapsed?: number; openStripId?: string; onGroundClearance?: SendGroundClearance; sentGroundRoute?: GroundRoute; groundRouteCleared?: boolean; cameraStore?: Map<string, MapCamera>; cameraKey?: string; weather?: import("./model").ExerciseWeather;conflictTags?: Record<string, string>; conflictTargets?: readonly string[]; focusRequest?: {id: string; serial: number}; measureVectors?: boolean; onScopeContextMenu?: (target: ScopeContext) => void; showProjectedPaths?: boolean; gates?: readonly GateTarget[]; selectedGate?: string; onGateSelect?: (gateId: string) => void; onGateDrop?: (aircraftId: string, gateId: string) => void; airport?: Airport; radarEnvironment?: RadarEnvironment; radarMode?: "approach" | "center"; onVector?: (aircraftId: string, heading: number, release: Point, target?: VectorTarget) => void; contextPoint?: Point; onTagAngle?: (aircraftId: string, angle: number) => void; pendingAircraft?: readonly string[]; giveWayTargets?: readonly string[]; aircraft: Aircraft[]; running: boolean; autoReadback?: boolean; /** Session simulation speed; predicted motion runs at the same rate. */ timeScale?: number; frequency: Frequency | "all"; selected: string | null; onSelect: (id: string | null) => void; onAirport?: () => void; onPoint?: (point: Point) => void; editMode?: string; context?: (aircraft: Aircraft, onPlanTaxi?: PlanGroundTaxi) => React.ReactNode; groundRouteMode?: Exclude<GroundRouteMode, "controller">; groundRouteRequest?: {aircraftId: string; runway?: string; serial: number};
  /** Trainer view only; never enable for trainee or demonstration views. */
  showTargets?: boolean;
  /** Trainer demonstrating: reports drafts so the trainee can watch them. */
  onDemoScope?: (scope: {vectorDraft: DemoState["vectorDraft"]; ground: DemoGroundDraft | null}) => void;
  /** Trainee watching: the trainer's drafts and view, shown instead of this page's own. */
  mirrorVector?: DemoState["vectorDraft"]; mirrorGround?: DemoGroundDraft | null; followCamera?: DemoState["camera"];
  /** Staff only: the trainee's selection, drags and open messages, drawn over this view. */
  trainee?: TraineeScopeView;
  /** A replayed trainer pointer, drawn at its map position. */
  demoPointer?: {point: Point; down?: boolean; click?: boolean} | null}
const FLIGHT_PLAN_PREVIEW = "#ffb18a";
export default function Scope(props: Props) {
  const common = scopePreferenceKey(props.accountId, (props.airport ?? defaultAirport).icao, props.radarMode ?? "local", props.frequency);
  const identity = common && props.endless ? `${common}:endless` : common;
  return <ScopeView key={identity ?? `${(props.airport ?? defaultAirport).icao}:${props.radarMode ?? "local"}:${props.frequency}`} {...props} preferenceKey={identity}/>;
}
function ScopeView({showTargets = false, endless = false, staffAlertsEnabled = true, accountId, controllerPositionId, controllerPositionIds, controllers, traineeName, controlledServices, labelFrequency, messages, preferenceKey, overlay, notices, missingStripControls, elapsed = 0, openStripId, onGroundClearance, sentGroundRoute, groundRouteCleared, cameraStore, cameraKey = "scope", weather,conflictTags, conflictTargets, focusRequest, measureVectors = false, onScopeContextMenu, showProjectedPaths = true, airport = defaultAirport, radarEnvironment: configuredEnvironment, radarMode, onVector, contextPoint, onTagAngle, pendingAircraft, giveWayTargets, aircraft: snapshot, running, autoReadback = false, timeScale = 1, frequency, selected, onSelect, onPoint, editMode, context, gates, selectedGate, onGateSelect, onGateDrop, groundRouteMode, groundRouteRequest, onDemoScope, mirrorVector, mirrorGround, followCamera, demoPointer, trainee}: Props & {preferenceKey?: string}) {
  const AIRPORT = airport;
  const ai = useContext(ScopeAiContext);
  const [showAiForecast, setShowAiForecast] = useState(false);
  // Aircraft of positions this controller does not hold stay on the scope but off its frequency.
  const heldKey = controllerPositionIds?.join(",") ?? controllerPositionId ?? "";
  const foreign = useCallback((positionId?: string) => !!heldKey && !heldKey.split(",").includes(positionId ?? ""), [heldKey]);
  const displayedAircraft = useCallback((a: Aircraft) => foreign(a.positionId) ? {...a, frequency: null} : a, [foreign]);
  const coastlines = useCoastlines();
  const mapLayers = useScopeMapData<ScopeMapData>(airport.icao, "map", true);
  const vectorEnabled = measureVectors || !!onVector;
  const navigation = useNavigationCatalog(airport.icao);
  const catalogueFixes = useMemo(() => {
    const beacons = mapLayers.data?.navaids ?? [];
    const fixes = navigation.catalog?.fixes.map(fix => {
      const beacon = beacons.find(b => b.id === fix.name && distance(b.point, fix.point) < .01);
      return {id: fix.name, point: fix.point, waypointType: fix.point.waypointType ?? beacon?.waypointType, vorType: fix.point.vorType ?? beacon?.vorType, slavedVariation: fix.point.slavedVariation};
    }) ?? [];
    return [...fixes, ...beacons.filter(b => !fixes.some(f => f.id === b.id && distance(f.point, b.point) < .01))];
  }, [navigation.catalog, mapLayers.data]);
  const radarEnvironment = useMemo(() => radarMode ? {...(configuredEnvironment ?? radarEnvironmentFor(airport)),
    fixes: catalogueFixes} : configuredEnvironment,
  [radarMode, configuredEnvironment, airport, catalogueFixes]);
  const {followedAircraft, sequenceIssue, headingProjection, patternOutline} = useMemo(() => engineFor({airport: airport.icao, airportDataVersion: airport.dataVersion, radarEnvironment, weather, traffic:snapshot}), [airport, radarEnvironment, weather, snapshot]);
  const airportCamera = useMemo(() => {
    const points = airport.features.flatMap(f => f.points);
    const bounds = {left: Math.min(...points.map(p => p.x)), right: Math.max(...points.map(p => p.x)), bottom: Math.min(...points.map(p => p.y)), top: Math.max(...points.map(p => p.y))};
    return (width: number, height: number, unified: boolean) => radarMode
      ? {center: {x: 0, y: 0}, scale: Math.min(width, height) / (2 * (!endless && radarMode === "approach" ? Math.min(30, radarEnvironment?.range ?? 30) : radarEnvironment?.range ?? 80))}
      : unified
      ? {center: {x: (bounds.left + bounds.right) / 2, y: (bounds.bottom + bounds.top) / 2}, scale: Math.min(width * .9 / (bounds.right - bounds.left), height * .84 / (bounds.top - bounds.bottom))}
      : {center: {x: 0, y: 0}, scale: width / 1.8};
  }, [airport, radarMode, radarEnvironment?.range, endless]);
  const aircraft = useRadarAircraft(snapshot, running && !ai.frozen, autoReadback, airport, radarEnvironment, weather, timeScale);
  const staffAlerts = staffAlertsEnabled && frequency === "all" && !!radarMode;
  const separation = staffAlerts ? radarSeparationAlerts(snapshot, radarEnvironment, frequency, AIRPORT, radarMode) : new Map<string, import("./radar-safety").SeparationAlert[]>();
  const terrainSamples = useAircraftTerrain(snapshot, airport, staffAlerts);
  const [hoveredIncident, setHoveredIncident] = useState<readonly string[] | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const trafficCanvas = useRef<HTMLCanvasElement>(null);
  const [scopeFontReady, setScopeFontReady] = useState(false);
  useEffect(() => {
    let active = true;
    // Canvas does not redraw automatically when its web font finishes loading.
    Promise.all([document.fonts.load('400 12px "Simulator Fira"'), document.fonts.load('700 10px "Simulator Fira"'), document.fonts.load('400 15px "Simulator Aircraft"', "\ue871\ue870\ue8e7\ue907\ue84a\ue851")]).then(() => {if (active) setScopeFontReady(true);}).catch(() => {});
    return () => {active = false;};
  }, []);
  const vectorDrag = useRef<{aircraftId: string; pointerId: number; start: Point; last: Point; selection: string | null; armed: boolean; started?: boolean; timer?: ReturnType<typeof setTimeout>} | null>(null);
  const suppressClick = useRef(false);
  // Staff and scenario authors drag any ground aircraft; trainees route only their Ground traffic.
  const groundRouting = !!onGroundClearance && (!!groundRouteMode || frequency === "ground");
  const canStartGround = (a: Aircraft) => groundRouting && canRouteGround(a, airport) && (!!groundRouteMode || a.frequency === frequency);
  const routing = useGroundRoute(airport, snapshot, selected, groundRouting, onGroundClearance, groundRouteMode);
  const groundDrag = useRef<{pointerId: number; aircraftId: string; start: Point; last: Point; armed: boolean; started?: boolean; index?: number; timer?: ReturnType<typeof setTimeout>} | null>(null);
  const cancelGroundDrag = useCallback(() => {clearTimeout(groundDrag.current?.timer); groundDrag.current = null;}, []);
  useEffect(() => () => cancelGroundDrag(), [cancelGroundDrag]);
  const routingRef = useRef(routing); useEffect(() => {routingRef.current = routing;}, [routing]);
  const snapshotRef = useRef(snapshot); useEffect(() => {snapshotRef.current = snapshot;}, [snapshot]);
  const requestSerial = groundRouteRequest?.serial;
  useEffect(() => {
    if (!groundRouteRequest) return;
    const a = snapshotRef.current.find(a => a.id === groundRouteRequest.aircraftId), end = runwayEnds(airport).find(end => end.id === groundRouteRequest.runway);
    if (!a) return;
    if (end && (groundRouteMode === "scenario" || groundRouteKind(a, airport) === "taxi")) routingRef.current.start(a, end.point, {type: "runway", id: end.id}, "taxi");
    else routingRef.current.start(a, a.taxiPath.find(point => distance(point, a.position) > .01) ?? a.position);
    // Only a new request serial starts a route; later snapshots must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestSerial]);
  const draftAircraft = routing.draft && snapshot.find(a => a.id === routing.draft!.aircraftId);
  const gateDrag = useRef<{aircraftId: string; pointerId: number; start: Point; moved: boolean} | null>(null);
  const [gateDraft, setGateDraft] = useState<{aircraftId: string; point: Point; gateId?: string} | null>(null);
  const cancelGate = () => {gateDrag.current = null; setGateDraft(null);};
  const [vectorDraft, setVectorDraft] = useState<DemoState["vectorDraft"]>(null);
  const shownVector = mirrorVector !== undefined ? mirrorVector : vectorDraft;
  const ownGroundDraft = routing.draft;
  useEffect(() => {
    onDemoScope?.({vectorDraft, ground: ownGroundDraft ? {aircraftId: ownGroundDraft.aircraftId, kind: ownGroundDraft.kind, controls: ownGroundDraft.controls, destination: ownGroundDraft.destination, holds: ownGroundDraft.holds} : null});
  }, [onDemoScope, vectorDraft, ownGroundDraft]);
  const mirrorRoute = useMemo(() => {
    const route = mirrorGround ? buildGroundRoute(airport, mirrorGround.kind, mirrorGround.controls, mirrorGround.destination).route : undefined;
    return route && mirrorGround ? {...route, points: route.points.map(p => groundPointKey(p) in mirrorGround.holds ? {...p, hold: mirrorGround.holds[groundPointKey(p)]} : p)} : undefined;
  }, [airport, mirrorGround]);
  const mirrorGroundAircraft = mirrorGround ? snapshot.find(a => a.id === mirrorGround.aircraftId) : undefined;
  const tagDrag = useRef<{aircraftId: string; pointerId: number; start: Point; at: number; moved: boolean; angle?: number} | null>(null);
  const [tagDraft, setTagDraft] = useState<{aircraftId: string; angle: number} | null>(null);
  const suppressTagClick = useRef(false);
  const touches = useRef(new Map<number, Point>());
  const cancelTag = () => {tagDrag.current = null; setTagDraft(null);};
  const cancelVector = useCallback(() => {clearTimeout(vectorDrag.current?.timer); vectorDrag.current = null; setVectorDraft(null);}, []);
  useEffect(() => () => clearTimeout(vectorDrag.current?.timer), []);
  useEffect(() => {
    const current = tagDrag.current;
    if (current && (!onTagAngle || !snapshot.some(a => a.id === current.aircraftId && a.active))) {
      suppressTagClick.current = current.moved; tagDrag.current = null; setTagDraft(null);
    }
  }, [snapshot, onTagAngle]);
  useEffect(() => {
    const current = vectorDrag.current;
    const target = current && snapshot.find(a => a.id === current.aircraftId);
    if (current && (!vectorEnabled || !target || !airborne(target, airport) || selected !== current.selection)) {
      suppressClick.current = true; cancelVector();
    }
  }, [snapshot, vectorEnabled, airport, selected, cancelVector]);
  // All callers mount the scope after SessionAccess resolves the browser's identity.
  const [preferences] = useState(() => readScopePreferences(preferenceKey));
  const savedCamera = endless ? undefined : preferences.camera;
  const fitted = useRef(Boolean(savedCamera || cameraStore?.has(cameraKey)));
  const [size, setSize] = useState({width: 0, height: 0});
  const [camera, setCamera] = useState<MapCamera>(() => savedCamera ?? cameraStore?.get(cameraKey) ?? {center: {x: 0, y: 0}, scale: 300});
  useEffect(() => {cameraStore?.set(cameraKey, camera);}, [cameraStore, cameraKey, camera]);
  const [options, setOptions] = useState(preferences.options);
  const terrainOn = staffAlerts && options.terrain;
  const terrainGrid = useScopeMapData<import("./scope-map-data").ScopeTerrain>(airport.icao, "terrain", terrainOn);
  const [selectedAirspaces, setSelectedAirspaces] = useState<string[]>([]);
  const winds = useScopeMapData<ScopeWinds>(airport.icao, "winds", options.windsAloft);
  const [windAltitude, setWindAltitude] = useState(preferences.windAltitude);
  const [procedureOverlays, setProcedureOverlays] = useState<AirportProcedure[]>([]);
  const [procedureOpacity, setProcedureOpacity] = useState(preferences.procedureOpacity);
  const savedPreferences = useMemo(() => ({options, camera, windAltitude, procedureOpacity}), [options, camera, windAltitude, procedureOpacity]);
  useSaveScopePreferences(preferenceKey, savedPreferences);
  const [airportView, setAirportView] = useState<{kind: "menu" | "details" | "procedures"; airports: ScopeAirport[]; point: Point} | null>(null);
  const [selectedAirport, setSelectedAirport] = useState<ScopeAirport | null>(null);
  const approachGuides = useMemo(() => airportApproachGuides(AIRPORT, mapLayers.data?.approaches ?? []), [AIRPORT, mapLayers.data]);
  const airportCandidates = useMemo<ScopeAirport[]>(() => {
    const lengths = airportRunwayLengths(mapLayers.data?.approaches ?? []);
    return [{identifier: AIRPORT.icao, name: AIRPORT.name, elevationFeet: AIRPORT.elevation, point: {x: 0, y: 0},
    longestRunwayLengthFeet: Math.max(...(AIRPORT.runways ?? [AIRPORT.runway]).map(runway => runway.lengthFeet)),
    isTowered: mapLayers.data?.airports.find(item => item.identifier === AIRPORT.icao)?.isTowered ?? facilities.some(item => item.airport === AIRPORT.icao && item.type === "tower")},
    ...(mapLayers.data?.airports ?? []).filter(item => item.identifier !== AIRPORT.icao).map(item => ({...item, longestRunwayLengthFeet: lengths.get(item.identifier)}))];
  }, [AIRPORT, mapLayers.data]);
  const toweredAirports = useMemo(() => new Map(airportCandidates.map(item => [item.identifier, item.isTowered])), [airportCandidates]);
  const airportActivity = useMemo(() => {
    const activity = new Map<string, {active: boolean; approachOnly: boolean}>();
    for (const facility of radarEnvironment?.facilities ?? facilities) {
      if (!facility.airport || !["ground", "tower", "approach", "departure", "center"].includes(facility.type)) continue;
      // Navdata tower status and live staffing are independent. Global frequency
      // definitions alone are not evidence that a nearby controller is online.
      if (!facilityActive(facility, radarEnvironment, radarEnvironment?.facilities ? facility.active : false)) continue;
      const current = activity.get(facility.airport);
      activity.set(facility.airport, {active: true, approachOnly: (current?.approachOnly ?? true) && !["ground", "tower"].includes(facility.type)});
    }
    return activity;
  }, [radarEnvironment]);
  const [airportTextWidths, setAirportTextWidths] = useState<Record<string, number>>({});
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.save(); ctx.font = '12px "Simulator Fira", sans-serif';
    setAirportTextWidths(Object.fromEntries(airportCandidates.map(item => [item.identifier, ctx.measureText(item.identifier + (airportActivity.get(item.identifier)?.approachOnly ? " (APP)" : "")).width])));
    ctx.restore();
  }, [airportCandidates, airportActivity, scopeFontReady]);
  const renderedAirports = useMemo(() => layoutAirportSymbols(airportCandidates, camera, size, AIRPORT.icao, selectedAirport?.identifier,
    options.uncontrolledAirports, text => airportTextWidths[text] ?? text.length * 8),
  [airportCandidates, camera, size, AIRPORT.icao, selectedAirport?.identifier, options.uncontrolledAirports, airportTextWidths]);
  const runwayAirports = useMemo(() => visibleRunwayAirports(renderedAirports, camera.scale, AIRPORT.icao, selectedAirport?.identifier),
    [renderedAirports, camera.scale, AIRPORT.icao, selectedAirport?.identifier]);
  const cameraAltitude = mapCameraAltitude(camera, size);
  const procedureData = useAirportDisplay<AirportProcedures>(airportView?.kind === "procedures" && airportView.airports[0].identifier === AIRPORT.icao ? AIRPORT.icao : undefined, "procedures", AIRPORT.icao);
  const displayProcedures = useMemo(() => visibleProcedures(procedureOverlays, airportView?.kind === "procedures" ? procedureData.data : undefined), [procedureOverlays, airportView?.kind, procedureData.data]);
  const closeAirport = useCallback(() => {setAirportView(null); container.current?.focus({preventScroll: true});}, [setAirportView]);
  const airspaces = useMemo(() => projectAirspaces(airport, radarEnvironment?.facilities), [airport, radarEnvironment?.facilities]);
  const [revealedFixKey, setRevealedFixKey] = useState<string | null>(null);
  const [tap, setTap] = useState<{id: string; point: Point; choices: string[]} | null>(null);
  const selectedAircraft = snapshot.find(a => a.id === selected);
  // ND colours are relative to one aircraft; with none selected the display falls back to peaks.
  const terrainReference = !terrainOn ? undefined : selectedAircraft ? Math.round(selectedAircraft.altitude / 100) * 100 : options.terrainReference || undefined;
  const terrainView = useMemo(() => terrainOn && terrainGrid.data ? terrainExtremes(terrainGrid.data, camera, size) : undefined, [terrainOn, terrainGrid.data, camera, size]);
  const displayedWindAltitude = windAltitude < 0 ? Math.max(0, Math.floor((selectedAircraft?.altitude ?? 0) / 1000) * 1000) : windAltitude;
  const flightPlanPreview = useFlightPlanPreview();
  const flightPlanAircraft = shownVector ? snapshot.find(a => a.id === shownVector.aircraftId) : selectedAircraft;
  const navigationFixes = useMemo(() => scopeNavigationFixes(catalogueFixes, flightPlanAircraft?.flightPlan, options.waypoints, options.navaids), [catalogueFixes, flightPlanAircraft?.flightPlan, options.waypoints, options.navaids]);
  const visibleFixes = useMemo(() => selectScopeFixes(navigationFixes, flightPlanAircraft?.flightPlan, camera.scale), [navigationFixes, flightPlanAircraft?.flightPlan, camera.scale]);
  const fixSymbols = useMemo(() => projectFixSymbols(visibleFixes, flightPlanAircraft?.flightPlan, camera, size), [visibleFixes, flightPlanAircraft?.flightPlan, camera, size]);
  const compassRoses = useMemo(() => projectCompassRoses(navigationFixes, camera, size), [navigationFixes, camera, size]);
  const revealedFix = fixSymbols.find(fix => fix.key === revealedFixKey);
  const [popup, setPopup] = useState<"options" | "hide" | null>(null);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {if (event.key === "Escape") {if (event.target instanceof Element && event.target.closest("[data-airport-panel]")) container.current?.focus({preventScroll: true}); setAirportView(null); setPopup(null); setRevealedFixKey(null); suppressClick.current = !!vectorDrag.current || !!groundDrag.current; cancelVector(); cancelGroundDrag(); routingRef.current.cancel(); suppressTagClick.current = !!tagDrag.current?.moved; tagDrag.current = null; setTagDraft(null); gateDrag.current = null; setGateDraft(null);}};
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [cancelVector, cancelGroundDrag]);
  const project = (p: Point) => ({x: size.width / 2 + (p.x - camera.center.x) * camera.scale, y: size.height / 2 - (p.y - camera.center.y) * camera.scale});
  const openAirport = (airports: ScopeAirport[], point: Point) => {if (airports.length === 1) setSelectedAirport(airports[0]); setAirportView({kind: "menu", airports, point}); setPopup(null); setRevealedFixKey(null); setTap(null); onSelect(null);};
  useEffect(() => {
    if (!focusRequest || trainee?.follow) return;
    const target = snapshot.find(a => a.id === focusRequest.id);
    const frame = requestAnimationFrame(() => {if (target) setCamera(current => ({...current, center: {...target.position}}));});
    return () => cancelAnimationFrame(frame);
    // A new request centers once; ordinary traffic updates must not interrupt panning.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest]);
  // Following the trainee shows exactly their view, and the staff radar's own zoom and pan wait until following stops.
  const traineeCamera = trainee?.follow && trainee.state?.camera ? trainee.state.camera : undefined;
  const followingTrainee = !!trainee?.follow;
  const navigationCamera = useScopeCamera(camera, setCamera, size, followingTrainee);
  // A trainee following a demonstration sees the area the trainer sees, fitted to this screen.
  const followTarget = followCamera ?? traineeCamera;
  useEffect(() => {
    if (!followTarget || !size.width || !size.height) return;
    const frame = requestAnimationFrame(() => setCamera(followedCamera(followTarget, size)));
    return () => cancelAnimationFrame(frame);
  }, [followTarget, size]);
  const zoom = (factor: number) => {if (!followingTrainee && !vectorDrag.current && !groundDrag.current && !tagDrag.current && !gateDrag.current) navigationCamera.zoom(factor);};
  useLayoutEffect(() => {
    const node = container.current;
    if (!node) return;
    const measure = (width: number, height: number) => {
      if (width <= 0 || height <= 0) return;
      setSize(previous => previous.width === width && previous.height === height ? previous : {width, height});
      if (!fitted.current) {fitted.current = true; navigationCamera.reset(airportCamera(width, height, frequency === "all"), {width, height});}
    };
    const bounds = node.getBoundingClientRect(); measure(bounds.width, bounds.height);
    const resize = new ResizeObserver(([entry]) => measure(entry.contentRect.width, entry.contentRect.height));
    resize.observe(node);
    const blocked = (event: Event) => event.target instanceof Element && !!event.target.closest(`.${styles.contextAnchor}, .${styles.traineeCaption}, .${styles.traineeMessagePanel}, .${styles.optionsMenu}, [data-airport-panel], .${styles.scopeButtons}, .${styles.groundRouteEditor}`);
    const manipulatingAircraft = () => !!(vectorDrag.current || groundDrag.current || tagDrag.current || gateDrag.current);
    let gestureScale: number | null = null;
    const wheel = (event: WheelEvent) => {
      // Popup lists use native scrolling; only wheel events over the map zoom it.
      if (blocked(event)) return;
      event.preventDefault();
      if (manipulatingAircraft() || gestureScale !== null) return;
      const bounds = node.getBoundingClientRect();
      navigationCamera.wheel({x: event.clientX - bounds.left, y: event.clientY - bounds.top}, event.deltaY, event.deltaMode, event.ctrlKey);
    };
    // Safari exposes trackpad magnification as cumulative gesture scale instead of Ctrl+wheel.
    const gestureStart = (event: Event) => {if (blocked(event)) return; event.preventDefault(); navigationCamera.stop(); gestureScale = 1;};
    const gestureChange = (event: Event) => {
      if (gestureScale === null) return;
      event.preventDefault();
      const gesture = event as Event & {scale: number; clientX: number; clientY: number};
      if (!Number.isFinite(gesture.scale) || gesture.scale <= 0) return;
      if (!manipulatingAircraft() && !navigationCamera.motion.pointers.size) {
        const bounds = node.getBoundingClientRect();
        navigationCamera.magnify({x: gesture.clientX - bounds.left, y: gesture.clientY - bounds.top}, gesture.scale / gestureScale);
      }
      gestureScale = gesture.scale;
    };
    const gestureEnd = () => {gestureScale = null;};
    node.addEventListener("wheel", wheel, {passive: false});
    node.addEventListener("gesturestart", gestureStart, {passive: false});
    node.addEventListener("gesturechange", gestureChange, {passive: false});
    node.addEventListener("gestureend", gestureEnd);
    return () => {resize.disconnect(); node.removeEventListener("wheel", wheel); node.removeEventListener("gesturestart", gestureStart); node.removeEventListener("gesturechange", gestureChange); node.removeEventListener("gestureend", gestureEnd);};
  }, [frequency, airportCamera, navigationCamera]);
  useLayoutEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const ratio = window.devicePixelRatio || 1;
    node.width = Math.round(size.width * ratio); node.height = Math.round(size.height * ratio);
    const ctx = node.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio); ctx.fillStyle = "#000"; ctx.fillRect(0, 0, size.width, size.height);
    if (terrainOn && terrainGrid.data) drawTerrain(ctx, terrainGrid.data, camera, size, terrainReference, AIRPORT.elevation);
    const screen = (p: Point) => ({x: size.width / 2 + (p.x - camera.center.x) * camera.scale, y: size.height / 2 - (p.y - camera.center.y) * camera.scale});
    const path = (points: Point[], color: string, width = 1, dashed = false) => {
      if (points.length < 2 || !mapPathVisible(points, camera, size)) return;
      ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dashed ? [2, 6] : []);
      points.forEach((p, i) => {const s = screen(p); if (!i) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);}); ctx.stroke(); ctx.setLineDash([]);
    };
    if (coastlines.data) drawCoastlines(ctx, coastlines.data, AIRPORT.origin, camera, size);
    ctx.font = '12px "Simulator Fira", sans-serif';
    for (const airspace of airspaceOutlines(airspaces, options.airspaces, selectedAirspaces, radarEnvironment?.facilityActivity, radarEnvironment?.facilityDefaultActive)) {
      const halfWidth = size.width / camera.scale / 2, halfHeight = size.height / camera.scale / 2;
      if (airspace.right < camera.center.x - halfWidth || airspace.left > camera.center.x + halfWidth || airspace.top < camera.center.y - halfHeight || airspace.bottom > camera.center.y + halfHeight) continue;
      // Pinned center/FIR boundaries use IF's silver, with white edging on highlights.
      for (const segment of airspace.segments) path(segment, airspace.width === 3 ? "#ffffff" : "#000000", airspace.width + (airspace.width === 3 ? 2 : 1));
      for (const segment of airspace.segments) path(segment, "#c0c0c0", airspace.width);
    }
    ctx.save(); ctx.globalAlpha = procedureOpacity;
    for (const overlay of displayProcedures) for (const route of overlay.routes) {
      const color = procedureColor(overlay);
      path(route.points, color, 1.5); ctx.fillStyle = color;
      for (const point of route.points) {const at = screen(point); ctx.fillRect(at.x - 2, at.y - 2, 4, 4); if (point.name) ctx.fillText(point.name, at.x + 5, at.y - 5);}
    }
    ctx.restore();
    if (options.windsAloft) for (const profile of winds.data?.points ?? []) {
      const wind = windAtAltitude(profile, displayedWindAltitude); if (!wind) continue;
      const p = screen(profile.point); if (p.x < 20 || p.x > size.width - 20 || p.y < 20 || p.y > size.height - 20) continue;
      const angle = wind.direction * Math.PI / 180, dx = Math.sin(angle), dy = -Math.cos(angle);
      ctx.strokeStyle = "#8ad6b4"; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 1.5; ctx.beginPath();
      ctx.moveTo(p.x - dx * 12, p.y - dy * 12); ctx.lineTo(p.x + dx * 12, p.y + dy * 12);
      const feathers = Math.min(10, Math.round(wind.speed / 10));
      for (let feather = 0; feather < feathers; feather++) {const offset = 12 - feather * 3; ctx.moveTo(p.x + dx * offset, p.y + dy * offset); ctx.lineTo(p.x + dx * (offset - 3) - dy * 7, p.y + dy * (offset - 3) + dx * 7);}
      ctx.stroke();
    }
    {
      ctx.save();
      drawCompassRoses(ctx, compassRoses);
      for (const fix of fixSymbols) drawNavigationSymbol(ctx, fix);
      ctx.font = '12px "Simulator Fira", sans-serif';
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      ctx.fillStyle = "#fff"; ctx.shadowColor = "#000"; ctx.shadowOffsetX = 1; ctx.shadowOffsetY = 1;
      for (const label of layoutFixLabels(fixSymbols, size, name => ctx.measureText(name).width, "auto")) ctx.fillText(label.symbol.id, label.x, label.y);
      ctx.restore();
    }
    for (const feature of AIRPORT.features) {
      if (!options.taxiways && feature.kind !== "runway") continue;
      const runway = feature.kind === "runway";
      path(feature.points, runway ? IF_MAP_COLORS.runway : ["apron", "terminal", "hangar"].includes(feature.kind) ? "#656565" : IF_MAP_COLORS.taxiway, runway ? 2 : 1);
    }
    const runwayLabel = (id: string, point: Point, color: string) => {
      const p = screen(point);
      if (p.x < -20 || p.x > size.width + 20 || p.y < -10 || p.y > size.height + 10) return;
      ctx.save(); ctx.font = '700 10px "Simulator Fira", sans-serif'; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const width = ctx.measureText(id).width + 8;
      ctx.beginPath(); ctx.roundRect(p.x - width / 2, p.y - 8, width, 16, 2);
      ctx.fillStyle = "#000"; ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = color; ctx.fillText(id, p.x, p.y); ctx.restore();
    };
    const controlledInMap = mapLayers.data?.airports.some(item => item.identifier === AIRPORT.icao) ?? false;
    for (const item of approachGuides) {
      if (!runwayAirports.has(item.airportIcao)) continue;
      const g = item.guide;
      const style = approachStyle(item, AIRPORT.icao, selectedAirport?.identifier, toweredAirports, options, cameraAltitude, controlledInMap);
      // Nearby runway detail uses the same endpoints as its cone, without
      // downloading procedure geometry or substituting the exercise's weather.
      if (item.airportIcao !== AIRPORT.icao) {
        // Each runway is supplied twice, once per end; stroke its centerline once.
        if (g.threshold.x < item.departure.x || g.threshold.x === item.departure.x && g.threshold.y < item.departure.y) path([g.threshold, item.departure], IF_MAP_COLORS.runway, 2);
      }
      if (!style) continue;
      path([g.threshold, g.left, g.right, g.threshold], g.color, style.width);
      path([g.threshold, g.center], g.centerColor, style.width);
    }
    // Paint label backgrounds over every cone so their outlines remain clear.
    if (runwayNumbersVisible(cameraAltitude)) for (const item of approachGuides) {
      if (!runwayAirports.has(item.airportIcao)) continue;
      const g = item.guide, dx = g.center.x - g.threshold.x, dy = g.center.y - g.threshold.y, length = Math.hypot(dx, dy);
      const color = item.airportIcao === AIRPORT.icao ? runwayWindColor(item.heading, weather ?? EXERCISE_WEATHER) : "#90ee90";
      runwayLabel(item.runway, {x: g.threshold.x + dx / length * 150 / 1852, y: g.threshold.y + dy / length * 150 / 1852}, color);
    }
    for (const symbol of renderedAirports) {
      const item = symbol.airport, activity = airportActivity.get(item.identifier);
      ctx.save(); ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = '18px "Simulator Aircraft"';
      ctx.fillStyle = item.isTowered ? "#2d81f9" : "#ef00fc"; ctx.fillText("\ue84a", symbol.x, symbol.y);
      ctx.fillStyle = "#000"; ctx.fillText("\ue851", symbol.x, symbol.y);
      if (item.identifier === AIRPORT.icao) {
        const category = weatherCategory(weather ?? EXERCISE_WEATHER);
        if (category) {ctx.fillStyle = {VFR: "#90ee90", MVFR: "#2d81f9", IFR: "#ff0000", LIFR: "#ef00fc"}[category]; ctx.beginPath(); ctx.arc(symbol.x, symbol.y, 3, 0, Math.PI * 2); ctx.fill();}
      }
      ctx.font = '12px "Simulator Fira", sans-serif';
      ctx.fillStyle = symbol.selected ? "#ee82ee" : item.identifier === AIRPORT.icao || activity?.active && item.isTowered ? "#90ee90" : "#fff";
      ctx.shadowColor = "#000"; ctx.shadowOffsetX = 1; ctx.shadowOffsetY = 1;
      ctx.fillText(item.identifier + (activity?.approachOnly && item.isTowered ? " (APP)" : ""), symbol.x, symbol.y - 35); ctx.restore();
    }
  }, [coastlines.data, scopeFontReady, camera, size, options, AIRPORT, radarMode, radarEnvironment, fixSymbols, compassRoses, airspaces, selectedAirspaces, mapLayers.data, winds.data, displayedWindAltitude, displayProcedures, procedureOpacity, cameraAltitude, approachGuides, selectedAirport?.identifier, toweredAirports, renderedAirports, runwayAirports, airportActivity, weather, terrainOn, terrainGrid.data, terrainReference]);
  const taxiAircraft = selectedAircraft && (frequency === "all" || frequency === "ground" && selectedAircraft.frequency === frequency) && taxiPathEditable(selectedAircraft) ? selectedAircraft : undefined;
  const arrivalRoute = frequency === "all" && taxiAircraft && (taxiAircraft.runwayExit || taxiAircraft.arrivalExit) ? remainingTaxiPath(taxiAircraft) : undefined;
  const physicalTaxiLine = !taxiAircraft ? [] : frequency !== "all" ? assignedTaxiPath(taxiAircraft)
    : taxiAircraft.mode === "pushback" && taxiAircraft.pushback ? [taxiAircraft.position, ...taxiAircraft.pushback.path.slice(taxiAircraft.pushback.index)] : remainingTaxiPath(taxiAircraft);
  const taxiLine = arrivalRoute ?? (sentGroundRoute || groundRouteCleared || frequency === "all" ? sentGroundRoute?.points ?? physicalTaxiLine : []);
  const prediction = useProjectedPath(snapshot, selected, airport, radarEnvironment, weather, autoReadback,
    !!selectedAircraft && showProjectedPaths && frequency === "all" && remainingTaxiPath(selectedAircraft).length < 2);
  const projection = prediction.points;
  const following = frequency === "all" ? scopeFollowTarget(snapshot, aircraft, selected, followedAircraft) : undefined;
  useLayoutEffect(() => {
    const node = trafficCanvas.current; if (!node) return;
    const ratio = window.devicePixelRatio || 1;
    if (node.width !== Math.round(size.width * ratio) || node.height !== Math.round(size.height * ratio)) {node.width = Math.round(size.width * ratio); node.height = Math.round(size.height * ratio);}
    const ctx = node.getContext("2d"); if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, size.width, size.height);
    const screen = (p: Point) => ({x: size.width / 2 + (p.x - camera.center.x) * camera.scale, y: size.height / 2 - (p.y - camera.center.y) * camera.scale});
    const path = (points: Point[], color: string, width = 1, dashed = false) => {
      if (points.length < 2) return;
      ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dashed ? [3, 7] : []);
      points.forEach((p, i) => {const s = screen(p); if (!i) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);}); ctx.stroke(); ctx.setLineDash([]);
    };
    for (const a of aircraft) {
      if (!trafficVisible(displayedAircraft(a), options.filter, frequency)) continue;
      if (options.trails && (frequency === "all" || !options.frequencyTrails || displayedAircraft(a).frequency === frequency)) path([...a.trail, a.position], "#808080", 1, true);
      path(headingProjection(a), IF_COLORS.text, 1.5);
      if (a.id === flightPlanAircraft?.id && !["parked", "taxi", "lineup", "rollout"].includes(a.mode)) path(a.flightPlan, IF_MAP_COLORS.flightPlan, 1.5);
      if (showProjectedPaths && a.id === selected && frequency === "all" && taxiLine.length < 2) {
        if (!a.radar && (["pattern", "takeoff", "lineup", "go-around"].includes(a.mode) || a.landing === "touch-and-go" && a.mode === "rollout")) {
          path(patternOutline(a), "#64b4d2", 1.5);
          path(patternOutline({...a, hand: a.hand === "left" ? "right" : "left"}), "#5d7078", 1, true);
        }
        path(projection, "#f3cf83", 2.5);
      }
    }
    // The flight plan editor's hovered procedure glows; fixes about to be added are dashed and numbered in order.
    const {highlight, adding} = flightPlanPreview;
    if (highlight) {ctx.save(); ctx.globalAlpha = .3; path(highlight.points, FLIGHT_PLAN_PREVIEW, 7); ctx.restore(); path(highlight.points, FLIGHT_PLAN_PREVIEW, 2);}
    if (adding?.points.length) {
      const line = [adding.from, ...adding.points].map(screen);
      ctx.save(); ctx.beginPath(); ctx.strokeStyle = FLIGHT_PLAN_PREVIEW; ctx.lineWidth = 2.5; ctx.setLineDash([8, 6]);
      line.forEach((s, i) => {if (!i) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);}); ctx.stroke(); ctx.setLineDash([]);
      ctx.textBaseline = "middle";
      adding.points.forEach((point, index) => {
        const s = line[index + 1];
        ctx.fillStyle = FLIGHT_PLAN_PREVIEW; ctx.beginPath(); ctx.arc(s.x, s.y, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#1b2227"; ctx.textAlign = "center"; ctx.font = 'bold 11px "Simulator Fira", sans-serif'; ctx.fillText(String(index + 1), s.x, s.y + .5);
        if (!point.name) return;
        ctx.fillStyle = FLIGHT_PLAN_PREVIEW; ctx.textAlign = "left"; ctx.font = '12px "Simulator Fira", sans-serif';
        ctx.shadowColor = "#000"; ctx.shadowOffsetX = 1; ctx.shadowOffsetY = 1; ctx.fillText(point.name, s.x + 14, s.y); ctx.shadowColor = "transparent";
      });
      ctx.restore();
    }
  }, [displayedAircraft, aircraft, camera, size, options, selected, flightPlanAircraft?.id, frequency, projection, taxiLine.length, headingProjection, patternOutline, showProjectedPaths, flightPlanPreview]);
  const pointAt = (event: React.PointerEvent): Point => {const bounds = event.currentTarget.getBoundingClientRect(); return {x: camera.center.x + (event.clientX - bounds.left - size.width / 2) / camera.scale, y: camera.center.y - (event.clientY - bounds.top - size.height / 2) / camera.scale};};
  const vectorPoint = (event: {clientX: number; clientY: number}): Point => {const bounds = container.current!.getBoundingClientRect(); return {x: camera.center.x + (event.clientX - bounds.left - size.width / 2) / camera.scale, y: camera.center.y - (event.clientY - bounds.top - size.height / 2) / camera.scale};};
  const vectorAircraft = shownVector && aircraft.find(a => a.id === shownVector.aircraftId);
  const vector = vectorAircraft && shownVector && outsideAircraftRing(vectorAircraft.position, shownVector.point, camera.scale) ? vectorPreview(vectorAircraft, shownVector.point, AIRPORT, radarEnvironment, camera.scale) : null;
  const vectorScreen = vector ? project(vector.point) : null;
  const vectorLabelPoint = vectorScreen ?? (shownVector ? project(shownVector.point) : null);
  const dismissAircraftMenu = () => {setTap(null); onSelect(null);};
  const selectAt = (a: Aircraft, event: {clientX: number; clientY: number; detail: number}) => {
    const bounds = container.current!.getBoundingClientRect(), at = project(a.position);
    const point = event.detail ? {x: event.clientX, y: event.clientY} : {x: bounds.left + at.x, y: bounds.top + at.y};
    const choices = context && frequency !== "all" && event.detail ? aircraft.filter(other => trafficVisible(displayedAircraft(other), options.filter, frequency) && distance(project(other.position), at) < 24).map(other => other.id) : [];
    setTap({id: a.id, point, choices: choices.length > 1 ? choices : []});
    onSelect(a.id); setPopup(null); setAirportView(null);
  };
  const aircraftContext = selectedAircraft && !shownVector && !routing.draft && !mirrorRoute && context ? context(selectedAircraft, onGroundClearance && frequency === "ground" ? runway => {
    const end = runwayEnds(airport).find(end => end.id === runway);
    const point = end?.point ?? planParkingRoute(airport, selectedAircraft.position, selectedAircraft.intentions?.parkingStand).path?.at(-1);
    if (point) routing.start(selectedAircraft, point, end ? {type: "runway", id: end.id} : destinationAt(airport, point), "taxi");
  } : undefined) : null;
  const callsignOf = (id: string) => snapshot.find(item => item.id === id)?.callsign ?? id;
  const terrainAlerts = new Map(staffAlerts ? snapshot.flatMap(a => {const agl = terrainClearance(a, terrainSamples.elevations.get(a.id), radarEnvironment); return agl === undefined ? [] : [[a.id, agl] as const];}) : []);
  const pairFilled = (id: string, other: string) => selected === id || selected === other || (!!hoveredIncident?.includes(id) && hoveredIncident.includes(other));
  // Aircraft, tags and gates sit beside .mapSurface, so a finger on one never reaches the camera and a
  // second finger would only pan. Once two fingers are down, every map finger joins the camera as a pinch.
  const scopePoint = (event: React.PointerEvent) => {const bounds = container.current!.getBoundingClientRect(); return {x: event.clientX - bounds.left, y: event.clientY - bounds.top};};
  const offSurface = (event: React.PointerEvent) => !(event.target instanceof Element && event.target.closest(`.${styles.mapSurface}`));
  const pinchTouch = (event: React.PointerEvent) => {
    if (event.isPrimary) touches.current.clear();
    if (event.pointerType !== "touch" || event.target instanceof Element && event.target.closest(`.${styles.contextAnchor}, .${styles.optionsMenu}, [data-airport-panel], .${styles.scopeButtons}, .${styles.groundRouteEditor}`)) return;
    touches.current.set(event.pointerId, scopePoint(event));
    if (touches.current.size < 2) return;
    suppressClick.current = true; suppressTagClick.current = true;
    for (const [id, point] of touches.current) if (!navigationCamera.motion.pointers.has(id)) navigationCamera.down(id, point, "touch", false);
  };
  const followTouch = (event: React.PointerEvent) => {
    if (!touches.current.has(event.pointerId)) return;
    touches.current.set(event.pointerId, scopePoint(event));
    if (offSurface(event) && navigationCamera.motion.pointers.has(event.pointerId)) navigationCamera.move(event.pointerId, scopePoint(event));
  };
  const releaseTouch = (event: React.PointerEvent) => {
    if (!touches.current.delete(event.pointerId) || !offSurface(event)) return;
    if (event.type === "pointercancel") navigationCamera.cancel(event.pointerId); else navigationCamera.up(event.pointerId);
  };
  return <div data-simulator-tour="radar" className={styles.scope} ref={container} tabIndex={-1} onDragStart={event => {if (!(event.target instanceof Element) || !event.target.closest('input,textarea,[contenteditable="true"]')) event.preventDefault();}} aria-label={`${AIRPORT.icao} radar scope`} onContextMenu={event => {if (!onScopeContextMenu || (event.target as HTMLElement).closest("button,input,select,a,[data-airport-panel]")) return; event.preventDefault(); const point = vectorPoint(event), originIcao = nearestDepartureAirport(airportCandidates, departureAirports(AIRPORT, mapLayers.data), point, project); onScopeContextMenu({point, screen: {x: event.clientX, y: event.clientY}, originIcao});}} onPointerDownCapture={event => {if (event.target instanceof Element && event.target.closest(`.${styles.traineeCaption}, .${styles.traineeMessagePanel}`)) return; navigationCamera.stop(); if (!event.isPrimary) {cancelVector(); cancelTag(); cancelGate(); cancelGroundDrag();} pinchTouch(event);}}
    onPointerMoveCapture={followTouch} onPointerUpCapture={releaseTouch} onPointerCancelCapture={releaseTouch}>
    <div className={styles.mapSurface} onPointerDown={event => {
      if (event.button !== 0 || vectorDrag.current) return;
      if (routing.draft?.route && !routing.busy && !groundDrag.current) {
        const hit = hitGroundRoute(routing.draft.route, pointAt(event), 14 / camera.scale);
        if (hit) {
          event.currentTarget.setPointerCapture(event.pointerId);
          if (hit.insert) routing.move(hit.index, snapGroundControl(airport, pointAt(event), 25 / camera.scale), true);
          groundDrag.current = {pointerId: event.pointerId, aircraftId: routing.draft.aircraftId, index: hit.index, start: {x: event.clientX, y: event.clientY}, last: {x: event.clientX, y: event.clientY}, armed: true};
          return;
        }
      }
      if (groundDrag.current && groundDrag.current.index === undefined) {const bounds = event.currentTarget.getBoundingClientRect(); navigationCamera.down(event.pointerId, {x: event.clientX - bounds.left, y: event.clientY - bounds.top}, event.pointerType, true); return;}
      setRevealedFixKey(null);
      event.currentTarget.setPointerCapture(event.pointerId);
      const bounds = event.currentTarget.getBoundingClientRect();
      navigationCamera.down(event.pointerId, {x: event.clientX - bounds.left, y: event.clientY - bounds.top}, event.pointerType, !editMode);
    }}
      onPointerMove={event => {
        if (groundDrag.current?.armed) {
          const drag = groundDrag.current; if (drag.pointerId === event.pointerId && drag.index !== undefined) routing.move(drag.index, snapGroundControl(airport, pointAt(event), 25 / camera.scale));
          return;
        }
        if (vectorDrag.current) return;
        const previous = navigationCamera.motion.pointers.get(event.pointerId);
        if (!previous) {
          const bounds = event.currentTarget.getBoundingClientRect();
          setRevealedFixKey(!editMode ? hitFixSymbol(fixSymbols, {x: event.clientX - bounds.left, y: event.clientY - bounds.top})?.key ?? null : null);
          return;
        }
        const bounds = event.currentTarget.getBoundingClientRect();
        navigationCamera.move(event.pointerId, {x: event.clientX - bounds.left, y: event.clientY - bounds.top}, true);
      }} onPointerUp={event => {
        if (groundDrag.current?.pointerId === event.pointerId && groundDrag.current.armed) {cancelGroundDrag(); navigationCamera.cancel(event.pointerId); return;}
        const tapped = navigationCamera.up(event.pointerId);
        if (tapped && !routing.draft) {
          const bounds = event.currentTarget.getBoundingClientRect();
          const fix = !editMode ? hitFixSymbol(fixSymbols, {x: event.clientX - bounds.left, y: event.clientY - bounds.top}, event.pointerType === "touch" ? 22 : 12) : undefined;
          const point = {x: event.clientX - bounds.left, y: event.clientY - bounds.top};
          const airports = !editMode ? hitAirportSymbols(renderedAirports, point) : [];
          if (airports.length) openAirport(airports, point);
          else if (fix) {setRevealedFixKey(fix.key); setPopup(null);}
          else if (!routing.draft && onPoint && editMode) onPoint(pointAt(event));
          else if (!routing.draft) {setSelectedAirport(null); setAirportView(null); setSelectedAirspaces(hitAirspaces(airspaces, airport, pointAt(event), options.airspaces)); onSelect(null); setPopup(null);}
        }
      }} onPointerCancel={event => {navigationCamera.cancel(event.pointerId); cancelGroundDrag();}}
      onLostPointerCapture={event => {navigationCamera.cancel(event.pointerId); cancelGroundDrag();}}
      onPointerLeave={event => {if (event.pointerType !== "touch") setRevealedFixKey(null);}}><canvas ref={canvas} className={styles.mapCanvas}/><canvas ref={trafficCanvas} className={`${styles.mapCanvas} ${styles.trafficCanvas}`}/>
      {radarMode ? <svg className={styles.holdOverlay} width={size.width} height={size.height} aria-label="Holding patterns">{aircraft.filter(a => a.id === selected && trafficVisible(displayedAircraft(a), options.filter, frequency) && a.atcManeuver?.kind === "hold").map(a => <polyline key={a.id} role="img" aria-label={`${a.callsign} holding pattern${a.atcManeuver?.fixName ? ` at ${a.atcManeuver.fixName}` : ""}`} points={holdingPattern(a).map(p => {const s = project(p); return `${s.x.toFixed(2)},${s.y.toFixed(2)}`;}).join(" ")} fill="none" stroke={IF_COLORS.warning} strokeWidth="2" strokeLinejoin="round"/>)}</svg> : null}
      {mirrorRoute ? <GroundRouteOverlay airport={airport} route={mirrorRoute} aircraftType={mirrorGroundAircraft?.type} project={project} scale={camera.scale} bounds={size} onMove={() => {}}/> : null}
      {routing.draft?.route ? <GroundRouteOverlay airport={airport} route={routing.draft.route} aircraftType={draftAircraft?.type} project={project} scale={camera.scale} bounds={size} onMove={(index, point) => routing.move(index, snapGroundControl(airport, point, 25 / camera.scale))}/> : null}
      {taxiAircraft && taxiLine.length > 1 ? <svg className={styles.taxiRouteOverlay} width={size.width} height={size.height} role="group" aria-label={`${taxiAircraft.callsign} taxi route`}>
        <polyline points={taxiLine.map(p => {const s = project(p); return `${s.x},${s.y}`;}).join(" ")} fill="none" stroke="#000" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
        <polyline points={taxiLine.map(p => {const s = project(p); return `${s.x},${s.y}`;}).join(" ")} fill="none" stroke={IF_COLORS.cleared} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        {!routing.draft ? taxiLine.map((p, i) => i === 0 || i === taxiLine.length - 1 || "hold" in p && p.hold || "name" in p && p.name && p.name !== (taxiLine[i - 1] as TaxiPoint).name ? <circle key={`sent-point-${i}`} cx={project(p).x} cy={project(p).y} r="3" fill="none" stroke={IF_COLORS.cleared} strokeWidth="2"/> : null) : null}
      </svg> : null}
      {!routing.draft && taxiLine.length > 1 ? <GroundHoldLabels points={taxiLine} project={project}/> : null}</div>
    {gates?.map(gate => {const p = project(gate.point); if (p.x < 0 || p.x > size.width || p.y < 0 || p.y > size.height) return null; return <button key={gate.id} type="button" className={`${styles.gateTarget} ${gateDraft?.gateId === gate.id ? styles.hoveredGate : ""}`} style={{left: p.x, top: p.y}} aria-label={gate.label} aria-pressed={selectedGate === gate.id} title={gate.label} onClick={event => onGateSelect?.(event.detail && gates ? gateAtPoint(gates, vectorPoint(event), 24 / camera.scale)?.id ?? gate.id : gate.id)}><span/></button>;})}
    {draftAircraft ? <GroundRouteEditor airport={airport} aircraft={draftAircraft} routing={routing}/> : selectedAircraft && canStartGround(selectedAircraft) ? <button className={styles.groundRouteLauncher} onClick={() => {
      const end = runwayEnds(airport).find(end => end.id === (selectedAircraft.departureRunway ?? selectedAircraft.runway));
      const destination = groundRouteKind(selectedAircraft, airport) === "taxi" ? end?.point : selectedAircraft.taxiPath.find(point => distance(point, selectedAircraft.position) > .01);
      routing.start(selectedAircraft, destination ?? selectedAircraft.position);
    }}>Plan ground route</button> : null}
    {mirrorRoute && mirrorGroundAircraft ? <span className={`${styles.gatePlacementHint} ${styles.demoRouteHint}`} role="status">{`Mentor is planning ${mirrorRoute.kind === "pushback" ? "a pushback" : "a taxi route"} for ${mirrorGroundAircraft.callsign}`}</span> : null}
    {gateDraft ? <span className={styles.gatePlacementHint} role="status">{gateDraft.gateId ? `Release to place at ${gates?.find(gate => gate.id === gateDraft.gateId)?.label}` : "Drag onto a blue gate dot · Escape to cancel"}</span> : null}
    <button className={styles.airportMarker} style={{left: project({x: 0, y: 0}).x, top: project({x: 0, y: 0}).y}} aria-label={`${AIRPORT.icao} airport information`} onClick={event => {
      const bounds = container.current!.getBoundingClientRect(), point = event.detail ? {x: event.clientX - bounds.left, y: event.clientY - bounds.top} : project({x: 0, y: 0});
      const choices = hitAirportSymbols(renderedAirports, point);
      openAirport(choices.length ? choices : [airportCandidates[0]], point);
    }}/>
    {vectorAircraft && (vectorEnabled || mirrorVector) ? <>
      <svg className={styles.vectorOverlay} width={size.width} height={size.height} aria-label="Vector preview" fill="none" stroke="#EE82EE">
        <circle aria-label="Vector cancellation circle" cx={project(vectorAircraft.position).x} cy={project(vectorAircraft.position).y} r={AIRCRAFT_RING_RADIUS} strokeWidth={AIRCRAFT_RING_STROKE}/>
        {vectorScreen ? <><line x1={project(vectorAircraft.position).x} y1={project(vectorAircraft.position).y} x2={vectorScreen.x} y2={vectorScreen.y}/><circle aria-label="Vector target" cx={vectorScreen.x} cy={vectorScreen.y} r={VECTOR_TARGET_RADIUS}/></> : null}
      </svg>
      {vectorLabelPoint && shownVector ? <VectorPreviewBox point={vectorLabelPoint}>
        <VectorDetails initial={shownVector.initial} callsign={vectorAircraft.callsign} vector={vector} airport={AIRPORT} aircraftId={shownVector.aircraftId}/>
      </VectorPreviewBox> : null}
    </> : null}
    {aircraft.filter(a => trafficVisible(displayedAircraft(a), options.filter, frequency)).map(a => {
      const p = project(gateDraft?.aircraftId === a.id && selected === a.id ? gateDraft.point : a.position); if (p.x < -50 || p.x > size.width + 50 || p.y < -50 || p.y > size.height + 50) return null;
      const conflicts = separation.get(a.id) ?? [];
      const agl = terrainAlerts.get(a.id);
      // Staff see sequences the engine could not match to the traffic order, in every scope mode.
      const sequenceCheck = staffAlertsEnabled && frequency === "all" ? sequenceIssue(a, snapshot) : undefined;
      const appearance = aircraftAppearance(displayedAircraft(a), frequency, {selected: a.id === selected, open: a.id === openStripId, hasStripControl: !missingStripControls?.includes(a.id), pending: pendingAircraft?.includes(a.id), reminder: a.reminderAt !== null && a.reminderAt <= elapsed, dragging: tagDraft?.aircraftId === a.id});
      const color = appearance.iconColor, tagColor = appearance.textColor;
      const labelStyle={color:tagColor,backgroundColor:"transparent","--label-steady":tagColor} as React.CSSProperties;
      const station = labelFrequency ?? (frequency === "all" ? radarMode ?? (a.frequency === "ground" ? "ground" : "tower") : frequency);
      const label = aircraftLabel(a, AIRPORT, station, radarEnvironment, messages, weather, showTargets);
      const holding = label.holding;
      const tagAngle = tagDraft?.aircraftId === a.id ? tagDraft.angle : a.tagAngle;
      const tagOffset = tagAngle === undefined ? {x: a.tag === "left" ? -28 : 28, y: -25} : {x: Math.cos(tagAngle * Math.PI / 180) * Math.hypot(28, 25), y: Math.sin(tagAngle * Math.PI / 180) * Math.hypot(28, 25)};
      return <div key={a.id} className={styles.aircraftPosition} style={{left: 0, top: 0, transform: `translate(${p.x}px, ${p.y}px)`, color, "--aircraft-steady": color} as React.CSSProperties}>
        {giveWayTargets?.includes(a.id) ? <span className={styles.giveWayTarget} role="img" aria-label={`Likely give-way traffic: ${a.callsign}`}/> : null}
        <button data-scope-aircraft={a.id} aria-label={`Select ${a.callsign}`} title={gates?.length && selected === a.id ? "Drag to a blue gate dot" : undefined} className={`${styles.aircraft} ${appearance.iconFlash ? iconFlashClasses[appearance.iconFlash] : ""} ${openStripId === a.id ? styles.extendedAircraftIndicator : selected === a.id ? styles.selectedAircraft : ""} ${conflictTargets?.includes(a.id) ? styles.conflictTarget : ""} ${gates?.length && selected === a.id ? styles.gateAircraft : ""}`} onContextMenu={event => {if (onScopeContextMenu) {event.preventDefault(); event.stopPropagation(); onScopeContextMenu({point: vectorPoint(event), screen: {x: event.clientX, y: event.clientY}, aircraftId: a.id});} else if (onVector) event.preventDefault();}}
          onPointerDown={event => {
            suppressClick.current = false;
            if (canStartGround(a) && !(onGateDrop && gates?.length && a.id === selected && !running) && event.button === 0 && event.isPrimary && !routing.busy) {
              cancelGroundDrag(); event.currentTarget.setPointerCapture(event.pointerId);
              const drag: NonNullable<typeof groundDrag.current> = {pointerId: event.pointerId, aircraftId: a.id, start: {x: event.clientX, y: event.clientY}, last: {x: event.clientX, y: event.clientY}, armed: false};
              groundDrag.current = drag;
              drag.timer = setTimeout(() => {if (groundDrag.current === drag) drag.armed = true;}, VECTOR_HOLD_MS);
              return;
            }
            if (onGateDrop && gates?.length && a.id === selected && !running && event.button === 0 && event.isPrimary) {event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); gateDrag.current = {aircraftId: a.id, pointerId: event.pointerId, start: {x: event.clientX, y: event.clientY}, moved: false}; return;}
            if (!vectorEnabled || event.button !== 0 || !event.isPrimary || !airborne(a, airport)) return;
            cancelVector();
            event.currentTarget.setPointerCapture(event.pointerId);
            const start = {x: event.clientX, y: event.clientY};
            const current: NonNullable<typeof vectorDrag.current> = {aircraftId: a.id, pointerId: event.pointerId, start, last: start, selection: selected, armed: false};
            vectorDrag.current = current;
            current.timer = setTimeout(() => {
              if (vectorDrag.current !== current) return;
              current.armed = true;
              setVectorDraft({aircraftId: a.id, point: vectorPoint({clientX: current.last.x, clientY: current.last.y}), initial: true});
            }, VECTOR_HOLD_MS);
          }}
          onPointerMove={event => {
            const drag = groundDrag.current;
            if (drag?.pointerId === event.pointerId) {
              drag.last = {x: event.clientX, y: event.clientY};
              if (!drag.armed) {if (distance(drag.start, drag.last) > 20) {suppressClick.current = true; cancelGroundDrag();} return;}
              const point = vectorPoint(event);
              if (!drag.started && !outsideGroundDragDeadZone(a.position, point, camera.scale)) return;
              event.stopPropagation(); suppressClick.current = true;
              if (!drag.started) {drag.started = true; onSelect(a.id); setPopup(null); routing.start(a, point);}
              else routing.move(1, point);
              return;
            }
            const placement = gateDrag.current;
            if (placement?.pointerId === event.pointerId && gates) {event.stopPropagation(); if (!placement.moved && distance(placement.start, {x: event.clientX, y: event.clientY}) < 4) return; placement.moved = true; const point = vectorPoint(event); setGateDraft({aircraftId: a.id, point, gateId: gateAtPoint(gates, point, 24 / camera.scale)?.id}); return;}
            const current = vectorDrag.current;
            if (!current || current.pointerId !== event.pointerId || !vectorEnabled) return;
            current.last = {x: event.clientX, y: event.clientY};
            if (!current.armed) {
              if (distance(current.start, current.last) > 20) {suppressClick.current = true; cancelVector();}
              return;
            }
            const point = vectorPoint(event);
            if (outsideAircraftRing(a.position, point, camera.scale)) {
              current.started = true;
              suppressClick.current = true; setPopup(null); setRevealedFixKey(null);
            }
            setVectorDraft({aircraftId: a.id, point, ...(current.started ? {} : {initial: true})});
          }}
          onPointerUp={event => {
            const drag = groundDrag.current;
            if (drag?.pointerId === event.pointerId) {if (drag.started) {event.stopPropagation(); navigationCamera.cancel(event.pointerId); suppressClick.current = true; const point = vectorPoint(event); if (outsideGroundDragDeadZone(a.position, point, camera.scale)) routing.choose(point, destinationAt(airport, point));} cancelGroundDrag(); return;}
            const placement = gateDrag.current;
            if (placement?.pointerId === event.pointerId) {event.stopPropagation(); if (placement.moved) {suppressClick.current = true; const gate = gates && gateAtPoint(gates, vectorPoint(event), 24 / camera.scale); if (gate && placement.aircraftId === selected) onGateDrop?.(placement.aircraftId, gate.id);} cancelGate(); return;}
            const current = vectorDrag.current;
            if (!current || current.pointerId !== event.pointerId) return;
            if (current.armed && suppressClick.current) {
              suppressClick.current = true;
              const point = vectorPoint(event);
              if (!measureVectors && onVector && airborne(a, airport) && outsideAircraftRing(a.position, point, camera.scale)) {
                const preview = vectorPreview(a, point, AIRPORT, radarEnvironment, camera.scale);
                onVector(a.id, preview.heading, {x: event.clientX, y: event.clientY}, preview.target);
              }
            }
            cancelVector();
          }}
          onPointerCancel={() => {suppressClick.current = true; cancelVector(); cancelGate(); cancelGroundDrag();}} onLostPointerCapture={() => {cancelVector(); cancelGate(); cancelGroundDrag();}}
          onClick={event => {if (suppressClick.current) {suppressClick.current = false; return;} selectAt(a, event);}}><AircraftSymbol type={a.type} heading={a.heading} /></button>
        {aircraftTagVisible(displayedAircraft(a), frequency, openStripId ?? selected) ? <>
          <svg className={styles.tagLeader} width="1" height="1" aria-hidden="true"><line x1="0" y1="0" x2={tagOffset.x} y2={tagOffset.y} stroke={IF_MAP_COLORS.labelLeader}/></svg>
          <button className={`${styles.aircraftTag} ${appearance.textFlash ? labelFlashClasses[appearance.textFlash] : ""}`} style={{...labelStyle, left: tagOffset.x, top: tagOffset.y, right: "auto", bottom: "auto", transform: `translate(${tagOffset.x < 0 ? "-100%" : "0"}, ${tagOffset.y < 0 ? "-100%" : "0"})`, textAlign: "left"}}
            aria-label={`Flight label ${a.callsign}`}
            onPointerDown={event => {suppressTagClick.current = false; if (!onTagAngle || event.button !== 0 || !event.isPrimary) return; event.currentTarget.setPointerCapture(event.pointerId); tagDrag.current = {aircraftId: a.id, pointerId: event.pointerId, start: {x: event.clientX, y: event.clientY}, at: performance.now(), moved: false};}}
            onPointerMove={event => {const current = tagDrag.current; if (!current || current.pointerId !== event.pointerId || !onTagAngle) return; if (!current.moved && distance(current.start, {x: event.clientX, y: event.clientY}) < (event.pointerType === "touch" ? 12 : 8)) return; if (event.pointerType === "touch" && performance.now() - current.at < 180) {suppressTagClick.current = true; cancelTag(); return;} current.moved = true; const bounds = container.current!.getBoundingClientRect(); const angle = (Math.atan2(event.clientY - bounds.top - p.y, event.clientX - bounds.left - p.x) * 180 / Math.PI + 360) % 360; current.angle = angle; setTagDraft({aircraftId: a.id, angle});}}
            onPointerUp={event => {const current = tagDrag.current; if (!current || current.pointerId !== event.pointerId) return; if (current.moved) {suppressTagClick.current = true; if (current.angle !== undefined) onTagAngle?.(a.id, current.angle);} cancelTag();}}
            onPointerCancel={() => {suppressTagClick.current = true; cancelTag();}} onLostPointerCapture={cancelTag}
            onContextMenu={event => {event.preventDefault(); event.stopPropagation();}} onClick={event => {event.stopPropagation(); suppressTagClick.current = false;}}><SeparationTagLines conflicts={conflicts} agl={agl} sequence={sequenceCheck} callsign={callsignOf} side={tagOffset.x < 0 ? "left" : "right"} filled={other => pairFilled(a.id, other)}/>{conflictTags?.[a.id] ? <span className={styles.conflictTag}>{conflictTags[a.id]}</span> : null}<span className={styles.labelIndicators}>{a.color ? <span className={styles.tagColorDot} style={{background: a.color}} aria-hidden="true"/> : null}{a.reminderAt != null ? <span className={styles.labelReminder} role="img" aria-label="Reminder set">{"\ue872"}</span> : null}{holding ? <span className={styles.labelHold} role="img" aria-label="Assigned hold">{"\ue815"}</span> : null}{label.vertical ? <span role="img" aria-label={label.vertical === "climb" ? "Climbing" : "Descending"}>{label.vertical === "climb" ? "\ue83a" : "\ue837"}</span> : null}</span><AircraftLabelIdentity type={a.type} callsign={a.callsign}/><span>{label.flight}</span>{label.additional ? <span>{label.additional}</span> : null}{label.targets ? <span className={styles.labelTargets} aria-label="Aircraft targets">{label.targets}</span> : null}</button>
        </> : null}
      </div>;
    })}
    <AircraftPopupPresence scope={container} onDismiss={dismissAircraftMenu} popup={aircraftContext && selectedAircraft ? {key: `${selectedAircraft.id}:${contextPoint?.x ?? tap?.point.x ?? "click"}:${contextPoint?.y ?? tap?.point.y ?? "click"}`, point: project(selectedAircraft.position), screenPoint: contextPoint ?? (tap?.id === selected ? tap.point : undefined), content: <>
      {tap?.id === selected && tap.choices.length > 1 ? <div className={`${styles.aircraftMenu} ${styles.radarQuick}`} role="menu" aria-label="Choose aircraft">{tap.choices.map(id => {const a = snapshot.find(item => item.id === id); return a ? <button key={id} role="menuitem" onClick={() => {setTap({...tap, id, choices: []}); onSelect(id);}}>{a.callsign}</button> : null;})}</div> : aircraftContext}
    </>} : null}/>
    {following && trafficVisible(following, options.filter, frequency) ? <span role="img" aria-label={`Traffic to follow: ${following.callsign}`} className={styles.followingRing} style={{left: project(following.position).x, top: project(following.position).y}}/> : null}
    {showAiForecast && ai.forecast ? <><svg aria-hidden="true" style={{position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none"}}>{ai.forecast.paths.filter(path => !selected || path.aircraftId === selected).map(path => <polyline key={path.aircraftId} fill="none" stroke="#56dcf1" strokeWidth="2" strokeDasharray="5 4" points={path.points.slice(0, 121).map(point => {const p = project(point.position); return `${p.x},${p.y}`;}).join(" ")}/>)}</svg><div className={styles.pathLegend} style={{top: 60, bottom: "auto", color: "#56dcf1"}}>AI forecast · observed {ai.forecast.observedElapsed.toFixed(1)} s · horizon {ai.forecast.horizonSeconds} s · uncertain simulation prediction</div></> : null}
    {selectedAircraft && frequency === "all" && (showProjectedPaths || taxiLine.length > 1) ? <div className={styles.pathLegend}>{taxiLine.length > 1 ? <>Taxi route</> : prediction.unavailable ? <>Projected path unavailable. <button type="button" onClick={prediction.retry}>Retry prediction</button></> : <>Projected path · {selectedAircraft.mode}<br/>{!selectedAircraft.radar && ["pattern", "takeoff", "lineup", "go-around", "rollout"].includes(selectedAircraft.mode) ? <>Solid: {selectedAircraft.hand} traffic · Dotted: {selectedAircraft.hand === "left" ? "right" : "left"} traffic{selectedAircraft.optionHand ? <><br/>After option: {selectedAircraft.optionHand} traffic</> : null}</> : null}</>}</div> : null}
    {editMode ? <div className={styles.editHint}>Click to reposition selected aircraft</div> : null}
    <div className={styles.scopeButtons}>
      {ai.forecast ? <button type="button" aria-label="AI forecast" title="AI forecast" aria-pressed={showAiForecast} onClick={() => setShowAiForecast(value => !value)}>AI</button> : null}
      {staffAlerts ? <TerrainButton on={options.terrain} onToggle={() => setOptions(o => ({...o, terrain: !o.terrain}))}/> : null}
      <button aria-label="Scope options" aria-expanded={popup === "options" || popup === "hide"} onClick={() => {setAirportView(null); setPopup(popup === "options" || popup === "hide" ? null : "options");}}><Gear size={32} weight="fill"/></button>
      <button aria-label="Zoom in" disabled={followingTrainee} title={followingTrainee ? "Stop following to move your own view" : undefined} onClick={() => zoom(2)}><MagnifyingGlassPlus size={32} weight="bold"/></button>
      <button aria-label="Zoom out" disabled={followingTrainee} title={followingTrainee ? "Stop following to move your own view" : undefined} onClick={() => zoom(0.5)}><MagnifyingGlassMinus size={32} weight="bold"/></button>
      <button aria-label="Recenter airport" disabled={followingTrainee} title={followingTrainee ? "Stop following to move your own view" : undefined} onClick={() => navigationCamera.reset(airportCamera(size.width, size.height, frequency === "all"))}><Crosshair size={32} weight="bold"/></button>
    </div>
    {popup === "options" ? <div className={styles.optionsMenu} role="menu" aria-label="Scope options">{scopeOptionRows.map(([key, label]) => <button key={key} role="menuitemcheckbox" aria-checked={options[key]} onClick={() => {const enabled = !options[key]; setOptions(o => ({...o, [key]: enabled})); if (key === "airspaces") setPopup(null);}}><span aria-hidden="true">{options[key] ? "✓" : ""}</span>{label}</button>)}<button role="menuitem" aria-haspopup="menu" onClick={() => setPopup("hide")}><span aria-hidden="true">{options.filter !== "none" ? "✓" : ""}</span>Hide Traffic <span className={styles.arrow} aria-hidden="true">›</span></button><button role="menuitemcheckbox" aria-checked={options.windsAloft} onClick={() => setOptions(o => ({...o, windsAloft: !o.windsAloft}))}><span aria-hidden="true">{options.windsAloft ? "✓" : ""}</span>Winds Aloft</button><button role="menuitem" onClick={() => {setProcedureOverlays([]); setPopup(null);}}><span aria-hidden="true">×</span>Clear All Procedures</button></div> : null}
    {revealedFix ? <span role="tooltip" className={styles.fixTooltip} style={{left: Math.max(6, Math.min(size.width - 130, revealedFix.x + 12)), top: Math.max(6, Math.min(size.height - 32, revealedFix.y - 30))}}>{revealedFix.id} · {revealedFix.route && !revealedFix.background ? "Flight plan" : revealedFix.kind === "fix" ? "Fix" : revealedFix.kind.toUpperCase()}</span> : null}
    {popup === "hide" ? <div className={styles.optionsMenu} role="menu" aria-label="Hide Traffic">{trafficFilters.map(([value, label]) => <button key={value} role="menuitemcheckbox" aria-checked={options.filter === value} onClick={() => {setOptions(o => ({...o, filter: toggleTrafficFilter(o.filter, value)})); setPopup(null);}}><span aria-hidden="true">{options.filter === value ? "✓" : ""}</span>{label}</button>)}</div> : null}
    {airportView?.kind === "menu" ? <AirportPopup airports={airportView.airports} point={airportView.point} size={size} weather={weather ?? EXERCISE_WEATHER} origin={AIRPORT.icao} environment={radarEnvironment}
      onInformation={airport => {setSelectedAirport(airport); setAirportView({...airportView, kind: "details", airports: [airport]});}} onProcedures={airport => {if (airport.identifier === AIRPORT.icao) {setSelectedAirport(airport); setAirportView({...airportView, kind: "procedures", airports: [airport]});}}} onClose={closeAirport}/> : null}
    {airportView?.kind === "details" ? <AirportDetails key={airportView.airports[0].identifier} airport={airportView.airports[0]} origin={AIRPORT.icao} exerciseWeather={weather ?? EXERCISE_WEATHER} environment={radarEnvironment} controllers={controllers} traineeName={traineeName} controlledServices={controlledServices}
      onClose={closeAirport}/> : null}
    {airportView?.kind === "procedures" ? <ScopeProcedures key={airportView.airports[0].identifier} airport={airportView.airports[0].identifier} data={procedureData.data} error={procedureData.error} selected={procedureOverlays} opacity={procedureOpacity}
      onToggle={procedure => setProcedureOverlays(previous => previous.some(item => procedureKey(item) === procedureKey(procedure)) ? previous.filter(item => procedureKey(item) !== procedureKey(procedure)) : [...previous, procedure])}
      onClear={() => setProcedureOverlays(previous => previous.filter(item => item.airport !== airportView.airports[0].identifier))} onOpacity={setProcedureOpacity} onRetry={procedureData.retry} onClose={closeAirport}/> : null}
    {options.windsAloft ? <div className={styles.windsPanel}><label>WINDS<select aria-label="Winds Aloft altitude" value={windAltitude} onChange={event => setWindAltitude(Number(event.target.value))}>{windAltitudeChoices.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>{winds.data ? <small><a href={winds.data.source} target="_blank" rel="noreferrer">Open-Meteo</a> · {new Date(winds.data.validAt).toISOString().slice(11, 16)}Z forecast</small> : <small role="status">{winds.error ?? "Loading winds…"}{winds.error ? <button type="button" onClick={winds.retry}>Retry</button> : null}</small>}</div> : null}
    {mapLayers.error || coastlines.error ? <div className={styles.mapLayerStatus} role="status">{mapLayers.error ? <div>Airport layer unavailable. <button type="button" onClick={mapLayers.retry}>Retry</button></div> : null}{coastlines.error ? <div>Coastlines unavailable. <button type="button" onClick={coastlines.retry}>Retry coastlines</button></div> : null}</div> : null}
    {demoPointer ? <div className={styles.demoCursor} data-down={demoPointer.down ? "true" : "false"} aria-hidden="true" style={{transform: `translate(${project(demoPointer.point).x}px, ${project(demoPointer.point).y}px)`, zIndex: 6}}>
      {demoPointer.click ? <span className={styles.demoRipple} style={{left: 0, top: 0, padding: 0, background: "transparent"}}/> : null}
      <svg width="22" height="28" viewBox="0 0 22 28"><path d="M2 2 L2 22 L7.5 17 L11 25 L14.5 23.5 L11 15.8 L18.5 15.5 Z"/></svg>
      <span>Mentor</span>
    </div> : null}
    {trainee?.state ? <TraineeScopeLayer state={trainee.state} name={trainee.name} aircraft={aircraft} airport={airport} environment={radarEnvironment} project={project} scale={camera.scale} size={size} peek={traineePeek(trainee, aircraft)}/> : null}
    {followingTrainee ? <TraineeFollowFrame name={trainee?.name} onStop={trainee?.onStopFollow}/> : null}
    {trainee?.messagePanel}
    {overlay}
    {notices}
    {staffAlerts ? <SeparationPanel accountId={accountId} incidents={currentIncidents(separation, terrainAlerts, callsignOf)} elapsed={elapsed} selected={selected} onSelect={id => onSelect(id)} onHover={setHoveredIncident}/> : null}
    {terrainOn ? <TerrainReadout extremes={terrainView} error={terrainGrid.error} onRetry={terrainGrid.retry} scope={container} grid={terrainGrid.data} camera={camera} size={size}
      aircraft={terrainReference !== undefined && selectedAircraft ? {callsign: selectedAircraft.callsign, altitude: terrainReference} : undefined}
      reference={options.terrainReference} onStepReference={direction => setOptions(o => ({...o, terrainReference: stepTerrainReference(o.terrainReference, direction, AIRPORT.elevation)}))}/> : null}
    {terrainSamples.unavailable ? <span role="status" className={styles.terrainUnavailable}>Terrain data unavailable for {terrainSamples.unavailable} aircraft</span> : null}
    {(options.waypoints || options.navaids) && !navigation.catalog && !mapLayers.data?.navaids?.length ? <div className={styles.navigationStatus} role="status">{navigation.error ? <>Navigation fixes unavailable. <button type="button" onClick={navigation.retry}>Retry navigation</button></> : "Loading navigation fixes…"}</div> : null}
  </div>;
}
/** Both roles animate at the display's frame rate between authoritative motion
 * frames. A background staff tab's throttled timer no longer makes the mentee jump. */
function useRadarAircraft(snapshot: Aircraft[], running: boolean, autoReadback: boolean, airport: Airport, radarEnvironment?: RadarEnvironment, weather?: import("./model").ExerciseWeather, timeScale = 1) {
  const {predictAircraft} = useMemo(() => engineFor({airport: airport.icao, airportDataVersion: airport.dataVersion, radarEnvironment, weather, traffic:snapshot}), [airport, radarEnvironment, weather, snapshot]);
  const latest = useRef({snapshot, time: 0});
  const [frame, setFrame] = useState<{snapshot: Aircraft[]; aircraft: Aircraft[]} | null>(null);
  useEffect(() => {latest.current = {snapshot, time: performance.now()};}, [snapshot]);
  useEffect(() => {
    if (!running) return;
    let handle = 0, last = -Infinity;
    const draw = (now: number) => {
      const current = latest.current;
      if (now - last >= 1000 / 30 - 1) {last = now; setFrame({snapshot: current.snapshot, aircraft: predictAircraft(current.snapshot, (now - current.time) / 1000 * timeScale, autoReadback)});}
      handle = requestAnimationFrame(draw);
    };
    handle = requestAnimationFrame(draw); return () => cancelAnimationFrame(handle);
  }, [running, autoReadback, predictAircraft, timeScale]);
  return running && frame?.snapshot === snapshot ? frame.aircraft : snapshot;
}
