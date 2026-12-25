/**
 * Angband3D Device & Responsive Profile Engine
 * Dynamically detects device tier (desktop, tablet, phone), orientation, and touch capabilities.
 * Manages responsive classes on <html>, safe area metrics, and haptic feedback.
 */

class DeviceProfile {
    static BREAKPOINT_TABLET = 1024;
    static BREAKPOINT_PHONE = 600;

    static _listeners = new Set();
    static _currentTier = 'desktop';
    static _isPortrait = false;
    static _hasTouch = false;
    static _resizeRaf = null;
    static _gpuProfile = null;
    static _isHandheld = false;

    static getHandheldOverride() {
        try {
            if (typeof localStorage !== 'undefined') {
                const v = localStorage.getItem('yasd_handheld_mode');
                if (v === 'on' || v === 'off' || v === 'auto') return v;
            }
        } catch (_) {}
        return 'auto';
    }

    static setHandheldOverride(mode) {
        const next = (mode === 'on' || mode === 'off' || mode === 'auto') ? mode : 'auto';
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem('yasd_handheld_mode', next);
            }
        } catch (_) {}
        return this.update();
    }

    static detectGpuProfile(glOrCanvasOrString) {
        let userOverrideTier = null;
        try {
            if (typeof localStorage !== 'undefined') userOverrideTier = localStorage.getItem('yasd_gpu_override') || null;
        } catch (_) {}
        if (typeof window !== 'undefined' && window.Dungeon3DLightmap && window.Dungeon3DLightmap.HardwareGpuProfile) {
            this._gpuProfile = window.Dungeon3DLightmap.HardwareGpuProfile.detect(glOrCanvasOrString, userOverrideTier);
        } else {
            let rendererName = typeof glOrCanvasOrString === 'string' ? glOrCanvasOrString : 'Unknown WebGL Renderer';
            try {
                if (!glOrCanvasOrString && typeof document !== 'undefined') {
                    const c = document.createElement('canvas');
                    const gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
                    if (gl) {
                        const dbg = gl.getExtension && gl.getExtension('WEBGL_debug_renderer_info');
                        rendererName = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || rendererName);
                    }
                }
            } catch (_) {}
            const isIntegrated = /(Intel\(R\)\s*(UHD|HD)\s*Graphics|Intel\s*(UHD|HD)\s*Graphics|Radeon\(TM\)\s*Vega|Mali-|Adreno|PowerVR|SwiftShader|Basic\s*Render)/i.test(rendererName);
            this._gpuProfile = isIntegrated
                ? { gpuTier: 'integrated', rendererName, dprCap: 1.0, antialias: false, farDistance: 115, fogDensity: 0.014, maxPointLights: 1, enableFillLight: false, proceduralTexSize: 512, anisotropy: 2, fullPbrMaps: true, nameplatePoolCap: 64, _fromFallback: true }
                : { gpuTier: 'discrete', rendererName, dprCap: 2.0, antialias: true, farDistance: 135, fogDensity: 0.009, maxPointLights: 2, enableFillLight: true, proceduralTexSize: 512, anisotropy: 12, fullPbrMaps: true, nameplatePoolCap: 96, _fromFallback: true };
        }
        try {
            if (typeof document !== 'undefined' && document.documentElement) {
                document.documentElement.classList.remove('gpu-integrated', 'gpu-discrete');
                document.documentElement.classList.add(`gpu-${this._gpuProfile.gpuTier}`);
            }
        } catch (_) {}
        return this._gpuProfile;
    }

    static getRenderBudget(glOrCanvasOrString) {
        const tier = this.getTier();
        const canUpgradeFallback = Boolean(
            this._gpuProfile && this._gpuProfile._fromFallback &&
            typeof window !== 'undefined' && window.Dungeon3DLightmap && window.Dungeon3DLightmap.HardwareGpuProfile
        );
        const gpu = (glOrCanvasOrString || !this._gpuProfile || canUpgradeFallback)
            ? this.detectGpuProfile(glOrCanvasOrString)
            : this._gpuProfile;
        if (tier === 'phone') {
            return {
                tier,
                gpuTier: gpu.gpuTier,
                rendererName: gpu.rendererName,
                dprCap: 1.25,
                antialias: false,
                farDistance: 95,
                fogDensity: 0.016,
                maxPointLights: 1,
                enableFillLight: false,
                proceduralTexSize: 256,
                anisotropy: 4,
                preferLambert: true,
                fullPbrMaps: false,
                nameplatePoolCap: 64
            };
        }
        return {
            tier,
            gpuTier: gpu.gpuTier,
            rendererName: gpu.rendererName,
            dprCap: tier === 'tablet' ? Math.min(1.5, gpu.dprCap || 1.5) : (gpu.dprCap || 1.5),
            antialias: gpu.antialias === true,
            farDistance: Math.max(115, gpu.farDistance || 120),
            fogDensity: tier === 'tablet' ? 0.012 : (gpu.fogDensity || 0.010),
            maxPointLights: gpu.maxPointLights || 2,
            enableFillLight: Boolean(gpu.enableFillLight),
            proceduralTexSize: gpu.proceduralTexSize || 512,
            anisotropy: gpu.anisotropy || 2,
            preferLambert: Boolean(gpu.preferLambert),
            fullPbrMaps: gpu.fullPbrMaps !== false,
            nameplatePoolCap: gpu.nameplatePoolCap || 96
        };
    }

    /**
     * Pure-Web Universal Viewport & Orientation Matrix (`getViewportLayoutMatrix`).
     * Classifies any browser client into one of 6 ergonomic layout states so the Sovereign Web UI
     * scales across desktop ultrawides, laptops, tablets, foldables, and phones in portrait or landscape.
     */
    static getViewportLayoutMatrix(width, height, hasTouch) {
        const w = Number(width != null ? width : (typeof window !== 'undefined' ? window.innerWidth : 1280)) || 1280;
        const h = Number(height != null ? height : (typeof window !== 'undefined' ? window.innerHeight : 720)) || 720;
        const touch = Boolean(hasTouch != null ? hasTouch : this._hasTouch);
        const isPortrait = h > w;
        const minDim = Math.min(w, h);

        let layoutId = 'desktop-standard';
        let grimoirePlacement = 'center-overlay';
        let viewportSplitRatio = 1.0;
        let minTouchTargetPx = touch ? 44 : 32;

        if (minDim < this.BREAKPOINT_PHONE) {
            if (isPortrait) {
                layoutId = 'phone-portrait';
                grimoirePlacement = 'bottom-sheet';
                viewportSplitRatio = 0.52;
            } else {
                layoutId = 'phone-landscape';
                grimoirePlacement = 'compact-drawer';
                viewportSplitRatio = 0.65;
            }
            minTouchTargetPx = 44;
        } else if (w < this.BREAKPOINT_TABLET || (touch && w < 1366)) {
            if (isPortrait) {
                layoutId = 'tablet-portrait';
                grimoirePlacement = 'bottom-dock';
                viewportSplitRatio = 0.58;
            } else {
                layoutId = 'tablet-landscape';
                grimoirePlacement = 'side-dock';
                viewportSplitRatio = 0.68;
            }
            minTouchTargetPx = 44;
        } else if (w >= 1600 && !isPortrait) {
            layoutId = 'desktop-ultrawide';
            grimoirePlacement = 'three-pane-sanctum';
            viewportSplitRatio = 0.75;
        }

        return {
            layoutId,
            width: w,
            height: h,
            isPortrait,
            isLandscape: !isPortrait,
            hasTouch: touch,
            grimoirePlacement,
            viewportSplitRatio,
            minTouchTargetPx,
            usesDynamicViewportHeight: true,
            respectsSafeAreaInsets: true
        };
    }

    static init() {
        this._hasTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.matchMedia('(pointer: coarse)').matches;
        this.detectGpuProfile();
        this.update();

        window.addEventListener('resize', () => this._onResize(), { passive: true });
        window.addEventListener('orientationchange', () => this._onResize(), { passive: true });

        // Listen for pointer change (e.g. tablet docking/undocking keyboard or switching modes)
        try {
            const pointerQuery = window.matchMedia('(pointer: coarse)');
            if (pointerQuery && pointerQuery.addEventListener) {
                pointerQuery.addEventListener('change', (e) => {
                    this._hasTouch = e.matches || ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
                    this.update();
                });
            }
        } catch (_) {}
    }

    static getTier() {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const minDim = Math.min(w, h);
        const isCoarse = window.matchMedia('(pointer: coarse)').matches;
        const fineHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
        const touchNoMouse = (('ontouchstart' in window) || (navigator.maxTouchPoints > 0)) && !fineHover;

        // Phones: short dimension < 600px AND primary coarse touch or mobile touch environment
        if (minDim < this.BREAKPOINT_PHONE && (isCoarse || touchNoMouse)) {
            return 'phone';
        }

        // Large desktop or fine-hover mouse browser (even when resized narrow/short)
        if (w >= this.BREAKPOINT_TABLET || (fineHover && !isCoarse)) {
            // Very large touch devices (e.g. iPad Pro 12.9" in landscape without mouse)
            if (isCoarse && w < 1366) return 'tablet';
            return 'desktop';
        }

        // Tablets: 600px <= minDim < 1024px (coarse / touch-first)
        return 'tablet';
    }

    static isHandheld() {
        const ov = this.getHandheldOverride();
        if (ov === 'on') return true;
        if (ov === 'off') return false;
        return this.getTier() === 'phone';
    }

    static isPortrait() {
        return window.innerHeight > window.innerWidth;
    }

    static hasTouch() {
        return this._hasTouch;
    }

    static update() {
        const prevTier = this._currentTier;
        const prevPortrait = this._isPortrait;
        const prevHandheld = this._isHandheld;

        this._currentTier = this.getTier();
        this._isPortrait = this.isPortrait();
        this._isHandheld = this.isHandheld();

        // Update <html> root classes for seamless CSS targeting & zero-desktop-impact firewall
        const root = document.documentElement;
        root.classList.remove('device-desktop', 'device-tablet', 'device-phone', 'is-portrait', 'is-landscape', 'has-touch');

        root.classList.add(`device-${this._currentTier}`);
        root.classList.add(this._isPortrait ? 'is-portrait' : 'is-landscape');
        if (this._hasTouch) root.classList.add('has-touch');
        root.classList.toggle('yasd-handheld', this._isHandheld);

        const state = {
            tier: this._currentTier,
            isPortrait: this._isPortrait,
            hasTouch: this._hasTouch,
            isHandheld: this._isHandheld,
            width: window.innerWidth,
            height: window.innerHeight
        };

        if (prevTier !== this._currentTier || prevPortrait !== this._isPortrait || prevHandheld !== this._isHandheld) {
            for (const fn of this._listeners) {
                try {
                    fn(state);
                } catch (err) {
                    console.error('[DeviceProfile] Error in listener:', err);
                }
            }
        }

        return state;
    }

    static _onResize() {
        if (this._resizeRaf) cancelAnimationFrame(this._resizeRaf);
        this._resizeRaf = requestAnimationFrame(() => {
            this.update();
            this._resizeRaf = null;
        });
    }

    static addListener(fn) {
        if (typeof fn === 'function') {
            this._listeners.add(fn);
            // Immediately execute with current state
            fn({
                tier: this._currentTier,
                isPortrait: this._isPortrait,
                hasTouch: this._hasTouch,
                isHandheld: this._isHandheld,
                width: window.innerWidth,
                height: window.innerHeight
            });
        }
    }

    static removeListener(fn) {
        this._listeners.delete(fn);
    }

    /**
     * Named haptic feedback profiles
     */
    static triggerHaptic(type = 'light') {
        const patterns = {
            light: 10,
            medium: 18,
            heavy: [25, 30, 25],
            warning: [30, 40, 30]
        };
        this.vibrate(patterns[type] || 12);
    }

    /**
     * Tactile micro-haptic pulse for button presses and combat impacts.
     * Safely ignored on devices without vibration motors.
     */
    static vibrate(pattern = 12) {
        try {
            if (this._hasTouch && typeof navigator.vibrate === 'function' && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) {
                navigator.vibrate(pattern);
            }
        } catch (_) {}
    }
}

// Auto-initialize on load
DeviceProfile.init();
window.DeviceProfile = DeviceProfile;
