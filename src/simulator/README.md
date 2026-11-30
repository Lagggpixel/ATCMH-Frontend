# ATCMH Sweatbox

Sweatbox is an ATC training simulator with live staff-led sessions, reusable
scenarios and recorded attempts. Open the ATCMH workspace at `/sweatbox`.

## Architecture

| Area | Location and responsibility |
| --- | --- |
| Web entry points | `src/app/simulator` serves the workspace, staff and mentee views, scenarios and replays. Next.js routes the public `/sweatbox` paths here. |
| HTTP API | `src/app/api/simulator` provides session, scenario, replay, weather and navigation endpoints. |
| Shared engine | `engine.ts`, `model.ts` and the other files pinned by `scripts/sweatbox-engine-lock.json` provide aircraft dynamics, command handling and scenario state. |
| ATCMH integration | `src/simulator` contains the host UI, scope, wording and data adapters. Its `server/` directory handles access, session persistence, replay storage and provider calls. |
| Airport data | `src/simulator/data` contains bundled airport geometry and magnetic variation. Additional scope overlays use the navigation and weather endpoints. |

Standalone Sweatbox maintains the shared engine. From the frontend root, use
`npm run sweatbox:engine` to verify and materialize the locked files. Put shared
engine changes in the standalone checkout and update the pin after committing
them upstream. The host-specific components are maintained here.

The server owns session state. Clients render and animate from authoritative motion
updates, and session snapshots preserve aircraft and exercise state across
reconnects. Each session has a staff control seat and a mentee seat. The Next.js
app handles browser authentication and CSRF. When `SWEATBOX_RUNTIME_URL` is set,
the web app can delegate session, scenario and replay operations to the private
runtime. See [local runtime setup](../../docs/sweatbox-runtime-local.md).

## Staff quick start

1. Open `/sweatbox/staff` with a simulator-enabled staff account. **Tutorial**
   opens the guided tour on the Sessions screen and in the staff radar.
2. Choose **New session**, or open **Scenarios** to build and launch a reusable
   exercise. Set the airport, controller position, runways, weather and traffic
   suited to the exercise. Scenarios can include scheduled aircraft and events.
3. Open the staff radar and share the session's mentee link as needed. The mentee
   signs in separately and works from their own controller view.
4. Press **Play**. Use **Traffic** or the map to select an aircraft. The aircraft
   controls cover pilot messages, flight controls, routes, position and details.
5. Use **Automatic** to let pilots read back supported instructions and issue
   configured requests. In manual mode, use **Readback & assign** to apply a
   pending instruction or **Unable** to decline it. Use **Pause** to stop
   simulation time and **Timeline** to review the exercise.
6. End the live session when the exercise is complete. Open saved attempts and
   replays from the workspace for review.

For local setup, enable `SIMULATOR_ENABLED` and use the normal ATCMH sign-in and
CSRF configuration. Follow the runtime guide for a disposable smoke-test setup.

## Scope and controls

- Ground and Tower exercises cover taxi, runway operations, traffic patterns
  and handoffs. Approach and Center exercises cover radar vectors, altitude and
  speed assignments, routes, approaches and frequency transfers.
- Staff can see traffic across frequencies and intervene through the aircraft
  controls. The mentee uses the simulated controller menus, strips and radio log.
- Use the map controls to pan and zoom. **Fixes**, **Navaids**, **Airspaces**,
  **Taxiways**, **Approaches** and **Uncontrolled Airports** manage reference
  layers. **Aircraft Trails**, **Only Trails On Frequency**, **Hide Traffic**
  and the altitude filters manage traffic display.
- Airport information exposes procedure overlays. **Clear All Procedures**
  clears those overlays while preserving the aircraft's flight plans.
- **Winds Aloft** shows forecast information. Exercise weather is configured
  separately. Map and procedure data are for simulation and training.
- Radar labels show the callsign, altitude, speed and relevant controller
  assignments. The staff view also shows active pilot guidance targets.
- Controller heading instructions and vector labels use magnetic headings.
  A heading-only radio vector requires an accepted altitude assignment. Include
  an altitude with the vector when the aircraft has no accepted assignment.
- With Automatic on, eligible instructions take effect after readback and
  validation. Staff can adjust the readback delay in the **Session** menu.
  Radio logs keep messages in their original frequency context.

## Magnetic variation

Scope headings and controller instructions use magnetic north. Aircraft state,
runway geometry, route coordinates and replay headings use true north internally.
Convert at input and display boundaries. Stored snapshots already contain true
headings.

The generated `data/magnetic-variation.json` table uses WMM-2025 at each bundled
airport's origin and elevation, with the model date pinned in the generator.
Variation is east-positive, so `true = magnetic + variation`. After adding an
airport or changing its origin or elevation, regenerate and verify the table
from the frontend root.

```text
npm run data:magnetic
node scripts/generate-magnetic-variation.mjs --check
```

See [simulator data sources and licensing](../../docs/simulator-sources.md) for
provenance and import guidance.
