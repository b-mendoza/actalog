import type { FeatureFlagsCallback } from "posthog-js";
import posthog from "posthog-js";
import { useEffect, useRef, useState } from "react";

import type { LandingEventProperties } from "#/domains/landing/landing-analytics.mod";
import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";

type HeroVariant =
  LandingEventProperties["hero_graphic_exposed"]["$feature/landing-hero-graphic-v1"];
type HeroArtState = HeroVariant | "fallback" | "pending";
type SettledArt = HeroVariant | "fallback";
type LayerId = "steering" | "undo" | "validation";
type LayerState = readonly [LayerId | null, LayerId | null, LayerId | null];

const HERO_FLAG = "landing-hero-graphic-v1";
const HERO_FLAG_OPTIONS = { fresh: true, send_event: false } as const;
const ASSIGNMENT_DEADLINE_MS = 1200;
const INK = "currentColor";
const GRID = "#landing-grid";
const FACE = "#landing-layers-face";
const LIP = "#landing-layers-lip";
const MESH = "url(#landing-layers-mesh)";
const EDGES = "#landing-layers-edges";
const IDLE_STATE: LayerState = [null, null, null];

const DOT_PAT = { height: "16", patternUnits: "userSpaceOnUse", width: "16" };
const MESH_PAT = { height: "20", patternUnits: "userSpaceOnUse", width: "40" };
const MESH_LINE = { fill: "none", opacity: "0.39", stroke: INK };

const D = {
  arrows: "m253 106 5 6 5-6m-10 99 5 6 5-6m-10 123 5 6 5-6m-10 149 5 6 5-6",
  cGuides:
    "M148 110v220M372 110v220M260 0v355M28 214h464M50 170v97M470 170v97M274 170v97M246 170v97",
  cMesh:
    "M20 62 500 302M20 302 500 62M20 174 410 369M110 369 500 174M20 242 470 17M50 17 500 242M20 123 498 362M22 362 500 123",
  cTicks:
    "M54 65h12m-6-6v12m394-6h12m-6-6v12M54 310h12m-6-6v12m394-6h12m-6-6v12",
  cube: "M-24-12 0-24 24-12V13L0 25-24 13Z",
  lGuides: "M78 123V419M438 123V419M258 6V500M29 266H463M258 61v230",
  lRays:
    "M4 24 466 255M4 139 466 370M4 254 466 485M4 508 466 277M4 393 466 162M4 278 466 47M4 114 466 345M4 418 466 187",
  lVert: "M78 152V381M438 152V381M258 241V471",
  steer: "M-62 0 0-31 62 0 0 31Z",
  undo: "M-15-5V2h11M-15 2c1-11 30-11 30-1 0 5-10 8-18 7",
  valid:
    "M-160 0-140 10M-160 0l20-10M160 0l-20-10M160 0l-20 10M-20-70 0-80 20-70M-20 70 0 80 20 70",
} as const;

const HERO_LAYERS = [
  [
    "validation",
    "Validation",
    "Tests the action against the task before it runs. How likely is it to succeed? What would failure cost? Where it helps, a risky action would run in a controlled environment first.",
  ],
  [
    "steering",
    "Steering",
    "Acts as a judge. When an action misses the goal, steering tells the agent why, so it can correct itself. Most actions pass without an approval prompt.",
  ],
  [
    "undo",
    "Undo",
    "Keeps a way back. Before a supported change, Actalog would save a snapshot so you can roll back. Some actions, such as payments or sent messages, cannot be undone.",
  ],
] as const;

const descId = (id: LayerId) => `landing-layers-description-${id}`;
const vis = (isShown: boolean) => (isShown ? "true" : undefined);

export function LandingHeroGraphic(props: Readonly<{ armed: boolean }>) {
  return props.armed ? <ArmedHeroGraphic /> : <ControlBlueprint off />;
}

function isHeroVariant(value: unknown): value is HeroVariant {
  return value === "control" || value === "layers";
}

function readLayerId(button: HTMLButtonElement): LayerId | null {
  const id = button.dataset["layer"];
  return id === "validation" || id === "steering" || id === "undo" ? id : null;
}

function canCaptureExperiment(): boolean {
  try {
    return (
      posthog.__loaded &&
      posthog.is_capturing() &&
      posthog.get_explicit_consent_status() !== "denied"
    );
  } catch {
    return false;
  }
}

function evaluateHeroFlag(
  context?: Parameters<FeatureFlagsCallback>[2],
): SettledArt | "wait" {
  if (context?.errorsLoading === true || !canCaptureExperiment()) {
    return "fallback";
  }
  try {
    const value = posthog.getFeatureFlag(HERO_FLAG, HERO_FLAG_OPTIONS);
    if (isHeroVariant(value)) return value;
    return context == null && value === undefined ? "wait" : "fallback";
  } catch {
    return "fallback";
  }
}

function useHeroAssignment(): HeroArtState {
  const [artState, setArtState] = useState<HeroArtState>("pending");
  useEffect(() => {
    const deadline = performance.now() + ASSIGNMENT_DEADLINE_MS;
    let isDisposed = false;
    let isSettled = false;
    let unsubscribe: (() => void) | null = null;
    const isOpen = () => !isDisposed && !isSettled;
    const stopAll = () => {
      clearTimeout(timeoutId);
      unsubscribe?.();
      unsubscribe = null;
    };
    const settle = (next: SettledArt) => {
      if (!isOpen()) return;
      isSettled = true;
      stopAll();
      setArtState(next);
    };
    const timeoutId = setTimeout(() => {
      settle("fallback");
    }, ASSIGNMENT_DEADLINE_MS);
    const onFlags: FeatureFlagsCallback = (_keys, _values, context) => {
      if (!isOpen()) return;
      const next =
        performance.now() >= deadline ? "fallback" : evaluateHeroFlag(context);
      if (next !== "wait") settle(next);
    };
    queueMicrotask(() => {
      if (!isOpen()) return;
      if (performance.now() >= deadline || !canCaptureExperiment()) {
        settle("fallback");
        return;
      }
      try {
        const stop = posthog.onFeatureFlags(onFlags);
        if (isOpen()) unsubscribe = stop;
        else stop();
      } catch {
        settle("fallback");
      }
    });
    return () => {
      isDisposed = true;
      stopAll();
    };
  }, []);
  return artState;
}

function useHeroExposure(
  slotRef: React.RefObject<HTMLDivElement | null>,
  artState: HeroArtState,
): void {
  const exposedRef = useRef(false);
  useEffect(() => {
    const slot = slotRef.current;
    const isMissing =
      slot == null || typeof IntersectionObserver !== "function";
    if (isMissing || exposedRef.current || !isHeroVariant(artState)) return;
    let isActive = true;
    const canExpose = () =>
      isActive && !exposedRef.current && document.visibilityState === "visible";
    const onVisibility = () => {
      if (!canExpose()) return;
      observer.unobserve(slot);
      observer.observe(slot);
    };
    const observer = new IntersectionObserver((entries) => {
      const hasHit = entries.some(
        (entry) =>
          entry.target === slot &&
          entry.isIntersecting &&
          entry.intersectionRatio > 0,
      );
      if (!hasHit || !canExpose()) return;
      isActive = false;
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      if (!canCaptureExperiment()) return;
      exposedRef.current = true;
      trackLandingEvent("hero_graphic_exposed", {
        "$feature/landing-hero-graphic-v1": artState,
      });
    });
    observer.observe(slot);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      isActive = false;
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [artState, slotRef]);
}

function ArmedHeroGraphic() {
  const art = useHeroAssignment();
  const slotRef = useRef<HTMLDivElement | null>(null);
  useHeroExposure(slotRef, art);
  const artNode = art === "layers" ? <LayerStack /> : <ControlBlueprint />;
  return (
    <div data-hero-art={art} data-layout="hero-art" ref={slotRef}>
      {art === "pending" ? (
        <div className="hidden noscript:block">{artNode}</div>
      ) : (
        artNode
      )}
    </div>
  );
}

function ControlBlueprint(props: Readonly<{ off?: boolean }>) {
  const dots = "url(#landing-control-dots)";
  const fade = "url(#landing-control-fade)";
  const field = "url(#landing-control-field)";
  const dashed = "M50 214l98-49 98 49-98 49z";
  return (
    <svg
      aria-hidden="true"
      data-hero-art={props.off === true ? "off" : undefined}
      preserveAspectRatio="xMidYMax meet"
      viewBox="0 0 520 380"
    >
      <defs>
        <pattern {...DOT_PAT} id="landing-control-dots">
          <circle cx="1" cy="1" fill={INK} r="0.85" stroke="none" />
        </pattern>
        <radialGradient id="landing-control-fade">
          <stop offset="0.2" stopColor="white" />
          <stop offset="1" stopColor="black" />
        </radialGradient>
        <mask id="landing-control-field">
          <rect fill={fade} height="380" stroke="none" width="520" />
        </mask>
      </defs>
      <g stroke="none">
        <rect
          fill={dots}
          height="380"
          mask={field}
          opacity="0.42"
          width="520"
        />
      </g>
      <path d={D.cMesh} opacity="0.12" />
      <path d={D.cGuides} opacity="0.36" strokeDasharray="2 5" />
      <path d={D.cTicks} opacity="0.56" />
      <path d="M260 9v91L148 156v111M260 100l112 56v111" opacity="0.84" />
      <g data-occluder="">
        <path d="M232 44l28-14 28 14v30l-28 14-28-14Z" />
        <use height="60" href="#landing-cube" width="56" x="232" y="29" />
      </g>
      <path d="m260 100-9 4.5 9 4.5 9-4.5z" data-occluder="" />
      <g opacity="0.62">
        <use height="98" href={GRID} width="196" x="50" y="218" />
        <use height="98" href={GRID} width="196" x="274" y="218" />
      </g>
      <path d={dashed} opacity="0.42" strokeDasharray="3 5" />
      <use height="106" href="#landing-plate" width="196" x="274" y="165" />
      <path d="M295 214l77-38 77 38-77 38Z" opacity="0.6" />
      <use height="98" href={GRID} opacity="0.52" width="196" x="274" y="113" />
      <path d="M335 214l37-18.5 37 18.5-37 18.5Z" data-occluder="" />
      <path d="m360 214 9 5 16-9" strokeWidth="2.3" />
      <path d="M148 267v85m224-85v85" opacity="0.68" />
      <path d="m144 346 4 5 4-5m216 0 4 5 4-5M144 209l4 5 4-5" />
      <g data-occluder="">
        <circle cx="148" cy="162" r="5" />
        <circle cx="372" cy="162" r="5" />
        <circle cx="148" cy="267" r="5" />
        <circle cx="372" cy="267" r="5" />
      </g>
      <g fill={INK} stroke="none">
        <circle cx="148" cy="162" r="2" />
        <circle cx="372" cy="162" r="2" />
        <circle cx="148" cy="267" r="2" />
        <circle cx="372" cy="267" r="2" />
        <circle cx="274" cy="214" r="2" />
        <circle cx="470" cy="214" r="2" />
      </g>
    </svg>
  );
}

function LayerDiagram() {
  const dots = "url(#landing-layers-dots)";
  const fade = "url(#landing-layers-fade)";
  const field = "url(#landing-layers-field)";
  return (
    <svg aria-hidden="true" viewBox="0 0 620 512">
      <defs>
        <pattern {...DOT_PAT} id="landing-layers-dots" x="1" y="6">
          <circle cx="1" cy="1" fill={INK} r="0.9" stroke="none" />
        </pattern>
        <pattern {...MESH_PAT} id="landing-layers-mesh" x="-20">
          <path {...MESH_LINE} d="M0 0 40 20M40 0 0 20" strokeWidth="0.9" />
        </pattern>
        <radialGradient id="landing-layers-fade">
          <stop offset="0.28" stopColor="white" />
          <stop offset="1" stopColor="black" />
        </radialGradient>
        <mask id="landing-layers-field" stroke="none">
          <ellipse cx="258" cy="262" fill={fade} rx="307" ry="290" />
        </mask>
        <path d="M-180 0 0-90 180 0 0 90Z" id="landing-layers-face" />
        <path d="M-180 0v10L0 100l180-90V0M0 90v10" id="landing-layers-lip" />
        <path d="M-7 0H7M0-7V7" id="landing-layers-plus" />
        <g id="landing-layers-edges">
          <circle cx="-180" r="2.7" />
          <circle cx="180" r="2.7" />
          <circle cy="90" r="2.7" />
        </g>
        <g id="landing-layers-lead">
          <path d="M438 0h26" />
          <circle cx="464" fill={INK} r="2" stroke="none" />
        </g>
      </defs>
      <g stroke="none">
        <rect
          fill={dots}
          height="512"
          mask={field}
          opacity="0.43"
          width="565"
        />
      </g>
      <path d={D.lRays} opacity="0.19" />
      <g opacity="0.56">
        <use href="#landing-layers-plus" x="48" y="61" />
        <use href="#landing-layers-plus" x="468" y="61" />
        <use href="#landing-layers-plus" x="48" y="471" />
        <use href="#landing-layers-plus" x="468" y="471" />
      </g>
      <path d={D.lGuides} opacity="0.52" strokeDasharray="2 5" />
      <g opacity="0.7">
        <use href="#landing-layers-lead" y="151" />
        <use href="#landing-layers-lead" y="266" />
        <use href="#landing-layers-lead" y="381" />
      </g>
      <g transform="translate(258 381)">
        <g data-layer="undo">
          <use href={FACE} opacity="0.48" strokeDasharray="3 4" y="23" />
          <use data-occluder="surface" href={LIP} opacity="0.72" />
          <use data-occluder="frost" href={FACE} />
          <use fill={MESH} href={FACE} opacity="0.81" stroke="none" />
          <path d="M-157 0 0-78.5 157 0 0 78.5Z" opacity="0.45" />
          <path d="M-51 0 0-25.5 51 0 0 25.5Z" data-occluder="" />
          <path d={D.undo} strokeWidth="2" />
          <use fill={INK} href={EDGES} stroke="none" />
        </g>
      </g>
      <g transform="translate(258 266)">
        <g data-layer="steering">
          <use data-occluder="surface" href={LIP} />
          <use data-occluder="frost" href={FACE} strokeWidth="1.4" />
          <use fill={MESH} href={FACE} opacity="0.37" stroke="none" />
          <use href={FACE} opacity="0.62" transform="scale(.85)" />
          <path d="M-151 0H151M0-76V76" opacity="0.52" strokeDasharray="2 5" />
          <path d={D.steer} data-occluder="surface" strokeWidth="1.4" />
          <path d="M-20 0-6 7 20-6" strokeWidth="2.6" />
          <use fill={INK} href={EDGES} stroke="none" />
        </g>
      </g>
      <g transform="translate(258 151)">
        <g data-layer="validation">
          <use data-occluder="surface" href={LIP} opacity="0.72" />
          <use data-occluder="frost" href={FACE} />
          <use fill={MESH} href={FACE} stroke="none" />
          <path d="M-180 0 0 90 180 0" strokeWidth="1.4" />
          <path d={D.valid} strokeWidth="1.8" />
          <path d="M-46 0 0-23 46 0 0 23Z" data-occluder="" />
          <path d="M-31 0 0-15.5 31 0 0 15.5Z" opacity="0.6" />
          <circle data-occluder="" r="5" />
          <circle fill={INK} r="2" stroke="none" />
          <use fill={INK} href={EDGES} stroke="none" />
        </g>
      </g>
      <path d="M258 67v79m0 10v78m0 64v56m0 53v97" opacity="0.73" />
      <path d={D.arrows} />
      <path d={D.lVert} opacity="0.52" strokeDasharray="2 5" />
      <g data-layer-cube="" transform="translate(258 41)">
        <path d={D.cube} data-occluder="" strokeWidth="1.8" />
        <path d="M-24-12 0-24 24-12 0 0Z" fill={INK} stroke="none" />
        <path d="M-24-12 0 0V25L-24 13Z" fill={INK} fillOpacity="0.51" />
        <path d="M24-12 0 0V25L24 13Z" fill={INK} fillOpacity="0.16" />
        <path d="M-24-12 0 0 24-12M0 0v25" strokeWidth="1.7" />
      </g>
    </svg>
  );
}

function LayerStack() {
  const [state, setState] = useState<LayerState>(IDLE_STATE);
  const [inspected] = state;
  const reset = () => {
    setState(IDLE_STATE);
  };
  const onClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    const id = readLayerId(event.currentTarget);
    if (id != null) {
      setState(([, p, f]) => (p === id ? IDLE_STATE : [id, id, f]));
    }
  };
  const onFocus = (event: React.FocusEvent<HTMLButtonElement>) => {
    const id = readLayerId(event.currentTarget);
    if (id != null) setState(([, p]) => [id, p, id]);
  };
  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape") reset();
  };
  const onEnter = (event: React.PointerEvent<HTMLButtonElement>) => {
    const id = readLayerId(event.currentTarget);
    if (id != null && event.pointerType === "mouse") {
      setState(([, p, f]) => [id, p, f]);
    }
  };
  const onLeave = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === "mouse") setState(([, p, f]) => [p ?? f, p, f]);
  };

  return (
    <div
      aria-label="Three planned layers"
      data-inspect={inspected ?? undefined}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- Selector contract and app.css require div[role="group"] for this non-form illustration group.
      role="group"
    >
      <div data-layout="layer-drawing">
        <LayerDiagram />
        {HERO_LAYERS.map(([id, label]) => (
          <button
            key={id}
            aria-describedby={descId(id)}
            aria-pressed={inspected === id}
            data-layer={id}
            type="button"
            onBlur={reset}
            onClick={onClick}
            onFocus={onFocus}
            onKeyDown={onKeyDown}
            onPointerEnter={onEnter}
            onPointerLeave={onLeave}
          >
            {label}
          </button>
        ))}
      </div>
      <div data-layout="layer-hint">
        <p data-visible={vis(inspected == null)}>Select a layer</p>
        {HERO_LAYERS.map(([id, _label, description]) => (
          <span key={id} data-visible={vis(inspected === id)} id={descId(id)}>
            {description}
          </span>
        ))}
      </div>
    </div>
  );
}
