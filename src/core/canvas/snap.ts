import { shiftRect, type LTRBRect } from '../geometry/BoundingBox'

/** how close a widget has to be to snap, in screen pixels */
export const SNAP_DISTANCE = 6

// floats closer than this count as equal
const EPSILON = 1e-3

type Axis = {
    start: (r: LTRBRect) => number
    end: (r: LTRBRect) => number
    crossStart: (r: LTRBRect) => number
    crossEnd: (r: LTRBRect) => number
}

const X: Axis = {
    start: (r) => r.left,
    end: (r) => r.right,
    crossStart: (r) => r.top,
    crossEnd: (r) => r.bottom,
}

const Y: Axis = {
    start: (r) => r.top,
    end: (r) => r.bottom,
    crossStart: (r) => r.left,
    crossEnd: (r) => r.right,
}

const snapPoints = (r: LTRBRect, ax: Axis) => [
    ax.start(r),
    (ax.start(r) + ax.end(r)) / 2,
    ax.end(r),
]

// overlap on the other axis, so the two share a row
const crosses = (a: LTRBRect, b: LTRBRect, ax: Axis) =>
    ax.crossStart(a) < ax.crossEnd(b) && ax.crossEnd(a) > ax.crossStart(b)

// targets sharing a row with the box
const rowOf = (box: LTRBRect, targets: LTRBRect[], ax: Axis) =>
    targets.filter((t) => crosses(t, box, ax))

type Gap = { a: LTRBRect; b: LTRBRect; size: number }

// a target and the ones a gap can run back to from it, nearest first
type Back = { target: LTRBRect; neighbours: LTRBRect[] }

// merges [lo, hi] into sorted, disjoint spans
const cover = (spans: [number, number][], lo: number, hi: number) => {
    let i = 0
    while (i < spans.length && spans[i][1] < lo) i++

    let j = i
    for (; j < spans.length && spans[j][0] <= hi; j++) {
        lo = Math.min(lo, spans[j][0])
        hi = Math.max(hi, spans[j][1])
    }

    spans.splice(i, j - i, [lo, hi])
}

// which neighbour a gap runs back to depends on the box's row, so keep every
// one that is the nearest for some row: a farther one only counts where the
// nearer ones leave the target's side open
const backsOf = (targets: LTRBRect[], ax: Axis) => {
    const backs: Back[] = []
    const byStart = [...targets].sort((a, b) => ax.start(a) - ax.start(b))
    const byEnd = [...targets].sort((a, b) => ax.end(a) - ax.end(b))

    // how many end by the current target's start
    let endedCount = 0

    for (const target of byStart) {
        while (
            endedCount < byEnd.length &&
            ax.end(byEnd[endedCount]) <= ax.start(target)
        ) {
            endedCount++
        }

        const neighbours: LTRBRect[] = []
        // parts of the target's side the nearer neighbours already cover
        const covered: [number, number][] = []

        for (let i = endedCount - 1; i >= 0; i--) {
            const other = byEnd[i]
            if (other === target || !crosses(other, target, ax)) continue

            const from = Math.max(ax.crossStart(other), ax.crossStart(target))
            const to = Math.min(ax.crossEnd(other), ax.crossEnd(target))

            if (covered.some((span) => span[0] <= from && span[1] >= to))
                continue

            neighbours.push(other)

            cover(covered, from, to)

            // the side is all covered, nothing farther can be nearest
            const [coveredFrom, coveredTo] = covered[0]
            if (
                coveredFrom <= ax.crossStart(target) &&
                coveredTo >= ax.crossEnd(target)
            )
                break
        }

        if (neighbours.length) backs.push({ target, neighbours })
    }
    return backs
}

export type Gaps = { x: Back[]; y: Back[] }

/** gaps between `targets`, worth working out once per drag */
export const gapsBetween = (targets: LTRBRect[]): Gaps => ({
    x: backsOf(targets, X),
    y: backsOf(targets, Y),
})

// positive gaps on the box's row, each from a target back to its nearest
// neighbour there, so nested ones don't count
const rowGaps = (box: LTRBRect, backs: Back[], ax: Axis) => {
    const gaps: Gap[] = []

    for (const { target, neighbours } of backs) {
        if (!crosses(target, box, ax)) continue

        const a = neighbours.find((n) => crosses(n, box, ax))
        if (a && ax.start(target) > ax.end(a)) {
            gaps.push({ a, b: target, size: ax.start(target) - ax.end(a) })
        }
    }
    return gaps
}

// nearest row targets before and after the box, `slack` lets them overlap it
const neighboursOf = (
    box: LTRBRect,
    row: LTRBRect[],
    ax: Axis,
    slack: number,
) => {
    let before: LTRBRect | undefined
    let after: LTRBRect | undefined
    for (const t of row) {
        if (
            ax.end(t) <= ax.start(box) + slack &&
            (!before || ax.end(t) > ax.end(before))
        )
            before = t
        if (
            ax.start(t) >= ax.end(box) - slack &&
            (!after || ax.start(t) < ax.start(after))
        )
            after = t
    }
    return { before, after }
}

function snapAxis(
    box: LTRBRect,
    targets: LTRBRect[],
    backs: Back[],
    threshold: number,
    ax: Axis,
) {
    let best: number | null = null
    const consider = (offset: number) => {
        if (Math.abs(offset) > threshold) return
        // alignment goes first, so spacing has to be clearly closer to win
        if (best === null || Math.abs(offset) < Math.abs(best) - EPSILON)
            best = offset
    }

    const ownPoints = snapPoints(box, ax)
    for (const target of targets) {
        for (const targetPoint of snapPoints(target, ax))
            for (const ownPoint of ownPoints) consider(targetPoint - ownPoint)
    }

    // a gap only repeats on either side of its own pair
    for (const { a, b, size } of rowGaps(box, backs, ax)) {
        consider(ax.end(b) + size - ax.start(box))
        consider(ax.start(a) - size - ax.end(box))
    }

    const row = rowOf(box, targets, ax)
    const { before, after } = neighboursOf(box, row, ax, threshold)
    if (
        before &&
        after &&
        ax.start(after) - ax.end(before) > ax.end(box) - ax.start(box)
    ) {
        consider((ax.end(before) + ax.start(after)) / 2 - ownPoints[1])
    }

    return best
}

/**
 * the correction that snaps `box` to the edges, centers and gaps of
 * `targets`, per axis. null means that axis didn't snap
 */
export function snapOffset(
    box: LTRBRect,
    targets: LTRBRect[],
    threshold: number,
    gaps = gapsBetween(targets),
) {
    const dx = snapAxis(box, targets, gaps.x, threshold, X)
    const dy = snapAxis(box, targets, gaps.y, threshold, Y)

    // one axis can move the box out of the other's row, so check again
    return {
        dx: snapAxis(shiftRect(box, 0, dy ?? 0), targets, gaps.x, threshold, X),
        dy: snapAxis(shiftRect(box, dx ?? 0, 0), targets, gaps.y, threshold, Y),
    }
}

// axis 'x': a vertical line at x = at, running from..to on y
// gap 'x': a horizontal marker from..to on x, drawn at y = at
export type Guide = {
    kind: 'line' | 'gap'
    axis: 'x' | 'y'
    at: number
    from: number
    to: number
}

const near = (a: number, b: number) => Math.abs(a - b) <= EPSILON
const rounded = (v: number) => Math.round(v / EPSILON)

function guidesOnAxis(
    box: LTRBRect,
    targets: LTRBRect[],
    backs: Back[],
    ax: Axis,
    axis: 'x' | 'y',
) {
    // keyed by where it is drawn, so the same spot only goes in once
    const guides = new Map<string, Guide>()
    const add = (g: Guide) => {
        const key = [g.kind, ...[g.at, g.from, g.to].map(rounded)].join()
        if (!guides.has(key)) guides.set(key, g)
    }

    // a widget meets the line along its whole edge, or only at its center
    const reach = (r: LTRBRect, center: boolean) =>
        center
            ? [(ax.crossStart(r) + ax.crossEnd(r)) / 2]
            : [ax.crossStart(r), ax.crossEnd(r)]

    // draw lines
    snapPoints(box, ax).forEach((point, index) => {
        const isCenter = index === 1
        const hits = targets.filter((target) =>
            snapPoints(target, ax).some((targetPoint) =>
                near(targetPoint, point),
            ),
        )
        if (!hits.length) return

        const ends = [
            ...reach(box, isCenter),
            ...hits.flatMap((target) =>
                reach(
                    target,
                    !near(ax.start(target), point) &&
                        !near(ax.end(target), point),
                ),
            ),
        ]

        add({
            kind: 'line',
            axis,
            at: point,
            from: Math.min(...ends),
            to: Math.max(...ends),
        })
    })

    const gapGuide = (a: LTRBRect, b: LTRBRect): Guide => ({
        kind: 'gap',
        axis,
        at:
            (Math.max(ax.crossStart(a), ax.crossStart(b)) +
                Math.min(ax.crossEnd(a), ax.crossEnd(b))) /
            2,
        from: ax.end(a),
        to: ax.start(b),
    })

    // draw gaps
    const row = rowOf(box, targets, ax)
    const gaps = rowGaps(box, backs, ax)
    const { before, after } = neighboursOf(box, row, ax, EPSILON)
    const sides: [LTRBRect, LTRBRect, number][] = []

    if (before) sides.push([before, box, ax.start(box) - ax.end(before)])
    if (after) sides.push([box, after, ax.start(after) - ax.end(box)])

    const boxGaps = sides.filter(([, , size]) => size > EPSILON)

    if (boxGaps.length === 2 && near(boxGaps[0][2], boxGaps[1][2])) {
        boxGaps.forEach(([a, b]) => add(gapGuide(a, b)))
    }

    for (const [a, b, size] of boxGaps) {
        // equal gaps running on from the box, pair after pair
        const equal: Gap[] = []
        const walk = (from: LTRBRect, back: boolean) => {
            for (const gap of gaps) {
                if (!near(gap.size, size) || (back ? gap.b : gap.a) !== from)
                    continue
                equal.push(gap)
                walk(back ? gap.a : gap.b, back)
            }
        }
        walk(a, true)
        walk(b, false)

        if (!equal.length) continue

        add(gapGuide(a, b))
        equal.forEach((gap) => add(gapGuide(gap.a, gap.b)))
    }

    return [...guides.values()]
}

/** the guides to draw for `box` where it is now, in board units */
export function snapGuides(
    box: LTRBRect,
    targets: LTRBRect[],
    gaps = gapsBetween(targets),
): Guide[] {
    return [
        ...guidesOnAxis(box, targets, gaps.x, X, 'x'),
        ...guidesOnAxis(box, targets, gaps.y, Y, 'y'),
    ]
}
