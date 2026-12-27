// ============================================================================
// SINGLETON WEB AUDIO FEEDBACK (Prevents Chromium AudioContext exhaustion)
// ============================================================================

let sharedAudioCtx = null;

export function getAudioContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
        sharedAudioCtx = new AudioCtx();
    }
    return sharedAudioCtx;
}

function schedulePulse(ctx, { type, startFreq, endFreq, startAt, duration, gainPeak }) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startAt);
    if (endFreq !== undefined) {
        osc.frequency.setValueAtTime(endFreq, startAt + duration * 0.42);
    }
    gain.gain.setValueAtTime(gainPeak, startAt);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + Math.max(0.01, duration - 0.01));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
        try {
            osc.disconnect();
            gain.disconnect();
        } catch {
            // Already disconnected
        }
    };
    osc.start(startAt);
    osc.stop(startAt + duration);
}

export function playAudioTone(type, enabled) {
    if (!enabled) return;
    try {
        const ctx = getAudioContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }
        const now = ctx.currentTime;
        if (type === 'ok') {
            schedulePulse(ctx, {
                type: 'sine',
                startFreq: 1046,
                startAt: now,
                duration: 0.12,
                gainPeak: 0.06,
            });
        } else if (type === 'unknown') {
            schedulePulse(ctx, {
                type: 'triangle',
                startFreq: 360,
                endFreq: 520,
                startAt: now,
                duration: 0.21,
                gainPeak: 0.07,
            });
        } else if (type === 'warn') {
            schedulePulse(ctx, {
                type: 'sawtooth',
                startFreq: 420,
                endFreq: 300,
                startAt: now,
                duration: 0.27,
                gainPeak: 0.06,
            });
        } else if (type === 'expired') {
            // Urgent 3-pulse alternating alarm (~0.55s) for expired boxes
            schedulePulse(ctx, {
                type: 'square',
                startFreq: 880,
                startAt: now,
                duration: 0.14,
                gainPeak: 0.16,
            });
            schedulePulse(ctx, {
                type: 'square',
                startFreq: 620,
                startAt: now + 0.19,
                duration: 0.14,
                gainPeak: 0.16,
            });
            schedulePulse(ctx, {
                type: 'square',
                startFreq: 880,
                startAt: now + 0.38,
                duration: 0.16,
                gainPeak: 0.16,
            });
        }
    } catch {
        // Ignore audio errors (e.g., headless/Node environments)
    }
}
