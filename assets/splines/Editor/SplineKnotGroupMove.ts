import { Mat4, Vec3 } from 'cc';
import type { SplineContainer } from '../Core/SplineContainer';
import type { SplineKnot } from '../Core/SplineKnot';
import { worldKnot } from './SplineContainerGizmos';

type Point = { x: number; y: number; z: number };

interface KnotStart {
    knot: SplineKnot;
    position: Vec3;
    preview: Vec3;
}

const MOVE_PROPERTY = 'editorGroupPosition';
let move: KnotGroupMove | null = null;
let committing = false;

function editor() {
    return (globalThis as any).Editor ?? (globalThis as any).window?.Editor;
}

function selectedGroup(spline: SplineContainer): SplineKnot[] {
    const ids = editor()?.Selection?.getSelected?.('node');
    if (!Array.isArray(ids) || ids.length < 2 || ids.length > 512) return [];
    const selected = new Set(ids);
    const knots = spline.knots.filter(knot => selected.has(knot.node.uuid) && knot.node.activeInHierarchy);
    if (knots.length !== ids.length) return [];
    return spline.reversed ? knots.reverse() : knots;
}

function samePosition(a: Point, b: Point): boolean {
    return a.x === b.x && a.y === b.y && a.z === b.z;
}

function finitePosition(p: Point): boolean {
    return Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
}

function planeNormal(dimension: number, matrix: Mat4): Vec3 | null {
    if (dimension === 0) return null;
    const x = new Vec3(matrix.m00, matrix.m01, matrix.m02);
    const other = dimension === 1
        ? new Vec3(matrix.m04, matrix.m05, matrix.m06)
        : new Vec3(matrix.m08, matrix.m09, matrix.m10);
    const normal = Vec3.cross(new Vec3(), x, other);
    const length = Math.hypot(normal.x, normal.y, normal.z);
    if (!Number.isFinite(length) || length === 0) throw new Error('The spline plane is degenerate.');
    return normal.set(normal.x / length, normal.y / length, normal.z / length);
}

class KnotGroupMove {
    readonly anchor: SplineKnot;
    readonly dimension: number;
    readonly starts: KnotStart[];
    readonly origin: Vec3;
    private readonly inverse: Mat4;
    private readonly normal: Vec3 | null;
    delta = new Vec3();

    constructor(readonly spline: SplineContainer, knots: SplineKnot[]) {
        this.anchor = knots[0];
        this.dimension = spline.dimension;
        this.starts = knots.map(knot => ({
            knot, position: knot.node.position.clone(), preview: knot.node.position.clone(),
        }));
        const world = spline.node.worldMatrix;
        this.origin = worldKnot(spline, this.anchor);
        this.inverse = Mat4.invert(new Mat4(), world);
        if (!this.inverse.m15 || !finitePosition(this.origin) ||
            this.starts.some(start => !finitePosition(start.position))) {
            throw new Error('The knot positions or spline world transform are invalid.');
        }
        this.normal = planeNormal(this.dimension, world);
    }

    private ownsPreview(start: KnotStart): boolean {
        const node = start.knot.node;
        return node.isValid && node.parent === this.spline.node && samePosition(node.position, start.preview);
    }

    isCurrent(): boolean {
        return this.spline.node.isValid && this.spline.dimension === this.dimension &&
            this.starts.every(start => start.knot.enabled && this.ownsPreview(start));
    }

    preview(target: Vec3): void {
        if (!finitePosition(target) || !this.isCurrent()) throw new Error('The knot group changed during the drag.');
        const worldDelta = Vec3.subtract(new Vec3(), target, this.origin);
        if (this.normal) {
            // Project in world space so a scaled or sheared hierarchy still uses
            // the shortest travel within the spline plane.
            const depth = Vec3.dot(worldDelta, this.normal);
            Vec3.subtract(worldDelta, worldDelta, Vec3.multiplyScalar(new Vec3(), this.normal, depth));
        }

        // Use only the linear part of the inverse for a displacement.
        const m = this.inverse;
        const { x, y, z } = worldDelta;
        const delta = new Vec3(
            m.m00 * x + m.m04 * y + m.m08 * z,
            m.m01 * x + m.m05 * y + m.m09 * z,
            m.m02 * x + m.m06 * y + m.m10 * z,
        );
        if (this.dimension === 1) delta.z = 0;
        if (this.dimension === 2) delta.y = 0;

        const positions = this.starts.map(start => Vec3.add(new Vec3(), start.position, delta));
        if (positions.some(p => !finitePosition(p))) throw new Error('The knot move produces invalid positions.');
        for (const [index, start] of this.starts.entries()) {
            start.preview = positions[index];
            if (!samePosition(start.knot.node.position, start.preview)) start.knot.node.setPosition(start.preview);
        }
        this.delta = delta;
        this.spline.refresh();
    }

    restore(): void {
        for (const start of this.starts) {
            if (this.ownsPreview(start) && !samePosition(start.preview, start.position)) {
                start.knot.node.setPosition(start.position);
            }
        }
        if (this.spline.node.isValid) this.spline.refresh();
    }
}

export function groupMoveHandles(knot: SplineKnot, spline: SplineContainer): any[] | null {
    const anchor = move ? move.anchor : selectedGroup(spline)[0];
    if (!anchor) return null;
    if (anchor !== knot || committing) return [];
    if (spline.dimension !== 0) {
        return [{ property: MOVE_PROPERTY, visual: 'point', plane: 'view', space: 'world', pickSize: 30 }];
    }
    return (globalThis as any).Gizmos3D?.move?.(MOVE_PROPERTY, { space: 'world' }) ?? [];
}

export function previewGroupMove(knot: SplineKnot, target: Vec3): void {
    if (move?.anchor === knot) move.preview(target);
}

export function cancelGroupMove(knot: SplineKnot): void {
    if (!move?.starts.some(start => start.knot === knot)) return;
    const session = move;
    move = null;
    session.restore();
}

export function changeGroupMove(knot: SplineKnot, spline: SplineContainer | null,
    property: string, phase: string): boolean {
    if (property !== MOVE_PROPERTY) return false;

    if (phase === 'begin' && spline && !move && !committing) {
        const knots = selectedGroup(spline);
        if (knots[0] === knot) move = new KnotGroupMove(spline, knots);
    } else if (phase === 'cancel') {
        cancelGroupMove(knot);
    } else if (phase === 'end' && move?.anchor === knot) {
        const session = move;
        move = null;
        const changed = session.starts.some(start => !samePosition(start.position, start.preview));
        const canCommit = changed && session.isCurrent();
        session.restore();
        if (canCommit) {
            const starts = session.starts.map(({ knot: member, position }) => ({
                uuid: member.node.uuid, position: { x: position.x, y: position.y, z: position.z },
            }));
            const { x, y, z } = session.delta;
            committing = true;
            // Let the Gizmos adapter finish the computed property's drag before
            // submitting the real Node.position changes to the Scene process.
            void Promise.resolve().then(async () => {
                const result = await editor().Message.request('cocos-splines', 'commit-knot-move',
                    session.spline.node.uuid, session.dimension, starts, { x, y, z });
                if (!result?.ok) throw new Error(result?.error ?? 'The knot move could not be saved.');
            }).catch(error => console.error('[Cocos Splines] Move selected knots:', error))
                .finally(() => { committing = false; });
        }
    }
    return true;
}
