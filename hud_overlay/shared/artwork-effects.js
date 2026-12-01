/* Opt-in gauge motion and artwork effects. No timers or animation loop. */
(function (root) {
    'use strict';

    function create(element, options) {
        var travel = options?.travel ?? 12;
        var maxBlur = options?.maxBlur ?? 0.75;
        var x = 0, y = 0, blur = 0;
        var appliedX = 0, appliedY = 0, appliedBlur = 0;
        var enabled = true, disposed = false;
        var color = null, glowIntensity = 1;

        function reset() {
            x = y = blur = appliedX = appliedY = appliedBlur = 0;
            element.style.transform = 'none';
            element.style.filter = 'none';
        }

        function sync(elements) {
            if (disposed) return;
            elements = elements || root._currentHudElements || {};
            enabled = elements.showMotionEffect !== false && elements.showGauge !== false;
            color = root._currentUseDefaultColors === false && /^#[0-9a-f]{6}$/i.test(root._currentCustomColor || '')
                ? root._currentCustomColor : null;
            var glow = root._currentGlowIntensity;
            glowIntensity = typeof glow === 'number' && Number.isFinite(glow) ? Math.max(0, Math.min(2, glow)) : 1;
            if (!enabled) reset();
        }

        function update(data) {
            if (disposed || !enabled) return;
            // VFD motion contract: canonical m/s², deadzone, clamp, smoothing,
            // and a write threshold. Keep the fixed layout/zoom on the parent.
            var ax = data.accel_x ?? data.AccelerationX;
            var ay = data.accel_y ?? data.AccelerationY;
            if (!Number.isFinite(ax)) ax = 0;
            if (!Number.isFinite(ay)) ay = 0;
            var gx = Math.max(-2.5, Math.min(2.5, -ax / 9.81));
            var gy = Math.max(-2.5, Math.min(2.5, ay / 9.81));
            if (Math.abs(gx) < 0.1) gx = 0;
            if (Math.abs(gy) < 0.1) gy = 0;
            var magnitude = Math.sqrt(gx * gx + gy * gy);
            var targetBlur = magnitude > 0.8 ? Math.min(maxBlur, (magnitude - 0.8) * 2) : 0;
            x += (gx * travel - x) * 0.2;
            y += (gy * travel - y) * 0.2;
            blur += (targetBlur - blur) * 0.2;
            if (Math.abs(x - appliedX) > 0.05 || Math.abs(y - appliedY) > 0.05) {
                element.style.transform = 'translate3d(' + x.toFixed(2) + 'px, ' + y.toFixed(2) + 'px, 0px)';
                appliedX = x; appliedY = y;
            }
            if (Math.abs(blur - appliedBlur) > 0.05) {
                element.style.filter = blur > 0.1 ? 'blur(' + blur.toFixed(2) + 'px)' : 'none';
                appliedBlur = blur;
            }
        }

        sync();
        return {
            sync: sync,
            update: update,
            reset: reset,
            accent: function (fallback) { return color || fallback; },
            glow: function (radius) { return radius * glowIntensity; },
            destroy: function () { disposed = true; reset(); }
        };
    }

    root.HUDArtworkEffects = { create: create };
})(globalThis);
