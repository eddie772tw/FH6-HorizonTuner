import { describe, it, expect, beforeEach } from 'vitest';
import {
    getTempColor,
    fahrenheitToCelsius,
    celsiusToFahrenheit,
    radToDeg,
    clamp
} from '../../../hud_overlay/shared/telemetry-cards/utils.js';
import { getClusterHTML } from '../../../hud_overlay/shared/telemetry-cards/template.js';
import { createTelemetryCardsManager } from '../../../hud_overlay/shared/telemetry-cards/manager.js';
import {
    renderCompass,
    normalizeAngle,
    formatHeadingDigits,
    getNearestCardinal
} from '../../../hud_overlay/shared/telemetry-cards/compass.js';

// Simple lightweight DOM Mock for Node vitest environment
function setupDOMMock() {
    const elements: Record<string, any> = {};

    function createMockElement(tagName = 'div', id = '') {
        const customStyles: Record<string, string> = {};
        const classSet = new Set<string>();
        const el: any = {
            tagName,
            id,
            classList: {
                add: (...classes: string[]) => classes.forEach(cls => classSet.add(cls)),
                remove: (...classes: string[]) => classes.forEach(cls => classSet.delete(cls)),
                contains: (cls: string) => classSet.has(cls)
            },
            style: {
                setProperty: (prop: string, val: string) => { customStyles[prop] = val; },
                getPropertyValue: (prop: string) => customStyles[prop] || ''
            },
            textContent: '',
            clientWidth: 200,
            clientHeight: 200,
            width: 200,
            height: 200,
            children: [],
            innerHTML: '',
            getContext: () => ({
                clearRect: () => {},
                setTransform: () => {},
                fillRect: () => {},
                stroke: () => {},
                setLineDash: () => {},
                beginPath: () => {},
                moveTo: () => {},
                lineTo: () => {},
                closePath: () => {},
                arc: () => {},
                fill: () => {},
                fillText: () => {},
                measureText: () => ({ width: 10 }),
                save: () => {},
                restore: () => {},
                createLinearGradient: () => ({
                    addColorStop: () => {}
                })
            }),
            _parentElement: null,
            get parentElement() {
                return el._parentElement;
            },
            get firstChild() {
                return el.children[0] || null;
            },
            appendChild: (child: any) => {
                if (child.parentElement && child.parentElement.children) {
                    const oldIdx = child.parentElement.children.indexOf(child);
                    if (oldIdx !== -1) child.parentElement.children.splice(oldIdx, 1);
                }
                el.children.push(child);
                child._parentElement = el;
                if (child.id) elements[child.id] = child;
                return child;
            },
            insertBefore: (child: any, refChild: any) => {
                if (child.parentElement && child.parentElement.children) {
                    const oldIdx = child.parentElement.children.indexOf(child);
                    if (oldIdx !== -1) child.parentElement.children.splice(oldIdx, 1);
                }
                const idx = refChild ? el.children.indexOf(refChild) : -1;
                if (idx === -1) {
                    el.children.push(child);
                } else {
                    el.children.splice(idx, 0, child);
                }
                child._parentElement = el;
                if (child.id) elements[child.id] = child;
                return child;
            }
        };
        if (id) elements[id] = el;
        return el;
    }

    const mockDocument: any = {
        createElement: (tagName: string) => createMockElement(tagName),
        getElementById: (id: string) => {
            if (!elements[id]) {
                elements[id] = createMockElement('div', id);
            }
            return elements[id];
        },
        body: createMockElement('body', 'body')
    };

    (globalThis as any).document = mockDocument;
    (globalThis as any).performance = (globalThis as any).performance || { now: () => Date.now() };

    return { mockDocument, elements };
}

describe('HUD Telemetry Cards Utilities', () => {

    it('getTempColor correctly maps temperature thresholds to hex colors', () => {
        expect(getTempColor(150)).toBe('#0088ff');
        expect(getTempColor(180)).toBe('#00ff00');
        expect(getTempColor(230)).toBe('#ff0000');
    });

    it('unit conversions convert temperatures and angles accurately', () => {
        expect(fahrenheitToCelsius(32)).toBe(0);
        expect(fahrenheitToCelsius(212)).toBe(100);
        expect(celsiusToFahrenheit(0)).toBe(32);
        expect(celsiusToFahrenheit(100)).toBe(212);
        expect(radToDeg(Math.PI)).toBeCloseTo(180, 5);
        expect(radToDeg(Math.PI / 2)).toBeCloseTo(90, 5);
    });

    it('clamp correctly bounds numeric values', () => {
        expect(clamp(5, 0, 10)).toBe(5);
        expect(clamp(-5, 0, 10)).toBe(0);
        expect(clamp(15, 0, 10)).toBe(10);
    });

    it('getClusterHTML generates valid cluster layout container HTML string', () => {
        const html = getClusterHTML(1.0, 0.85);
        expect(html).toContain('tcClusterWrapper');
        expect(html).toContain('tcGRadarCircle');
        expect(html).toContain('tcCornerFL');
        expect(html).toContain('tcPedalWaveContainer');
        expect(html).toContain('tcPowerTorqueContainer');
    });
});

describe('TelemetryCardsManager Lifecycle & DOM Interaction', () => {
    let container: any;

    beforeEach(() => {
        const { mockDocument } = setupDOMMock();
        container = mockDocument.createElement('div');
    });

    it('init creates the cluster DOM structure', () => {
        const manager = createTelemetryCardsManager();
        manager.init(container);

        expect(manager.initialized).toBe(true);
        expect(container.innerHTML).toContain('tcClusterWrapper');
    });

    it('update parses telemetry data and updates DOM text nodes', () => {
        const manager = createTelemetryCardsManager();
        manager.init(container);

        const mockData = {
            accel_x: -19.62, // -2G lateral
            accel_z: 9.81,   // 1G longitudinal
            susp_fl: 0.75,
            susp_fr: 0.50,
            susp_rl: 0.40,
            susp_rr: 0.30,
            temp_fl: 180,
            slip_fl: 0.15,
            slip_angle_fl: 0.05,
            TireCombinedSlip: [-1.08],
            throttle: 0.8,
            brake: 0.2,
            rpm: 6500,
            power: 450,
            torque: 520,
            isMetric: true
        };

        manager.update(mockData, {
            telemetryScale: 1.0,
            telemetryOpacity: 0.9,
            elements: {
                showTeleAttitude: true,
                showTeleSuspension: true,
                showTeleTires: true,
                showTelePedals: true,
                showPowerTorque: true
            }
        });

        // LAT G: abs(-(-19.62)/9.81) = 2.00
        const latG = document.getElementById('tcLatG')?.textContent;
        expect(latG).toBe('2.00');

        // LON G: abs(9.81/9.81) = 1.00
        const lonG = document.getElementById('tcLonG')?.textContent;
        expect(lonG).toBe('1.00');

        expect(document.getElementById('tcTireCombinedFL')?.textContent).toBe('1.08');
        expect(document.getElementById('tcTireAngFL')?.textContent).toBe('0.05');

        // Suspension FL travel: 0.75
        const suspFL = document.getElementById('tcSuspTextFL')?.textContent;
        expect(suspFL).toBe('0.75');

        // Tire FL Temp: header text element is hidden in favor of canvas white line indicator
        const tireTempFL = document.getElementById('tcTireTempFL');
        expect(tireTempFL?.style.display).toBe('none');
    });

    it('buffer bounds are enforced under rapid updates', () => {
        const manager = createTelemetryCardsManager();
        manager.init(container);

        // Push 350 updates into manager (exceeding pedal limit of 300)
        for (let i = 0; i < 350; i++) {
            manager.update({
                throttle: (i % 100) / 100,
                brake: (i % 50) / 50,
                temp_fl: 180,
                susp_fl: 0.5
            });
        }

        expect(manager.pedalHist.length).toBeLessThanOrEqual(300);
        expect(manager.tireHist[0].length).toBeLessThanOrEqual(180);
        expect(manager.suspHist[0].length).toBeLessThanOrEqual(150);
    });

    it('elements visibility toggle hides corresponding DOM nodes', () => {
        const manager = createTelemetryCardsManager();
        manager.init(container);

        manager.update(null, {
            elements: {
                showTeleAttitude: false,
                showTeleSuspension: false,
                showTeleTires: false,
                showTelePedals: false,
                showPowerTorque: false
            }
        });

        const attitudeContainer = document.getElementById('tcCenterRadarContainer');
        const pedalContainer = document.getElementById('tcPedalWaveContainer');
        const powerContainer = document.getElementById('tcPowerTorqueContainer');

        expect(attitudeContainer?.style.display).toBe('none');
        expect(pedalContainer?.style.display).toBe('none');
        expect(powerContainer?.style.display).toBe('none');
    });

    it('tire slip radar and tire temp blocks display correctly when showTeleTires is false but sub-toggles are true', () => {
        const manager = createTelemetryCardsManager();
        manager.init(container);

        manager.update({}, {
            elements: {
                showTeleSuspension: true,
                showTeleTires: false,
                showTeleTiresSlip: true,
                showTeleTiresTemp: true
            }
        });

        const suspBlock = document.getElementById('tcSuspBlockFL');
        const slipBlock = document.getElementById('tcSlipBlockFL');
        const tempBlock = document.getElementById('tcTempBlockFL');

        expect(suspBlock?.style.display).toBe('flex');
        expect(slipBlock?.style.display).toBe('flex');
        expect(tempBlock?.style.display).toBe('flex');
    });

    it('corner cards utilize new 2-row layout structure with SLIP A/R header and horizontal TEMP chart', () => {
        const html = getClusterHTML(1.0, 1.0);

        // Check 2-row layout blocks for FL corner
        expect(html).toContain('id="tcCornerFL"');
        expect(html).toContain('id="tcSuspBlockFL"');
        expect(html).toContain('id="tcSlipBlockFL"');
        expect(html).toContain('id="tcTempBlockFL"');

        // Check SLIP block header contains A: and R: readouts
        expect(html).toContain('tcTireAngFL');
        expect(html).toContain('tcTireRatFL');

        // Check TEMP block contains horizontal labels COLD and HOT
        expect(html).toContain('COLD');
        expect(html).toContain('HOT');

        // Verify canvas width increases for expanded waveform & radar
        expect(html).toContain('id="tcSuspWaveFL" width="130"');
        expect(html).toContain('id="tcTireRadarFL" width="400"');
        expect(html).toContain('id="tcTireHistFL" width="800"');

        // Verify inner corner transform-origins
        expect(html).toMatch(/id="tcCornerFL"[^>]*transform-origin:\s*bottom right/);
        expect(html).toMatch(/id="tcCornerFR"[^>]*transform-origin:\s*bottom left/);
        expect(html).toMatch(/id="tcCornerRL"[^>]*transform-origin:\s*top right/);
        expect(html).toMatch(/id="tcCornerRR"[^>]*transform-origin:\s*top left/);
    });

    it('applies custom gauge primary color to pedal chart and power/torque chart borders', () => {
        const manager = createTelemetryCardsManager();
        manager.init(container);

        const customPrimary = '#ffaa00';
        manager.update({}, {
            useDefaultColors: false,
            customColor: customPrimary,
            elements: {
                showTelePedals: true,
                showPowerTorque: true
            }
        });

        const pedalContainer = document.getElementById('tcPedalWaveContainer');
        const ptContainer = document.getElementById('tcPowerTorqueContainer');

        expect(pedalContainer?.style.getPropertyValue('--card-primary')).toBe(customPrimary);
        expect(ptContainer?.style.getPropertyValue('--card-primary')).toBe(customPrimary);
    });

    it('telemetryCornerEdgeSnap toggles grid container class and edge scale origins', () => {
        const manager = createTelemetryCardsManager();
        manager.init(container);

        manager.update({}, {
            telemetryCornerEdgeSnap: true
        });

        const gridContainer = document.getElementById('tcGridContainer');
        expect(gridContainer?.classList.contains('tc-edge-snapped-corners')).toBe(true);

        const fl = document.getElementById('tcCornerFL');
        const fr = document.getElementById('tcCornerFR');
        const rl = document.getElementById('tcCornerRL');
        const rr = document.getElementById('tcCornerRR');

        expect(fl?.style.transformOrigin).toBe('bottom left');
        expect(fr?.style.transformOrigin).toBe('bottom right');
        expect(rl?.style.transformOrigin).toBe('top left');
        expect(rr?.style.transformOrigin).toBe('top right');
    });

    it('telemetrySideBySideCharts toggles container side-by-side, half-width classes, and container-level transform', () => {
        const manager = createTelemetryCardsManager();
        manager.init(container);

        manager.update({}, {
            telemetrySideBySideCharts: true,
            telemetryMergedChartsOffsetX: 50,
            telemetryMergedChartsScale: 1.2,
            telemetryMergedChartsPosition: 'bottom',
            elements: {
                showTelePedals: true,
                showPowerTorque: true
            }
        });

        const bottomContainer = document.getElementById('tcBottomEdgeContainer');
        const pedalContainer = document.getElementById('tcPedalWaveContainer');
        const ptContainer = document.getElementById('tcPowerTorqueContainer');

        expect(bottomContainer?.classList.contains('tc-side-by-side')).toBe(true);
        expect(bottomContainer?.style.transform).toBe('translateX(50px) scale(1.2)');
        expect(pedalContainer?.classList.contains('tc-half-width')).toBe(true);
        expect(pedalContainer?.style.transform).toBe('none');
        expect(ptContainer?.classList.contains('tc-half-width')).toBe(true);
        expect(ptContainer?.style.transform).toBe('none');
    });
    it('handles G-Force Radar alignment, 75% base scale reduction, and defensive offset bounds', () => {
        const manager = createTelemetryCardsManager();
        manager.init(container);

        const centerAnchor = document.getElementById('tcCenterAnchor');
        const wrapper = document.getElementById('tcClusterWrapper');

        // 1. Center alignment (default, scale=1.0, allowed negative and positive offsets)
        manager.update({}, {
            telemetryGRadarScale: 1.0,
            telemetryGRadarAlignment: 'center',
            telemetryGRadarOffsetX: -50,
            telemetryGRadarOffsetY: 30
        });

        expect(centerAnchor?.classList.contains('tc-align-center')).toBe(true);
        expect(wrapper?.style.getPropertyValue('--tc-gradar-scale')).toBe('1');
        expect(wrapper?.style.getPropertyValue('--tc-gradar-offset-x')).toBe('-50px');
        expect(wrapper?.style.getPropertyValue('--tc-gradar-offset-y')).toBe('30px');

        // 2. Left alignment (base scale drops to 75%, negative offset clamped to 0)
        manager.update({}, {
            telemetryGRadarScale: 1.0,
            telemetryGRadarAlignment: 'left',
            telemetryGRadarOffsetX: -80, // illegal negative offset for left edge
            telemetryGRadarOffsetY: -20
        });

        expect(centerAnchor?.classList.contains('tc-align-left')).toBe(true);
        expect(centerAnchor?.classList.contains('tc-align-center')).toBe(false);
        expect(wrapper?.style.getPropertyValue('--tc-gradar-scale')).toBe('0.75');
        expect(wrapper?.style.getPropertyValue('--tc-gradar-offset-x')).toBe('0px');
        expect(wrapper?.style.getPropertyValue('--tc-gradar-offset-y')).toBe('-20px');

        // 3. Left alignment with valid positive offset
        manager.update({}, {
            telemetryGRadarScale: 1.2,
            telemetryGRadarAlignment: 'left',
            telemetryGRadarOffsetX: 40,
            telemetryGRadarOffsetY: 10
        });
        expect(wrapper?.style.getPropertyValue('--tc-gradar-scale')).toBe((1.2 * 0.75).toString());
        expect(wrapper?.style.getPropertyValue('--tc-gradar-offset-x')).toBe('40px');

        // 4. Right alignment (base scale drops to 75%, positive offset clamped to 0)
        manager.update({}, {
            telemetryGRadarScale: 1.0,
            telemetryGRadarAlignment: 'right',
            telemetryGRadarOffsetX: 100, // illegal positive offset for right edge
            telemetryGRadarOffsetY: 15
        });

        expect(centerAnchor?.classList.contains('tc-align-right')).toBe(true);
        expect(centerAnchor?.classList.contains('tc-align-left')).toBe(false);
        expect(wrapper?.style.getPropertyValue('--tc-gradar-scale')).toBe('0.75');
        expect(wrapper?.style.getPropertyValue('--tc-gradar-offset-x')).toBe('0px');
        expect(wrapper?.style.getPropertyValue('--tc-gradar-offset-y')).toBe('15px');

        // 5. Right alignment with valid negative offset
        manager.update({}, {
            telemetryGRadarScale: 1.0,
            telemetryGRadarAlignment: 'right',
            telemetryGRadarOffsetX: -60,
            telemetryGRadarOffsetY: 0
        });
        expect(wrapper?.style.getPropertyValue('--tc-gradar-offset-x')).toBe('-60px');
    });

    it('compass HUD: getClusterHTML includes tcCompassContainer with 50vw width and borderless transparent style', () => {
        const html = getClusterHTML(1.0, 1.0);
        expect(html).toContain('id="tcCompassContainer"');
        expect(html).toContain('id="tcCompassCanvas"');
        expect(html).toContain('.tc-compass-container');
        expect(html).toContain('width: 50vw;');
        expect(html).toContain('background: transparent;');
        expect(html).toContain('border: none;');
        expect(html).toContain('filter: drop-shadow(');
    });

    it('compass HUD: heading math correctly normalizes angles, digits, and cardinal points', () => {
        expect(normalizeAngle(0)).toBe(0);
        expect(normalizeAngle(360)).toBe(0);
        expect(normalizeAngle(-90)).toBe(270);
        expect(normalizeAngle(450)).toBe(90);

        expect(formatHeadingDigits(0)).toBe('000');
        expect(formatHeadingDigits(5)).toBe('005');
        expect(formatHeadingDigits(45)).toBe('045');
        expect(formatHeadingDigits(359)).toBe('359');

        expect(getNearestCardinal(0)).toBe('N');
        expect(getNearestCardinal(44)).toBe('NE');
        expect(getNearestCardinal(45)).toBe('NE');
        expect(getNearestCardinal(90)).toBe('E');
        expect(getNearestCardinal(135)).toBe('SE');
        expect(getNearestCardinal(180)).toBe('S');
        expect(getNearestCardinal(225)).toBe('SW');
        expect(getNearestCardinal(270)).toBe('W');
        expect(getNearestCardinal(315)).toBe('NW');
        expect(getNearestCardinal(358)).toBe('N');
    });

    it('compass HUD: telemetryCompassPosition toggles placement between top and bottom edge containers', () => {
        const manager = createTelemetryCardsManager();
        manager.init(container);

        const topContainer = document.getElementById('tcTopEdgeContainer');
        const bottomContainer = document.getElementById('tcBottomEdgeContainer');
        const compassContainer = document.getElementById('tcCompassContainer');

        // Default position: top
        manager.update({}, {
            telemetryCompassPosition: 'top',
            elements: { showTeleCompass: true }
        });
        expect(compassContainer?.parentElement).toBe(topContainer);
        expect(compassContainer?.style.display).toBe('flex');

        // Switch to bottom
        manager.update({}, {
            telemetryCompassPosition: 'bottom',
            elements: { showTeleCompass: true }
        });
        expect(compassContainer?.parentElement).toBe(bottomContainer);

        // Toggle showTeleCompass to false
        manager.update({}, {
            elements: { showTeleCompass: false }
        });
        expect(compassContainer?.style.display).toBe('none');
    });

    it('compass HUD: renderCompass executes cleanly with different yaw angles without errors', () => {
        const canvas = document.createElement('canvas');
        canvas.width = 800;
        canvas.height = 52;

        // Yaw = 0 (North)
        expect(() => renderCompass(canvas, { Yaw: 0 }, { customColor: '#00f0ff' })).not.toThrow();

        // Yaw = PI/2 (East, 90 deg)
        expect(() => renderCompass(canvas, { Yaw: Math.PI / 2 }, {})).not.toThrow();

        // Yaw = PI (South, 180 deg)
        expect(() => renderCompass(canvas, { Yaw: Math.PI }, {})).not.toThrow();

        // Yaw = -PI/2 (West, 270 deg)
        expect(() => renderCompass(canvas, { Yaw: -Math.PI / 2 }, {})).not.toThrow();

        // Empty/null data
        expect(() => renderCompass(canvas, null, {})).not.toThrow();
    });
});
