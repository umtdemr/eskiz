import { CanvasMouseEvent, Engine } from '../engine/Engine'
import { MouseController } from '../engine/MouseController'
import { Widget } from '../shapes/Widget'

import { SelectionService } from './SelectionService'
import { Service } from './Service'
import { MainModeChangedState, ToolService } from './ToolService'
import { ACTION_MODES, CURSOR_OWNERS } from '@/helpers/Constant'
import { WidgetType } from '@/core/constants'
import { Control } from '@/core/shapes/nonCanvasShapes/Control.ts'
import { Line } from '@/core/shapes/line/Line'
import { CursorService } from '@/core/services/CursorService.ts'
import { DragHandler } from '@/core/controls/DragHandler'
import { SelectionLayer } from '../stage/SelectionLayer'
import { Signal } from '../signal/Signal'

export class SelectToolService extends Service {
    private mouseController: MouseController
    private toolService: ToolService
    dragHandler: DragHandler
    private isDrawing: boolean = false

    private selectionService: SelectionService
    private selectionLayer: SelectionLayer
    private controlOwned: Control | null = null
    private cursorService: CursorService
    private isStageInitated: boolean = false
    private mainMode: keyof typeof ACTION_MODES | null
    private _oldHoveredWidget: Widget | null = null
    private cursorToolName = CURSOR_OWNERS.SELECT_TOOL // to send request for changing cursor
    private isDragHandlerOwned: boolean = false
    private isObjectAlreadySelected: boolean = false
    private mouseDownWidget: Widget | null = null
    // shift click on a selected widget, it leaves the selection on mouse up
    // unless the selection gets dragged
    private isShiftClick: boolean = false
    private removeOnUp: Widget | null = null
    // shift drag on empty space adds the area to the selection
    private isAddingArea: boolean = false

    // screen position of a right click on the selection
    contextMenuOpened = new Signal<{ x: number; y: number }>()

    constructor(
        engine: Engine,
        mouseController: MouseController,
        toolService: ToolService,
    ) {
        super(engine)
        this.mouseController = mouseController
        this.toolService = toolService
        engine.stagesInitiated.addOnce(this.onStagesInitiated, this)

        this.toolService.mainModeChanged.add(this.onMainModeChanged, this)
        this.cursorService = this.engine.getService<CursorService>('cursor')
        this.dragHandler = engine.dragHandler
    }

    /**
     * Listens stages initilization signal
     */
    private onStagesInitiated() {
        this.isStageInitated = true
        this.checkInit()
    }

    private onMainModeChanged(state: MainModeChangedState) {
        this.mainMode = state.tool
        this.checkInit()
    }

    /**
     * Checks if all the necessary states are met, if it is, it calls init.
     */
    private checkInit() {
        this.reset()
        if (this.mainMode === ACTION_MODES.SELECT && this.isStageInitated) {
            this.init()
        }
    }

    init() {
        this.cursorService.setCursor(this.cursorToolName, 'default')

        this.selectionService = this.engine.getService('selection')
        this.selectionLayer =
            this.engine.stage.nonCanvasDynamicContainer.selectionLayer

        this.mouseController.on('mouseDown', this.onMouseDown, this)
        this.mouseController.on('mouseMove', this.onMouseMove, this)
        this.mouseController.on('mouseUp', this.onMouseUp, this)
        this.mouseController.on('mouseCancel', this.onMouseCancel, this)
        this.mouseController.on('contextMenu', this.onContextMenu, this)
    }

    onMouseDown(data: CanvasMouseEvent): void {
        this.isObjectAlreadySelected = false
        // a press can lose its mouse up when the tool changes
        this.isShiftClick = false
        this.removeOnUp = null

        const selectionBorder = this.selectionLayer.selectionBorder
        this.mouseDownWidget = this.checksObjectsInLayer(data)

        // if there is control, control instance should own the mouse down, move and up events
        if (this.mouseDownWidget && this.mouseDownWidget instanceof Control) {
            this.isDrawing = false
            this.controlOwned = this.mouseDownWidget
            this.controlOwned.onMouseDown(data)
        } else if (
            data.e.shiftKey &&
            this.mouseDownWidget &&
            !this.mouseDownWidget.isLocked &&
            !this.selectionService.isThereLockedWidget()
        ) {
            this.isDrawing = false
            this.isShiftClick = true
            if (this.mouseDownWidget.selected) {
                this.removeOnUp = this.mouseDownWidget
            } else {
                this.selectionService.toggleWidget(this.mouseDownWidget)
            }
            this.startDrag(data, this.selectionService.selected)
        } else if (
            selectionBorder &&
            selectionBorder.contains(data.pointer.x, data.pointer.y, 1)
        ) {
            this.isObjectAlreadySelected = true
            this.isDrawing = false
            if (!this.selectionService.isThereLockedWidget()) {
                this.startDrag(data, this.selectionService.selected)
            }
        } else if (this.mouseDownWidget) {
            this.isDrawing = false
            if (!this.mouseDownWidget.isLocked) {
                this.startDrag(data, [this.mouseDownWidget])
            }

            // if there is a selection which is not this widget, clear selection
            this.isObjectAlreadySelected = !!this.mouseDownWidget.selected
            if (
                !this.isObjectAlreadySelected &&
                this.selectionService.selected?.length
            ) {
                this.selectionService.clearSelection()
            }
        } else {
            this.isAddingArea =
                data.e.shiftKey && !this.selectionService.isThereLockedWidget()
            if (!this.isAddingArea && this.selectionService.selected?.length) {
                this.selectionService.clearSelection()
            }
            this.isDrawing = true
            const multiSelector =
                this.engine.stage.nonCanvasDynamicContainer.multiSelector
            multiSelector.onMouseDown(data)
            this.selectionService.startDrawing()
            this.engine.canvas.requestRender()
        }
    }

    onMouseMove(data: CanvasMouseEvent): void {
        // if no object is moving and we are not drawing a selection rectangle
        if (this.controlOwned) {
            this.controlOwned.onMouseMove(data)
            return
        }

        if (!this.isDragHandlerOwned && !this.isDrawing) {
            const widget = this.checksObjectsInLayer(data)

            // fire mouse enter and mouse leave events
            if (
                this._oldHoveredWidget &&
                (!widget || this._oldHoveredWidget !== widget)
            ) {
                this._oldHoveredWidget.onMouseLeave()
                this._oldHoveredWidget = null
            }

            if (
                widget &&
                (!this._oldHoveredWidget || this._oldHoveredWidget !== widget)
            ) {
                widget.onMouseEnter()
                this._oldHoveredWidget = widget
            }

            return
        }

        if (this.isDragHandlerOwned) {
            this.dragHandler.handle(data)
            return
        }
        const multiSelector =
            this.engine.stage.nonCanvasDynamicContainer.multiSelector
        if (!multiSelector || !this.isDrawing) {
            return
        }
        multiSelector.onMouseMove(data)
        this.selectionService.selectObjectsWithDrawing(
            multiSelector.bounds,
            this.isAddingArea,
        )
        this.engine.canvas.requestRender()
    }

    onMouseUp(data: CanvasMouseEvent): void {
        if (this.controlOwned) {
            this.controlOwned.onMouseUp(data)
            this.controlOwned = null
            return
        }

        let isObjectMoved = false
        if (this.isDragHandlerOwned) {
            isObjectMoved = this.dragHandler.end()
            this.isDragHandlerOwned = false
        }

        if (this.isShiftClick) {
            if (this.removeOnUp && !isObjectMoved) {
                this.selectionService.toggleWidget(this.removeOnUp)
            }
            this.isShiftClick = false
            this.removeOnUp = null
            return
        }

        if (this.isDrawing) {
            this.isDrawing = false
            const multiSelector =
                this.engine.stage.nonCanvasDynamicContainer.multiSelector

            this.selectionService.selectRectangularArea(
                multiSelector.bounds,
                this.isAddingArea,
            )
            this.selectionService.drawingFinished.dispatch()

            multiSelector.onMouseUp(data)
            this.engine.canvas.requestRender()
            return
        }

        if (
            !this.isObjectAlreadySelected &&
            this.mouseDownWidget &&
            !isObjectMoved
        ) {
            this.selectionService.selectWidget(this.mouseDownWidget)
        }

        // if clicked to selected single object
        if (
            this.mouseDownWidget &&
            !this.mouseDownWidget.isLocked &&
            this.selectionService.selected.length === 1 &&
            this.isObjectAlreadySelected &&
            !isObjectMoved
        ) {
            this.mouseDownWidget.clicked.dispatch({
                widget: this.mouseDownWidget,
            })
        }
    }

    // keeps what was dragged or marked, but it wasn't a click
    onMouseCancel(data: CanvasMouseEvent): void {
        this.mouseDownWidget = null
        this.removeOnUp = null
        this.onMouseUp(data)
    }

    // selects what is under the pointer unless it is part of the selection
    onContextMenu(data: CanvasMouseEvent): void {
        const widget = this.checksObjectsInLayer(data)
        const onSelection =
            widget instanceof Control ||
            !!this.selectionLayer.selectionBorder?.contains(
                data.pointer.x,
                data.pointer.y,
                1,
            )

        if (!onSelection) {
            if (widget) {
                this.selectionService.selectWidget(widget)
            } else {
                this.selectionService.clearSelection()
            }
        }

        if (!this.selectionService.selected.length) return
        this.contextMenuOpened.dispatch({
            x: data.e.clientX,
            y: data.e.clientY,
        })
    }

    checksObjectsInLayer(mouseData: CanvasMouseEvent): Widget | null {
        const searchLayers = [
            this.engine.stage.nonCanvasDynamicContainer.children.first!,
            this.engine.stage.widgetsDefaultLayer,
        ]
        const pointer = mouseData.pointer
        for (const layer of searchLayers) {
            if (layer.children.length === 0) continue
            for (const widget of layer.children.backward()) {
                if (!(widget instanceof Widget)) continue

                if (
                    !widget.interactive ||
                    widget.isDeleted ||
                    !widget.visible
                ) {
                    continue
                }

                if (widget.isDynamic || widget.widgetType === WidgetType.LINE) {
                    if (
                        widget.contains(
                            pointer.x,
                            pointer.y,
                            mouseData.canvas.camera.zoom,
                        )
                    ) {
                        return widget
                    }
                } else {
                    if (widget.contains(pointer.x, pointer.y, 1)) {
                        return widget
                    }
                }
            }
        }
        return null
    }

    reset() {
        this.mouseController.off('mouseDown', this.onMouseDown, this)
        this.mouseController.off('mouseMove', this.onMouseMove, this)
        this.mouseController.off('mouseUp', this.onMouseUp, this)
        this.mouseController.off('mouseCancel', this.onMouseCancel, this)
        this.mouseController.off('contextMenu', this.onContextMenu, this)
        // a drag cut off by a tool change never gets its mouse up
        if (this.isDragHandlerOwned) {
            this.dragHandler.end()
            this.isDragHandlerOwned = false
        }
    }

    dispose(): void {
        this.reset()
    }

    private startDrag(data: CanvasMouseEvent, objects: Widget[]) {
        const draggableObjects = this.getDraggableObjects(objects)
        if (!draggableObjects.length) return

        this.dragHandler.start(data, draggableObjects)
        this.isDragHandlerOwned = true
    }

    private getDraggableObjects(objects: Widget[]): Widget[] {
        const selectedIds = new Set(objects.map((o) => o.uuid))
        return objects.filter((widget) => {
            if (widget instanceof Line) {
                const headBinding = widget.headBindingWidget
                const tailBinding = widget.tailBindingWidget

                // If bound to a widget, that widget must be in the selection to allow dragging the line
                if (headBinding && !selectedIds.has(headBinding.uuid)) {
                    return false
                }
                if (tailBinding && !selectedIds.has(tailBinding.uuid)) {
                    return false
                }
            }
            return true
        })
    }
}
