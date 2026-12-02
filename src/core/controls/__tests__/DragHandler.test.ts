import { describe, it, expect } from 'vitest'
import { DragHandler } from '../DragHandler'
import {
    createEngineMock,
    makeLine,
    makePen,
    makeRect,
    type EngineMock,
} from '@/test/commandUtils'
import type { CanvasMouseEvent } from '@/core/engine/Engine'

const at = (x: number, y: number, { ctrlKey = false, metaKey = false } = {}) =>
    ({
        pointer: { x, y },
        e: { ctrlKey, metaKey },
    }) as unknown as CanvasMouseEvent

const setup = (isGridSnapEnabled: boolean, isObjectSnapEnabled = false) => {
    const engine = createEngineMock()
    engine.settings.set({ isGridSnapEnabled, isObjectSnapEnabled })
    const rect = makeRect(engine)
    rect.move(3, 4)
    engine.stage.widgetsDefaultLayer.addChildren(rect)
    return { engine, rect, handler: new DragHandler(engine) }
}

const addTarget = (engine: EngineMock, x: number, y: number) => {
    const target = makeRect(engine)
    target.move(x, y)
    engine.stage.widgetsDefaultLayer.addChildren(target)
    return target
}

describe('DragHandler', () => {
    it('moves by the pointer delta', () => {
        const { rect, handler } = setup(false)

        handler.start(at(0, 0), [rect])
        handler.handle(at(12, 7))

        expect([rect.left, rect.top]).toEqual([15, 11])
    })

    it('puts the top left on the grid when snapping', () => {
        const { rect, handler } = setup(true)

        handler.start(at(0, 0), [rect])
        handler.handle(at(12, 7))

        expect([rect.left, rect.top]).toEqual([20, 10])
    })

    it('keeps the gaps of a group when snapping', () => {
        const { engine, rect, handler } = setup(true)
        const other = makeRect(engine)
        other.move(33, 54)

        handler.start(at(0, 0), [rect, other])
        handler.handle(at(12, 7))

        expect([rect.left, rect.top]).toEqual([20, 10])
        expect([other.left, other.top]).toEqual([50, 60])
    })

    it('snaps to a nearby widget', () => {
        const { engine, rect, handler } = setup(false, true)
        addTarget(engine, 120, 300)

        handler.start(at(0, 0), [rect])
        handler.handle(at(14, 0))

        expect([rect.left, rect.top]).toEqual([20, 4])
    })

    it('lets go past the threshold', () => {
        const { engine, rect, handler } = setup(false, true)
        addTarget(engine, 120, 300)

        handler.start(at(0, 0), [rect])
        handler.handle(at(14, 0))
        handler.handle(at(24, 0))

        expect(rect.left).toBe(27)
    })

    it('beats the grid on the snapped axis only', () => {
        const { engine, rect, handler } = setup(true, true)
        addTarget(engine, 123, 300)

        handler.start(at(0, 0), [rect])
        handler.handle(at(17, 7))

        expect([rect.left, rect.top]).toEqual([23, 10])
    })

    it('turns snapping off with ctrl', () => {
        const { engine, rect, handler } = setup(false, true)
        addTarget(engine, 120, 300)

        handler.start(at(0, 0), [rect])
        engine.stage.nonCanvasDynamicContainer.guideLayer.clear.mockClear()
        handler.handle(at(14, 0, { ctrlKey: true }))

        expect(rect.left).toBe(17)
        expect(
            engine.stage.nonCanvasDynamicContainer.guideLayer.clear,
        ).toHaveBeenCalled()
    })

    it('does nothing when the flag is off', () => {
        const { engine, rect, handler } = setup(false, false)
        addTarget(engine, 120, 300)

        handler.start(at(0, 0), [rect])
        handler.handle(at(14, 0))

        expect(rect.left).toBe(17)
    })

    it('snaps a group as one box', () => {
        const { engine, rect, handler } = setup(false, true)
        const other = addTarget(engine, 3, 100)
        addTarget(engine, 120, 300)

        handler.start(at(0, 0), [rect, other])
        handler.handle(at(14, 0))

        expect([rect.left, other.left]).toEqual([20, 20])
    })

    it('uses the bounds of a rotated target', () => {
        const { engine, rect, handler } = setup(false, true)
        addTarget(engine, 200, 300).rotate(90)

        handler.start(at(0, 0), [rect])
        handler.handle(at(120, 0))

        expect(rect.left).toBe(125)
    })

    it('scales the threshold with zoom', () => {
        const { engine, rect, handler } = setup(false, true)
        engine.camera.zoom = 2
        addTarget(engine, 120, 300)

        handler.start(at(0, 0), [rect])
        handler.handle(at(13, 0))

        expect(rect.left).toBe(16)
    })

    it('clears guides on end', () => {
        const { engine, rect, handler } = setup(false, true)
        addTarget(engine, 120, 300)

        handler.start(at(0, 0), [rect])
        handler.handle(at(14, 0))
        engine.stage.nonCanvasDynamicContainer.guideLayer.clear.mockClear()
        handler.end()

        expect(
            engine.stage.nonCanvasDynamicContainer.guideLayer.clear,
        ).toHaveBeenCalled()
    })

    it('skips lines and paths as targets', () => {
        const { engine, rect, handler } = setup(false, true)
        for (const widget of [makeLine(engine), makePen(engine)]) {
            widget.move(120, 300)
            engine.stage.widgetsDefaultLayer.addChildren(widget)
        }

        handler.start(at(0, 0), [rect])
        handler.handle(at(14, 0))

        expect(rect.left).toBe(17)
    })

    it('snaps a moving line to shapes', () => {
        const { engine, handler } = setup(false, true)
        const line = makeLine(engine)
        engine.stage.widgetsDefaultLayer.addChildren(line)
        const right = line.bounds.right
        addTarget(engine, right + 17, 300)

        handler.start(at(0, 0), [line])
        handler.handle(at(14, 0))

        expect(line.bounds.right).toBeCloseTo(right + 17)
    })

    it('ignores widgets off screen', () => {
        const { engine, rect, handler } = setup(false, true)
        engine.camera.viewport = { left: 0, top: 0, right: 500, bottom: 280 }
        addTarget(engine, 120, 300)

        handler.start(at(0, 0), [rect])
        handler.handle(at(14, 0))

        expect(rect.left).toBe(17)
    })

    it('clears old guides on start', () => {
        const { engine, rect, handler } = setup(false, true)

        handler.start(at(0, 0), [rect])

        expect(
            engine.stage.nonCanvasDynamicContainer.guideLayer.clear,
        ).toHaveBeenCalled()
    })
})
