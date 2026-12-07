import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { DspFrame, StageMessage, StageState } from '../shared/types';
import { DEFAULT_STAGE_STATE } from '../shared/constants';
import { STARTER_SHADERS, getShadersByMood } from '../graphics/shaderCatalog';
import { CssVisualEngine } from '../graphics/cssVisualEngine';
import { WebGL2Compositor } from '../graphics/webgl2Compositor';
import {
  closeStageWindow,
  getCachedStageState,
  isTauri,
  listenBlackout,
  listenDspFrame,
  listenStageState,
  listenStageStatus,
  setStageFullscreenWindow,
  startWindowDragging,
  toggleStageFullscreenWindow,
  triggerBlackoutIpc
} from '../bridge/tauriBridge';

const HUD_IDLE_MS = 2200;

const ZERO_DSP: DspFrame = {
  time: 0, bpm: 120, beatPhase: 0, barPhase: 0, beatCount: 0,
  sub: 0, kick: 0, bass: 0, lowMid: 0, mid: 0, presence: 0, air: 0,
  energy: 0, beatPulse: 0, buildup: 0, dropImpulse: 0,
  suggestedMood: 'zen', confidence: 0
};

function Stage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const cveRootRef = useRef<HTMLDivElement>(null);
  const [hudVisible, setHudVisible] = useState(false);
  const [isFs, setIsFs] = useState(false);

  const isFsRef = useRef(false);
  const hudVisibleRef = useRef(false);
  const lastHudRevealMsRef = useRef(0);
  const hudTimerRef = useRef<number | null>(null);
  const hudHoverRef = useRef(false);
  const canvasDragOriginRef = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const localBlackoutToggleRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    isFsRef.current = isFs;
  }, [isFs]);

  useEffect(() => {
    hudVisibleRef.current = hudVisible;
  }, [hudVisible]);

  const clearHudTimer = useCallback(() => {
    if (hudTimerRef.current !== null) {
      window.clearTimeout(hudTimerRef.current);
      hudTimerRef.current = null;
    }
  }, []);

  const revealHud = useCallback(() => {
    const now = performance.now();
    // Avoid 240Hz clearTimeout/setTimeout churn during continuous pointermove over Stage
    if (hudVisibleRef.current && now - lastHudRevealMsRef.current < 250) {
      return;
    }
    lastHudRevealMsRef.current = now;
    if (!hudVisibleRef.current) {
      hudVisibleRef.current = true;
      setHudVisible(true);
    }
    clearHudTimer();
    if (!hudHoverRef.current) {
      hudTimerRef.current = window.setTimeout(() => {
        hudVisibleRef.current = false;
        setHudVisible(false);
        hudTimerRef.current = null;
      }, HUD_IDLE_MS);
    }
  }, [clearHudTimer]);

  const handleToggleFullscreen = useCallback(async () => {
    if (isTauri()) {
      const next = await toggleStageFullscreenWindow();
      setIsFs(next);
      return;
    }
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFs(false);
      } else {
        await document.documentElement.requestFullscreen();
        setIsFs(true);
      }
    } catch {
      /* ignore browser user-gesture block */
    }
  }, []);

  const handleExitFullscreen = useCallback(async () => {
    if (isTauri()) {
      const next = await setStageFullscreenWindow(false);
      setIsFs(next);
      return;
    }
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      /* ignore */
    }
    setIsFs(Boolean(document.fullscreenElement));
  }, []);

  const handleCloseStage = useCallback(() => {
    if (isTauri()) {
      void closeStageWindow();
    } else {
      window.close();
    }
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('js-ready');
    const canvas = canvasRef.current!;
    const initialShader = DEFAULT_STAGE_STATE.shaderId || ((getShadersByMood(DEFAULT_STAGE_STATE.mood)[0] ?? STARTER_SHADERS[0])?.id ?? '');
    let dsp: DspFrame = ZERO_DSP;
    let state: StageState = { ...DEFAULT_STAGE_STATE, shaderId: initialShader };
    let alive = true;
    let hasLiveState = false;
    let raf = 0;
    let resizeRaf = 0;

    localBlackoutToggleRef.current = () => {
      state = { ...state, blackout: !state.blackout };
    };

    let compositor: WebGL2Compositor | null = null;
    try {
      compositor = new WebGL2Compositor(canvas, {
        directOverlayCanvas: overlayCanvasRef.current
      });
    } catch (err) {
      console.error('[stage] WebGL2 init failed:', err);
      return;
    }
    const cve = cveRootRef.current ? new CssVisualEngine(cveRootRef.current) : null;

    const applyFit = () => {
      resizeRaf = 0;
      try {
        compositor?.resize();
      } catch (err) {
        console.warn('[stage] resize error ignored:', err);
      }
    };
    const scheduleFit = () => {
      if (resizeRaf === 0) {
        resizeRaf = requestAnimationFrame(applyFit);
      }
    };

    applyFit();
    window.addEventListener('resize', scheduleFit);

    const syncDomFs = () => {
      if (!isTauri()) {
        setIsFs(Boolean(document.fullscreenElement));
      }
      scheduleFit();
    };
    document.addEventListener('fullscreenchange', syncDomFs);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const hasModifier = e.ctrlKey || e.metaKey || e.altKey;
      if (e.key === 'F11' || (!hasModifier && (e.key === 'f' || e.key === 'F'))) {
        e.preventDefault();
        e.stopPropagation();
        void handleToggleFullscreen();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (isFsRef.current || Boolean(document.fullscreenElement)) {
          void handleExitFullscreen();
        } else {
          handleCloseStage();
        }
        return;
      }
      if (!hasModifier && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        if (isTauri()) {
          void triggerBlackoutIpc(null);
        } else {
          localBlackoutToggleRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    const onMsg = (m: StageMessage) => {
      if (!m) return;
      if (m.type === 'frame') dsp = m.dsp;
      else if (m.type === 'state') state = m.state;
      else if (m.type === 'blackout') state = { ...state, blackout: m.on };
    };

    const unlisteners: Array<() => void> = [];
    const registerUnlisten = (p: Promise<() => void>) => {
      p.then((fn) => {
        if (alive) unlisteners.push(fn);
        else fn();
      }).catch(() => undefined);
    };

    let bc: BroadcastChannel | null = null;
    if (isTauri()) {
      import('@tauri-apps/api/window')
        .then(({ getCurrentWindow }) => getCurrentWindow().isFullscreen())
        .then((fs) => {
          if (alive) setIsFs(fs);
        })
        .catch(() => undefined);

      getCachedStageState()
        .then((cached) => {
          if (alive && cached && !hasLiveState) {
            state = cached;
          }
        })
        .catch(() => undefined);

      registerUnlisten(listenDspFrame((nextDsp) => {
        dsp = nextDsp;
      }));
      registerUnlisten(listenStageState((nextState) => {
        hasLiveState = true;
        state = nextState;
      }));
      registerUnlisten(listenBlackout((on) => {
        state = { ...state, blackout: typeof on === 'boolean' ? on : !state.blackout };
      }));
      registerUnlisten(listenStageStatus((status) => {
        setIsFs(status.fullscreen);
        scheduleFit();
        window.setTimeout(() => {
          if (alive) scheduleFit();
        }, 100);
        window.setTimeout(() => {
          if (alive) scheduleFit();
        }, 280);
      }));
    } else {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autofs') === '1' && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => undefined);
      }

      bc = new BroadcastChannel('kagura-vj-stage');
      bc.onmessage = (e: MessageEvent<StageMessage>) => {
        const raw = e.data as { type?: string; fullscreen?: boolean } | null;
        if (raw?.type === 'toggle-fullscreen') {
          void handleToggleFullscreen();
          return;
        }
        if (raw?.type === 'set-fullscreen' && typeof raw.fullscreen === 'boolean') {
          void setStageFullscreenWindow(raw.fullscreen).then((next) => {
            if (alive) setIsFs(next);
          });
          return;
        }
        onMsg(e.data);
      };
    }

    const loop = () => {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      try {
        const now = performance.now();
        compositor?.update(dsp, state, now);
        if (compositor?.render()) {
          cve?.update(dsp, state, now, compositor.getCurrentSpeed());
        }
      } catch (err) {
        console.warn('[stage] frame error recovered:', err);
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      alive = false;
      clearHudTimer();
      cancelAnimationFrame(raf);
      if (resizeRaf !== 0) cancelAnimationFrame(resizeRaf);
      window.removeEventListener('resize', scheduleFit);
      document.removeEventListener('fullscreenchange', syncDomFs);
      window.removeEventListener('keydown', onKeyDown, true);
      while (unlisteners.length) {
        const fn = unlisteners.pop();
        try { fn?.(); } catch { /* ignore */ }
      }
      bc?.close();
      cve?.dispose();
      compositor?.dispose();
    };
  }, [clearHudTimer, handleCloseStage, handleExitFullscreen, handleToggleFullscreen]);

  return (
    <div
      className={hudVisible ? 'stage-root' : 'stage-root idle'}
      onPointerMove={revealHud}
    >
      <canvas
        ref={canvasRef}
        className="stage-canvas"
        aria-label="Kagura Stage WebGL2 output"
        onPointerDown={(e) => {
          if (e.button === 0 && !isFsRef.current && isTauri()) {
            canvasDragOriginRef.current = { x: e.clientX, y: e.clientY, active: true };
          }
        }}
        onPointerMove={(e) => {
          const orig = canvasDragOriginRef.current;
          if (!orig || !orig.active || isFsRef.current) return;
          if ((e.buttons & 1) === 0) {
            canvasDragOriginRef.current = null;
            return;
          }
          if (Math.hypot(e.clientX - orig.x, e.clientY - orig.y) >= 5) {
            canvasDragOriginRef.current = null;
            void startWindowDragging();
          }
        }}
        onPointerUp={() => {
          canvasDragOriginRef.current = null;
        }}
        onDoubleClick={() => {
          canvasDragOriginRef.current = null;
          void handleToggleFullscreen();
        }}
      />
      <canvas
        ref={overlayCanvasRef}
        className="stage-overlay-canvas"
        aria-hidden="true"
      />
      <div className="kagura-cve-root" ref={cveRootRef} aria-hidden="true" />
      <div
        className={hudVisible ? 'stage-hud vis' : 'stage-hud'}
        onPointerEnter={() => {
          hudHoverRef.current = true;
          clearHudTimer();
          setHudVisible(true);
        }}
        onPointerLeave={() => {
          hudHoverRef.current = false;
          revealHud();
        }}
      >
        <div
          className={isFs ? 'stage-drag fs' : 'stage-drag'}
          onPointerDown={(e) => {
            if (e.button === 0 && !isFs && isTauri()) {
              void startWindowDragging();
            }
          }}
          onDoubleClick={() => { void handleToggleFullscreen(); }}
        >
          <strong>Kagura Stage</strong>
          <span>Kéo thả sang màn khác · F11 / Double-click: Toàn màn hình · Esc: Thoát</span>
        </div>
        <button
          type="button"
          className="stage-btn"
          onClick={(e) => {
            e.stopPropagation();
            void handleToggleFullscreen();
          }}
        >
          {isFs ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M8 3v3a2 2 0 0 1-2 2H3" />
              <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
              <path d="M3 16h3a2 2 0 0 1 2 2v3" />
              <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 3h6v6" />
              <path d="M9 21H3v-6" />
              <path d="M21 3l-7 7" />
              <path d="M3 21l7-7" />
            </svg>
          )}
          <span>{isFs ? 'Window / Thu nhỏ' : 'Fullscreen / Toàn màn hình'}</span>
        </button>
        <button
          type="button"
          className="stage-btn danger"
          onClick={(e) => {
            e.stopPropagation();
            handleCloseStage();
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
          <span>Close / Đóng</span>
        </button>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Stage />);
