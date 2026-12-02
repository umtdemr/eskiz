import { describe, it, expect } from 'vitest'
import { snapGuides, snapOffset } from '../snap'

const box = (left: number, top: number, w: number, h: number) => ({
    left,
    top,
    right: left + w,
    bottom: top + h,
})

describe('snapOffset', () => {
    it('snaps left to left', () => {
        expect(
            snapOffset(box(103, 0, 50, 50), [box(100, 200, 80, 80)], 6),
        ).toEqual({ dx: -3, dy: null })
    })

    it('snaps center to center', () => {
        expect(
            snapOffset(box(0, 0, 40, 40), [box(-28, 100, 100, 40)], 6),
        ).toEqual({ dx: 2, dy: null })
    })

    it('snaps right to left', () => {
        expect(
            snapOffset(box(0, 0, 50, 50), [box(54, 200, 50, 50)], 6),
        ).toEqual({ dx: 4, dy: null })
    })

    it('picks the closest', () => {
        const targets = [box(5, 200, 50, 50), box(-2, -300, 50, 50)]
        expect(snapOffset(box(0, 0, 50, 50), targets, 6).dx).toBe(-2)
    })

    it('releases past the threshold', () => {
        const targets = [box(100, 200, 80, 80)]
        expect(snapOffset(box(105, 0, 50, 50), targets, 6).dx).toBe(-5)
        expect(snapOffset(box(107, 0, 50, 50), targets, 6).dx).toBeNull()
    })

    it('snaps to a gap after the row', () => {
        const targets = [box(0, 0, 50, 50), box(70, 0, 50, 50)]
        expect(snapOffset(box(143, 0, 50, 50), targets, 6).dx).toBe(-3)
    })

    it('snaps to a gap before the row', () => {
        const targets = [box(0, 0, 50, 50), box(70, 0, 50, 50)]
        expect(snapOffset(box(-73, 0, 50, 50), targets, 6).dx).toBe(3)
    })

    it('centers between two neighbours', () => {
        const targets = [box(0, 0, 50, 50), box(200, 0, 50, 50)]
        expect(snapOffset(box(102, 0, 50, 50), targets, 6).dx).toBe(-2)
    })

    it('keeps a gap next to its own pair', () => {
        // c is in the row but not part of the 20 gap
        const targets = [
            box(0, 0, 50, 50),
            box(70, 0, 50, 50),
            box(300, 0, 50, 50),
        ]
        expect(snapOffset(box(373, 0, 50, 50), targets, 6).dx).toBeNull()
    })

    it('skips gaps of overlapping targets', () => {
        // gap -8 would give -2, only right to left with 92 is left
        const targets = [box(0, 0, 50, 50), box(42, 0, 50, 50)]
        expect(snapOffset(box(86, 0, 50, 50), targets, 6).dx).toBe(6)
    })

    it('needs a shared row for spacing', () => {
        const targets = [box(0, 500, 50, 50), box(70, 500, 50, 50)]
        expect(snapOffset(box(143, 0, 50, 50), targets, 6)).toEqual({
            dx: null,
            dy: null,
        })
    })

    it('lets go of spacing the other axis moved away from', () => {
        // the y snap leaves the box only touching the row
        const row = [box(0, 0, 50, 50), box(70, 0, 50, 50)]
        expect(snapOffset(box(143, 48, 50, 50), row, 6)).toEqual({
            dx: null,
            dy: 2,
        })
        const column = [box(0, 0, 50, 50), box(0, 70, 50, 50)]
        expect(snapOffset(box(48, 143, 50, 50), column, 6)).toEqual({
            dx: 2,
            dy: null,
        })
    })

    it('prefers alignment on a tie', () => {
        const targets = [
            box(0, 0, 50, 50),
            box(70, 0, 50, 50),
            box(144, 300, 50, 50),
        ]
        expect(snapOffset(box(142, 0, 50, 50), targets, 6).dx).toBe(2)
    })
})

describe('snapGuides', () => {
    it('draws a line for a shared left edge', () => {
        expect(
            snapGuides(box(100, 0, 50, 50), [box(100, 200, 80, 80)]),
        ).toEqual([{ kind: 'line', axis: 'x', at: 100, from: 0, to: 280 }])
    })

    it('draws one line for several targets', () => {
        const targets = [box(100, 200, 80, 80), box(100, -300, 60, 60)]
        expect(snapGuides(box(100, 0, 50, 50), targets)).toEqual([
            { kind: 'line', axis: 'x', at: 100, from: -300, to: 280 },
        ])
    })

    it('matches within the tolerance', () => {
        const targets = [box(100.0000001, 200, 80, 80)]
        expect(snapGuides(box(100, 0, 50, 50), targets)).toContainEqual(
            expect.objectContaining({ kind: 'line', axis: 'x', at: 100 }),
        )
    })

    it('draws nothing when nothing lines up', () => {
        expect(snapGuides(box(0, 0, 50, 50), [box(300, 300, 50, 50)])).toEqual(
            [],
        )
    })

    it('marks equal gaps', () => {
        const targets = [box(0, 0, 50, 50), box(70, 0, 50, 50)]
        const guides = snapGuides(box(140, 0, 50, 50), targets)
        expect(guides).toContainEqual({
            kind: 'gap',
            axis: 'x',
            at: 25,
            from: 50,
            to: 70,
        })
        expect(guides).toContainEqual({
            kind: 'gap',
            axis: 'x',
            at: 25,
            from: 120,
            to: 140,
        })
    })

    it('marks the whole chain of equal gaps', () => {
        const targets = [
            box(0, 0, 100, 100),
            box(150, 0, 100, 100),
            box(300, 0, 100, 100),
        ]
        const gaps = snapGuides(box(450, 0, 100, 100), targets)
            .filter((g) => g.kind === 'gap')
            .map((g) => [g.from, g.to])
        expect(gaps).toEqual(
            expect.arrayContaining([
                [100, 150],
                [250, 300],
                [400, 450],
            ]),
        )
    })

    it('skips an equal gap next to another pair', () => {
        const targets = [
            box(0, 0, 50, 50),
            box(70, 0, 50, 50),
            box(300, 0, 50, 50),
        ]
        const guides = snapGuides(box(370, 0, 50, 50), targets)
        expect(guides.filter((g) => g.kind === 'gap')).toEqual([])
    })

    it('marks both sides when centered', () => {
        const targets = [box(0, 0, 50, 50), box(200, 0, 50, 50)]
        const guides = snapGuides(box(100, 0, 50, 50), targets)
        expect(guides).toContainEqual({
            kind: 'gap',
            axis: 'x',
            at: 25,
            from: 50,
            to: 100,
        })
        expect(guides).toContainEqual({
            kind: 'gap',
            axis: 'x',
            at: 25,
            from: 150,
            to: 200,
        })
    })
})

describe('center lines', () => {
    it('run between the centers', () => {
        const guides = snapGuides(box(0, 0, 40, 40), [box(-30, 100, 100, 40)])
        expect(guides).toContainEqual({
            kind: 'line',
            axis: 'x',
            at: 20,
            from: 20,
            to: 120,
        })
    })

    it('run from an edge to a center', () => {
        // the box's top lines up with the target's center
        expect(snapGuides(box(0, 0, 50, 50), [box(200, -20, 40, 40)])).toEqual([
            { kind: 'line', axis: 'y', at: 0, from: 0, to: 220 },
        ])
    })
})

describe('row gaps', () => {
    it('measures past a nested target', () => {
        // b sits inside a, the real gap is a to c
        const targets = [
            box(0, 0, 100, 50),
            box(10, 0, 10, 50),
            box(130, 0, 20, 50),
        ]
        expect(snapOffset(box(183, 0, 50, 50), targets, 6).dx).toBe(-3)
    })

    it('measures past a shape underneath', () => {
        const targets = [
            box(0, 0, 1000, 1000),
            box(100, 100, 50, 50),
            box(170, 100, 50, 50),
        ]
        expect(snapOffset(box(243, 100, 50, 50), targets, 6).dx).toBe(-3)
    })

    it('keeps the rows of a tall box apart', () => {
        const targets = [
            box(0, 0, 50, 50),
            box(70, 0, 50, 50),
            box(0, 250, 100, 50),
        ]
        expect(snapOffset(box(143, 0, 50, 300), targets, 6).dx).toBe(-3)
    })

    it('skips a neighbour outside the row', () => {
        // the low one sits between the other two, below the box's row
        const targets = [
            box(0, 0, 50, 50),
            box(100, 30, 50, 50),
            box(60, 60, 20, 50),
        ]
        expect(snapOffset(box(203, 0, 50, 50), targets, 6).dx).toBe(-3)
    })

    it('skips targets in different rows', () => {
        // the tall box overlaps both, but they don't overlap each other
        const targets = [box(0, 0, 50, 50), box(70, 250, 50, 50)]
        expect(snapOffset(box(143, 0, 50, 300), targets, 6).dx).toBeNull()
    })
})
