// =============================================================================
// shared/hud-core.js
// Standardized Registration Engine and Lifecycle Controller for HUD Styles.
// =============================================================================

window.HUD_ANIM_CONFIG = {
    TOTAL_DURATION: 1500,
    FADE_MS: 150,
    SWEEP_UP_MS: 1000,
    HOLD_MS: 50,
    SWEEP_DN_MS: 1000
};

(function (window) {
    'use strict';

    var registry = {};
    var activeStyle = null;
    var cachedContainer = null;
    var currentFullConfig = {};
    var currentElements = {};
    var DEFAULT_GLOBAL_SCALE_FACTOR = 0.75;
    var TIRE_TEMPERATURE_FIELDS = ['temp_fl', 'temp_fr', 'temp_rl', 'temp_rr'];

    function readPositiveScale(value, fallback) {
        var parsed = Number(value);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    }

    function onMessage(event) {
        var payload = event.data;
        if (payload && typeof payload === 'object') HUDCore.handleMessage(payload.type, payload);
    }

    function disposeStyle() {
        var style = activeStyle;
        activeStyle = cachedContainer = null;
        window.removeEventListener('message', onMessage);
        window.removeEventListener('pagehide', onPageHide);
        if (style && style.onDestroy) style.onDestroy();
    }

    function onPageHide(event) {
        if (!event.persisted) disposeStyle();
    }

    var HUDCore = {
        // Coordinator frames retain the raw packet. Partial display-only updates may omit gear.
        gearLabel: function (data, previous) {
            var raw = data.sourceTelemetry;
            if (!raw && data.gear === undefined && data.Gear === undefined) return previous;
            var gear = raw ? raw.Gear : (data.gear !== undefined ? data.gear : data.Gear);
            if (gear === 'R' || gear === 'N') return gear;
            if (typeof gear === 'string' && /^(?:[0-9]|10|11)$/.test(gear)) gear = Number(gear);
            if (gear === 0) return 'R';
            if (gear === 11) return 'N';
            return Number.isInteger(gear) && gear >= 1 && gear <= 10 ? String(gear) : '—';
        },

        // The shared frame preserves Forza's raw Fahrenheit contract, including cold tires.
        getAverageTireTemperatureC: function (data) {
            if (!data) return null;
            var temperatures = data.tire_temp_f || data.TireTemp;
            var sum = 0;
            for (var i = 0; i < 4; i++) {
                var value = temperatures ? temperatures[i] : data[TIRE_TEMPERATURE_FIELDS[i]];
                if (typeof value !== 'number' || !Number.isFinite(value)) return null;
                sum += value;
            }
            return (sum * 0.25 - 32) * 5 / 9;
        },

        /**
         * Register a new HUD Style Definition into the Registry.
         * @param {string} id Unique identifier for the HUD style (e.g., 'simple', 'advanced')
         * @param {object} definition Style hooks and metadata:
         *   - containerId: string (e.g., 'simpleContainer')
         *   - scaleBaseline: number (default 1.0)
         *   - scaleConfigKey: string (default 'scale'; independent elements opt in)
         *   - scaleMultiplier: number (default 1.0)
         *   - globalScaleFactor: number (default 0.75)
         *   - onInit: function(payload)
         *   - onFrame: function(data, payload)
         *   - onElementsChange: function(elements)
         *   - onMedia: function(mediaSnapshot)
         *   - onDestroy: function()
         *   - onAnimate: function()
         *   - onScale: function(scale)
         */
        registerStyle: function (id, definition) {
            if (!id || typeof definition !== 'object') {
                console.error('[HUDCore] Invalid style registration:', id);
                return;
            }
            registry[id] = definition;
            console.log('[HUDCore] Registered HUD style:', id);
        },

        /**
         * Initialize and activate a registered HUD style for the current iframe window.
         * @param {string} id Unique identifier of the registered style
         * @param {object} options Override options
         */
        init: function (id, options) {
            options = options || {};
            var def = registry[id];
            if (!def) {
                console.error('[HUDCore] Style not registered in registry:', id);
                return;
            }

            activeStyle = Object.assign({}, def, options);
            // Optimization: Cache the container element during init to avoid expensive DOM lookups
            // in high-frequency message handlers (e.g., config, scale, or elements updates).
            cachedContainer = activeStyle.containerId ? document.getElementById(activeStyle.containerId) : null;

            // Bind Window Message Listener for Iframe Host Communication
            window.addEventListener('message', onMessage);
            window.addEventListener('pagehide', onPageHide);

            console.log('[HUDCore] Activated HUD style:', id);
        },

        /**
         * Standardized Message Dispatcher
         */
        handleMessage: function (type, payload) {
            if (!activeStyle) return;

            switch (type) {
                case 'config': {
                    if (payload.data) {
                        currentFullConfig = payload.data;
                        window._currentFullConfig = currentFullConfig;
                        if (payload.data.elements) {
                            currentElements = payload.data.elements;
                            window._currentHudElements = currentElements;

                            // Sync Motion Effect toggle with physics engine
                            if (currentElements.showMotionEffect !== undefined && window.setPhysicsEnabled) {
                                window.setPhysicsEnabled(currentElements.showMotionEffect !== false);
                            }
                        }

                        // Parse glow intensity & custom color settings
                        window._currentGlowIntensity = payload.data.glowIntensity !== undefined ? payload.data.glowIntensity : 1.0;
                        window._currentCustomColor = payload.data.customColor || '#00f0ff';
                        window._currentUseDefaultColors = payload.data.useDefaultColors !== false;

                        if (document.documentElement && typeof document.documentElement.style.setProperty === 'function') {
                            if (window._lastGlowIntensity !== window._currentGlowIntensity) {
                                document.documentElement.style.setProperty('--hud-glow-intensity', window._currentGlowIntensity);
                                window._lastGlowIntensity = window._currentGlowIntensity;
                            }
                            var customColorValue = window._currentUseDefaultColors ? 'var(--hud-default-color, #00f0ff)' : window._currentCustomColor;
                            if (window._lastCustomColorValue !== customColorValue) {
                                document.documentElement.style.setProperty('--hud-custom-color', customColorValue);
                                window._lastCustomColorValue = customColorValue;
                            }
                        }

                        // Keep the user setting, style calibration and shared
                        // viewport factor separate. Derived values from older
                        // configs (such as actualScale) are intentionally ignored
                        // so HUDCore remains the single scale authority.
                        var userScale = readPositiveScale(payload.data[activeStyle.scaleConfigKey || 'scale'], 1.0);
                        var baseline = readPositiveScale(activeStyle.scaleBaseline, 1.0);
                        var multiplier = readPositiveScale(activeStyle.scaleMultiplier, 1.0);
                        var globalScale = readPositiveScale(
                            activeStyle.globalScaleFactor,
                            DEFAULT_GLOBAL_SCALE_FACTOR
                        );
                        var finalScale = userScale * baseline * multiplier * globalScale;
                        window._currentHudScale = finalScale;

                        var container = cachedContainer || (activeStyle.containerId ? (cachedContainer = document.getElementById(activeStyle.containerId)) : null);
                        if (container) {
                            container.style.zoom = finalScale;
                        }

                        if (activeStyle.onScale) {
                            activeStyle.onScale(finalScale);
                        }

                        // Update shared Telemetry Cards
                        if (window.TelemetryCardsManager) {
                            window.TelemetryCardsManager.update(null, currentFullConfig);
                        }

                        if (activeStyle.onInit) {
                            activeStyle.onInit(currentFullConfig);
                        }
                    }
                    break;
                }

                case 'hud:elements': {
                    currentElements = payload || {};
                    if (!currentFullConfig) currentFullConfig = {};
                    currentFullConfig.elements = currentElements;
                    window._currentHudElements = currentElements;

                    // Sync Motion Effect toggle with physics engine
                    if (currentElements.showMotionEffect !== undefined && window.setPhysicsEnabled) {
                        window.setPhysicsEnabled(currentElements.showMotionEffect !== false);
                    }

                    // Standard Gauge Container Visibility
                    var container = cachedContainer || (activeStyle.containerId ? (cachedContainer = document.getElementById(activeStyle.containerId)) : null);
                    var wasGaugeHidden = container && container.style.display === 'none';
                    if (container) {
                        container.style.display = currentElements.showGauge === false ? 'none' : 'block';
                    }

                    if (activeStyle.onElementsChange) {
                        activeStyle.onElementsChange(currentElements);
                    }

                    // Config arrives before elements, so onScale may have run while
                    // hidden. Resize after the style has restored its layout/visibility.
                    if (wasGaugeHidden && container.style.display !== 'none' && activeStyle.onScale) {
                        activeStyle.onScale(readPositiveScale(window._currentHudScale, 1));
                    }

                    if (window.TelemetryCardsManager) {
                        window.TelemetryCardsManager.update(null, currentFullConfig);
                    }
                    break;
                }


                case 'hud:audio': {
                    if (activeStyle.onAudio) {
                        activeStyle.onAudio(payload.data || {});
                    }
                    break;
                }

                case 'hud:media': {
                    if (activeStyle.onMedia) {
                        activeStyle.onMedia(payload.data || {});
                    }
                    break;
                }

                case 'hud:frame': {
                    var data = payload.data || {};

                    // Always update shared Telemetry Cards regardless of sweep animation state
                    if (window.TelemetryCardsManager) {
                        window.TelemetryCardsManager.update(data, currentFullConfig || { elements: currentElements });
                    }

                    if (activeStyle.onFrame) {
                        activeStyle.onFrame(data, payload);
                    }
                    break;
                }

                case 'hud:init': {
                    if (activeStyle.onInit) {
                        activeStyle.onInit(payload);
                    }
                    if (activeStyle.onAnimate) {
                        activeStyle.onAnimate();
                    }
                    if (window.TelemetryCardsManager && window.TelemetryCardsManager.triggerClusterSweepAnimation) {
                        window.TelemetryCardsManager.triggerClusterSweepAnimation();
                    }
                    break;
                }

                case 'hud:animate': {
                    if (activeStyle.onAnimate) {
                        activeStyle.onAnimate();
                    }
                    if (window.TelemetryCardsManager && window.TelemetryCardsManager.triggerClusterSweepAnimation) {
                        window.TelemetryCardsManager.triggerClusterSweepAnimation();
                    }
                    break;
                }

                case 'hud:scale': {
                    if (window._currentHudScale) {
                        var container = cachedContainer || (activeStyle.containerId ? (cachedContainer = document.getElementById(activeStyle.containerId)) : null);
                        if (container) {
                            container.style.zoom = window._currentHudScale;
                        }
                    }
                    break;
                }

                case 'hud:reload': {
                    console.log('[HUDCore] Reloading HUD iframe window...');
                    window.location.reload();
                    break;
                }

                case 'hud:destroy': {
                    disposeStyle();
                    if (window.TelemetryCardsManager && window.TelemetryCardsManager.destroy) {
                        window.TelemetryCardsManager.destroy();
                    }
                    document.body.innerHTML = '';
                    break;
                }
            }
        },

        // Helper getters
        getRegistry: function () { return registry; },
        getActiveStyle: function () { return activeStyle; },
        getCurrentConfig: function () { return currentFullConfig; },
        getCurrentElements: function () { return currentElements; }
    };

    window.HUDCore = HUDCore;

})(window);
