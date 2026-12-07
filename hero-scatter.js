const RETURN_RATE = 3.15;
const MAX_STROKES_PER_FRAME = 16;
const MOTION_QUERY = '(prefers-reduced-motion: reduce)';

// sled myshi v pikseljah
export function createHeroScatter(inputElement, requestFrame = () => {}, canInteract = () => true, { local = false, onTouch } = {}) {
    const reducedMotion = window.matchMedia(MOTION_QUERY);
    const inputTarget = local ? inputElement : window;
    const strokes = [];
    let previousPointer;
    let active = false;
    let disposed = false;

    function clearPointer() {
        previousPointer = undefined;
    }

    function clearStroke() {
        clearPointer();
        strokes.length = 0;
    }

    function onWindowExit(event) {
        if (!event.relatedTarget) clearPointer();
    }

    function onMotionChange() {
        clearStroke();
        requestFrame();
    }

    function onPointerMove(event) {
        if (!canInteract()) {
            clearStroke();
            return;
        }
        const touchDrag = event.pointerType === 'touch' && event.buttons !== 0;
        if (event.isPrimary === false || (!touchDrag && event.pointerType !== 'mouse' && event.pointerType !== 'pen')) {
            clearPointer();
            return;
        }

        const bounds = inputElement.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        if (local && (event.clientX < bounds.left ||
            event.clientX > bounds.left + bounds.width || event.clientY < bounds.top ||
            event.clientY > bounds.top + bounds.height)) {
            clearStroke();
            return;
        }
        const pointer = {
            x: event.clientX - bounds.left,
            y: event.clientY - bounds.top,
            time: event.timeStamp,
            id: event.pointerId,
            left: bounds.left,
            top: bounds.top
        };
        const last = previousPointer;
        previousPointer = pointer;
        const continuous = last && last.id === pointer.id &&
            Math.abs(last.left - pointer.left) <= 1 && Math.abs(last.top - pointer.top) <= 1;
        const start = continuous ? last : pointer;

        const dx = pointer.x - start.x;
        const dy = pointer.y - start.y;
        const length = Math.hypot(dx, dy);
        if (continuous && length < .001) return;

        const elapsed = Math.max(8, pointer.time - start.time);
        const speed = length * 1000 / elapsed;
        const radius = Math.max(55, Math.min(115, bounds.height * 0.145));
        if (!active && !strokes.length &&
            (Math.max(start.x, pointer.x) < -radius || Math.min(start.x, pointer.x) > bounds.width + radius ||
             Math.max(start.y, pointer.y) < -radius || Math.min(start.y, pointer.y) > bounds.height + radius)) return;
        if (strokes.length === MAX_STROKES_PER_FRAME) strokes.shift();
        strokes.push({
            x: start.x,
            y: start.y,
            dx,
            dy,
            length,
            radius,
            impulse: Math.min(8500, 340 + speed * 2.85) * Math.min(1, length / 10)
        });
        requestFrame();
    }

    function update(dt, particles) {
        if (disposed || (!active && !strokes.length)) return false;
        const reduced = reducedMotion.matches;
        const step = Math.min(Math.max(0, dt), 0.05);
        const decay = Math.exp(-RETURN_RATE * step);
        active = false;
        for (const particle of particles) {
            let vx = particle.scatterVX || 0;
            let vy = particle.scatterVY || 0;
            if (strokes.length) {
                const x = particle.x + particle.dx;
                const y = particle.y + particle.dy;
                let strongest = 0;
                let pushX = 0;
                let pushY = 0;
                let touched = false;

                // govno1
                for (const stroke of strokes) {
                    if (x < Math.min(stroke.x, stroke.x + stroke.dx) - stroke.radius ||
                        x > Math.max(stroke.x, stroke.x + stroke.dx) + stroke.radius ||
                        y < Math.min(stroke.y, stroke.y + stroke.dy) - stroke.radius ||
                        y > Math.max(stroke.y, stroke.y + stroke.dy) + stroke.radius) continue;

                    const along = stroke.length ? ((x - stroke.x) * stroke.dx + (y - stroke.y) * stroke.dy) / (stroke.length * stroke.length) : 0;
                    const closest = Math.max(0, Math.min(1, along));
                    const distanceX = x - stroke.x - closest * stroke.dx;
                    const distanceY = y - stroke.y - closest * stroke.dy;
                    const distanceSquared = distanceX * distanceX + distanceY * distanceY;
                    if (distanceSquared >= stroke.radius * stroke.radius) continue;

                    touched = true;
                    if (reduced || !stroke.length) continue;
                    const distance = Math.sqrt(distanceSquared);
                    const falloff = 1 - distance / stroke.radius;
                    const strength = stroke.impulse * falloff * falloff;
                    if (strength <= strongest) continue;

                    const variation = 0.76 + 0.45 * ((Math.abs(particle.x * 17.13 + particle.y * 13.79)) % 1);
                    const radialScale = 1 / Math.max(distance, stroke.radius * 0.19);
                    strongest = strength;
                    pushX = strength * variation * (stroke.dx / stroke.length * 0.84 + distanceX * radialScale * 0.48);
                    pushY = strength * variation * (stroke.dy / stroke.length * 0.84 + distanceY * radialScale * 0.48);
                }

                if (touched) onTouch?.(particle);
                const pushSquared = pushX * pushX + pushY * pushY;
                if (pushSquared > 0) {
                    const remaining = Math.max(0, 1 - (vx * pushX + vy * pushY) / pushSquared);
                    vx += pushX * remaining;
                    vy += pushY * remaining;
                }
            }

            if (reduced) {
                particle.dx = particle.dy = particle.scatterVX = particle.scatterVY = 0;
                continue;
            }
            if (!vx && !vy && !particle.dx && !particle.dy) continue;

            const springX = vx + RETURN_RATE * particle.dx;
            const springY = vy + RETURN_RATE * particle.dy;
            const dx = (particle.dx + springX * step) * decay;
            const dy = (particle.dy + springY * step) * decay;
            vx = (vx - springX * RETURN_RATE * step) * decay;
            vy = (vy - springY * RETURN_RATE * step) * decay;

            const moving = Math.abs(dx) + Math.abs(dy) > 0.18 || Math.abs(vx) + Math.abs(vy) > 1.5;
            particle.dx = moving ? dx : 0;
            particle.dy = moving ? dy : 0;
            particle.scatterVX = moving ? vx : 0;
            particle.scatterVY = moving ? vy : 0;
            active ||= moving;
        }

        strokes.length = 0;
        return active;
    }

    function onDown(event) {
        clearPointer();
        onPointerMove(event);
    }
    function onUp(event) {
        if (event.pointerType === 'touch') clearPointer();
    }
    inputTarget.addEventListener('pointerdown', onDown, { passive: true });
    inputTarget.addEventListener('pointerup', onUp);
    if (local) inputTarget.addEventListener('pointerleave', clearPointer);
    inputTarget.addEventListener('pointermove', onPointerMove, { passive: true, capture: true });
    if (!local) window.addEventListener('pointerout', onWindowExit);
    inputTarget.addEventListener('pointercancel', local ? clearStroke : clearPointer);
    window.addEventListener('blur', clearStroke);
    window.addEventListener('scroll', clearStroke, { passive: true, capture: true });
    reducedMotion.addEventListener('change', onMotionChange);

    return {
        update,
        resetInput: clearStroke,
        dispose() {
            disposed = true;
            clearPointer();
            strokes.length = 0;
            inputTarget.removeEventListener('pointerdown', onDown);
            inputTarget.removeEventListener('pointerup', onUp);
            if (local) inputTarget.removeEventListener('pointerleave', clearPointer);
            inputTarget.removeEventListener('pointermove', onPointerMove, true);
            window.removeEventListener('pointerout', onWindowExit);
            inputTarget.removeEventListener('pointercancel', local ? clearStroke : clearPointer);
            window.removeEventListener('blur', clearStroke);
            window.removeEventListener('scroll', clearStroke, true);
            reducedMotion.removeEventListener('change', onMotionChange);
        }
    };
}
