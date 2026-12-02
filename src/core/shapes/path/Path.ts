import { Widget, WidgetProps } from '@/core/shapes/Widget'
import { canvasKit } from '@/core/canvas/Canvas'
import { Engine } from '@/core/engine/Engine'
import { RGBA } from '@/core/shapes/Color'
import { CANVAS_COLORS } from '@/helpers/Constant'
import { Path as CkPath } from 'canvaskit-wasm'
import { WidgetType } from '@/core/constants.ts'

export interface PathProps extends WidgetProps {
    properties: PathProperties
}

export interface PathProperties {
    color?: RGBA
    strokeWidth?: number
    points: number[][]
}

export type PathType = 'pen' | 'trail'

export abstract class Path extends Widget {
    private _pathType: PathType
    protected _path: CkPath | null = null
    protected _points: number[][]

    constructor(type: PathType, props: PathProps, engine: Engine) {
        super(WidgetType.PATH, props, engine)
        this._pathType = type
        this._properties = { ...props.properties }
        this._properties.color = this._properties?.color
            ? props.properties.color
            : CANVAS_COLORS.BLACK
        this._properties.points = this._properties?.points
            ? props.properties.points
            : []

        this._path = new canvasKit.Path()
    }

    get pathType(): PathType {
        return this._pathType
    }

    replacePath(newPath: CkPath, newPoints: number[][]) {
        this._path?.delete()
        this._path = newPath
        this._properties.points = newPoints
    }

    destroy() {
        this._path?.delete()
        this._path = null
        super.destroy()
    }

    canChangeBorderColor(): boolean {
        return true
    }

    changeBorderColor(newColor: RGBA): boolean {
        this._properties.color = newColor
        return true
    }

    canChangeThickness(): boolean {
        return true
    }

    // drawings snap onto shapes, never the other way
    canSnapTo(): boolean {
        return false
    }

    changeThickness(newThickness: number): boolean {
        this._properties.strokeWidth = newThickness
        return true
    }
}
