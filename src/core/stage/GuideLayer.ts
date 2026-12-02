import { Paint, PathEffect } from 'canvaskit-wasm'
import { Layer } from '@/core/stage/Layer'
import { canvasKit, RenderContext } from '../canvas/Canvas'
import type { Guide } from '../canvas/snap'

// screen pixels
// the short bars across both ends of a gap marker
const CAP = 8
const DASH = [4, 3]
// how far alignment lines run past the widgets
const OVERHANG = 8
// gap markers keep off the widget edges
const INSET = 4

/** draws the snap guides while dragging */
export class GuideLayer extends Layer {
    private guides: Guide[] = []
    private paint: Paint
    private dashed: Paint
    private dash: PathEffect | null = null
    private dashScale = 0

    constructor() {
        super({ name: 'guide_layer' })
        this.paint = new canvasKit.Paint()
        this.paint.setAntiAlias(true)
        this.paint.setStyle(canvasKit.PaintStyle.Stroke)
        this.paint.setColor(canvasKit.Color(242, 72, 34, 1))
        this.dashed = this.paint.copy()
    }

    update(guides: Guide[]) {
        this.guides = guides
    }

    clear() {
        this.guides = []
    }

    render({ ctx, scale }: RenderContext) {
        if (!this.guides.length) return
        this.paint.setStrokeWidth(1 / scale)
        this.dashed.setStrokeWidth(1 / scale)
        // dash lengths are in screen pixels, so rebuild only on zoom
        if (scale !== this.dashScale) {
            this.dash?.delete()
            this.dash = canvasKit.PathEffect.MakeDash(
                DASH.map((d) => d / scale),
            )
            this.dashed.setPathEffect(this.dash)
            this.dashScale = scale
        }

        // segment along the guide's axis, `at` on the other one
        const line = (
            axis: Guide['axis'],
            at: number,
            from: number,
            to: number,
            paint = this.paint,
        ) => {
            if (axis === 'x') ctx.drawLine(at, from, at, to, paint)
            else ctx.drawLine(from, at, to, at, paint)
        }

        const halfCap = CAP / scale / 2
        const overhang = OVERHANG / scale
        for (const { kind, axis, at, from, to } of this.guides) {
            if (kind === 'line') {
                line(axis, at, from - overhang, to + overhang, this.dashed)
                continue
            }
            // a gap along x is a horizontal segment, so a 'y' line, capped at both ends
            const across = axis === 'x' ? 'y' : 'x'
            const inset = Math.min(INSET / scale, (to - from) / 4)
            const start = from + inset
            const end = to - inset
            line(across, at, start, end)
            line(axis, start, at - halfCap, at + halfCap)
            line(axis, end, at - halfCap, at + halfCap)
        }
    }

    destroy() {
        this.paint.delete()
        this.dashed.delete()
        this.dash?.delete()
        super.destroy()
    }
}
