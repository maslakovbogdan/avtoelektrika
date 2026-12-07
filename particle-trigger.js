// Each target glyph can contribute once, even if several morph paths point to it.
export function createParticleTrigger() {
    let remaining = new WeakSet();
    let touched = new WeakSet();
    let count = 0;
    let total = 0;
    let locked = true;

    function reset(target, waitForAssembly) {
        remaining = new WeakSet(target);
        touched = new WeakSet();
        count = 0;
        total = target.length;
        locked = waitForAssembly;
    }

    return {
        arm(target) { reset(target, false); },
        lock(target) { reset(target, true); },
        touch(particle) {
            if (!locked && remaining.delete(particle)) {
                touched.add(particle);
                count++;
            }
        },
        hasTouched(particle) { return touched.has(particle); },
        unlockIfSettled(settledCount) {
            if (!locked || !total || settledCount * 4 < total * 3) return false;
            locked = false;
            return true;
        },
        get locked() { return locked; },
        get ready() { return !locked && total > 0 && count * 3 >= total * 2; }
    };
}
