# Sctructure

## Project Overview
This is a collaborative whiteboard application built with **React**, **Vite**, **TypeScript**, and **Tailwind CSS**. The core whiteboard logic is a custom engine located in `src/core`, rendering via **CanvasKit (Skia)**.

## Architecture & Core Concepts

### 1. The Whiteboard Engine (`src/core`)
The application logic is centralized in the `Engine` class, which orchestrates rendering, input handling, and services.
- **Entry Point:** `src/core/engine/Engine.ts` initializes the `Canvas`, `Stage`, and `ServiceManager`.
- **Rendering:** `src/core/canvas/Canvas.ts` wraps CanvasKit. Rendering logic is split into renderers (e.g., `UpperCanvasRenderer`).
- **Camera:** `src/core/canvas/Camera.ts` (`engine.camera`) owns zoom and pan; `Canvas` only reads it to draw. Move the view only through the camera (`set`, `zoomAt`, `fit`, `animateTo`), so `camera.changed` fires once per change and a running animation stops. Convert points with `camera.toScreen` / `camera.toBoard`. The view isn't board state, so it doesn't go through Commands.
- **Settings:** `src/core/settings/Settings.ts` (`engine.settings`) holds per-user engine options: `gridType`, `isGridSnapEnabled` and `isObjectSnapEnabled`. Change them with `settings.set({...})`; `settings.changed` fires with all values. They aren't board state, so no Commands. The app persists them: `bindSettings(engine)` in `src/store/store.ts` loads the saved values into the engine and copies every change to the zustand store, which menus read. New options go in `SettingsValues`, not in the store or on `Canvas`.
- **Grid:** `src/core/canvas/grid.ts` has the grid levels `Canvas` draws and `GRID_SIZE` (10), the snapping step. Tools that place or move points check `engine.settings.isGridSnapEnabled` and snap with `snapPoint` / `snap` from there.
- **Object snapping:** `src/core/canvas/snap.ts` is pure math on `LTRBRect`s: `snapOffset` gives the per-axis correction (null when that axis didn't snap, so callers fall back to grid) and `snapGuides` the lines and gap markers to draw. `DragHandler` collects the on-screen targets and the gaps between them (`gapsBetween`) once per drag, snaps from the raw delta every frame and hands the guides to `stage.nonCanvasDynamicContainer.guideLayer`. Ctrl/Cmd during a drag turns all snapping off. A widget that shouldn't be a snap target overrides `canSnapTo()` to return false, like `Line` and `Path`; it can still snap to others when it moves.
- **Services:** Business logic is encapsulated in services (e.g., `SelectionService`, `ToolService`) managed by `ServiceManager`.
  - **Pattern:** Access services via `engine.serviceManager.get<ServiceType>('serviceName')`.
- **Widgets:** All board elements extend `Widget` (`src/core/shapes/Widget.ts`). Geometric shapes extend `Shape`.
- **Signals:** Internal event communication uses the `Signal` class (`src/core/signal/Signal.ts`) instead of native DOM events.

### 2. Command Pattern
All actions that modify the board state (create, delete, move, style) MUST be implemented as Commands to support undo/redo and consistency.
- **Location:** `src/core/command/`
- **Implementation:** Extend the abstract `Command` class.
- **Execution:** Dispatch commands via `CommandRegistry` or `Engine`.

### 3. State Management
- **React UI State:** Managed by **Zustand** (`src/store`). The store is composed of multiple slices (`UserSlice`, `ToolSlice`, etc.).
- **Engine State:** The `Engine` maintains its own state (widgets, selection, camera) independent of React.
- **Bridge:** React components subscribe to `Engine` signals or Zustand store updates to reflect changes.

### 4. Real-time Collaboration
- **Websockets:** Handled by `WsEngine` (`src/core/WsEngine.ts`).
- **Protocol:** Custom message types defined in `src/types/Websocket.ts`.
- **Sync:** Updates are broadcasted to peers. `CollaboratorsRenderer` handles drawing remote cursors.

## Developer Workflows

### Build & Run
- **Dev Server:** `pnpm dev` (Vite)
- **Build:** `pnpm build` (TSC + Vite build)
- **Lint:** `pnpm lint`

### Testing
- **Status:** No automated testing infrastructure is currently set up. Focus on manual verification and defensive coding.

## Coding Conventions

### Styling
- Use **Tailwind CSS** for styling React components.
- Use **Shadcn/UI** components (`src/components/ui`) for common UI elements.
- Canvas styling is handled programmatically within renderers.

### TypeScript
- Strict type safety is enforced.
- Use defined types in `src/types/` and component-specific interfaces.
- Avoid `any`; use `unknown` or specific types.

### Best Practices
- **Decoupling:** Keep React components thin. Delegate complex board logic to `Engine` services or Commands.
- **Performance:** The `Canvas` uses `requestAnimationFrame`. Avoid heavy computations in the render loop (`tick`).
- **Signals:** Prefer `Signal` for engine-internal communication over prop drilling or global event listeners.

## Key Directories
- `src/core/engine/`: Core controller logic.
- `src/core/services/`: Business logic modules.
- `src/core/shapes/`: Widget definitions.
- `src/core/command/`: Action implementations.
- `src/store/`: Zustand state slices.
- `src/components/ui/`: Reusable UI components.
