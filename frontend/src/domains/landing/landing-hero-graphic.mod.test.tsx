import { act, screen, within } from "@testing-library/react";
import type { FeatureFlagOptions, FeatureFlagsCallback } from "posthog-js";
import posthog from "posthog-js";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";

import { LandingHeroGraphic } from "#/domains/landing/landing-hero-graphic.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

const HERO_FLAG = "landing-hero-graphic-v1";
const HERO_EXPOSURE_EVENT = "hero_graphic_exposed";
const ASSIGNMENT_DEADLINE_MS = 1200;
const BEFORE_DEADLINE_MS = 1199;
const AFTER_DEADLINE_MS = 2000;
const INITIAL_CLOCK_MS = 100;
const VISIBLE_RATIO = 0.5;
const REOBSERVE_COUNT = 2;
const EXPECTED_LAYER_BUTTON_COUNT = 3;

const VALIDATION_DESCRIPTION =
  "Tests the action against the task before it runs. How likely is it to succeed? What would failure cost? Where it helps, a risky action would run in a controlled environment first.";
const STEERING_DESCRIPTION =
  "Acts as a judge. When an action misses the goal, steering tells the agent why, so it can correct itself. Most actions pass without an approval prompt.";
const UNDO_DESCRIPTION =
  "Keeps a way back. Before a supported change, Actalog would save a snapshot so you can roll back. Some actions, such as payments or sent messages, cannot be undone.";

const WAS_POSTHOG_LOADED = posthog.__loaded;

afterEach(() => {
  posthog.__loaded = WAS_POSTHOG_LOADED;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function findHeroElement(selector: string): Element | null {
  return document.querySelector(selector);
}

function getHeroSlot(): Element {
  const slot = findHeroElement('[data-layout="hero-art"]');
  expect.assert(slot != null);
  return slot;
}

function stubIntersectionObserver() {
  const BrowserObserver = IntersectionObserver;
  const observer = new BrowserObserver(vi.fn<IntersectionObserverCallback>());
  const notify = vi.fn<IntersectionObserverCallback>();
  const disconnect = vi.spyOn(observer, "disconnect");
  const observe = vi.spyOn(observer, "observe");
  const unobserve = vi.spyOn(observer, "unobserve");
  const constructorSpy = vi.fn(
    // oxlint-disable-next-line prefer-arrow-callback -- The browser invokes IntersectionObserver with new, so the stub must be constructable.
    function (listener: IntersectionObserverCallback) {
      notify.mockImplementation(listener);
      return observer;
    },
  );
  vi.stubGlobal("IntersectionObserver", constructorSpy);

  const emit = (target: Element, isIntersecting: boolean, ratio: number) => {
    const r = target.getBoundingClientRect();
    const entry = {
      boundingClientRect: r,
      intersectionRatio: ratio,
      intersectionRect: r,
      isIntersecting,
      rootBounds: r,
      target,
      time: 0,
    };
    act(() => {
      notify([entry], observer);
    });
  };
  return { constructorSpy, disconnect, emit, observe, unobserve };
}

function stubPostHogReady(
  flagReader: (
    key: string,
    options?: FeatureFlagOptions,
  ) => boolean | string | undefined,
) {
  posthog.__loaded = true;
  let storedListener: FeatureFlagsCallback | null = null;
  const unsubscribe = vi.fn<() => void>();
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const isCapturing = vi.spyOn(posthog, "is_capturing").mockReturnValue(true);
  const explicitConsent = vi
    .spyOn(posthog, "get_explicit_consent_status")
    .mockReturnValue("granted");
  const getFeatureFlag = vi
    .spyOn(posthog, "getFeatureFlag")
    .mockImplementation(flagReader);
  const onFeatureFlags = vi
    .spyOn(posthog, "onFeatureFlags")
    .mockImplementation((listener: FeatureFlagsCallback) => {
      storedListener = listener;
      return unsubscribe;
    });
  return {
    capture,
    explicitConsent,
    getFeatureFlag,
    getListener: () => storedListener,
    isCapturing,
    onFeatureFlags,
    unsubscribe,
  };
}

function fireFlags(
  listener: FeatureFlagsCallback | null,
  variant: string | null,
  hasErrorsLoading = false,
) {
  expect.assert(listener != null);
  act(() => {
    listener(
      variant == null ? [] : [HERO_FLAG],
      variant == null ? {} : { [HERO_FLAG]: variant },
      { errorsLoading: hasErrorsLoading },
    );
  });
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function renderArmed() {
  const view = renderComponent(<LandingHeroGraphic armed />);
  await flushMicrotasks();
  return view;
}

function expectNoExposure(
  observerStub: ReturnType<typeof stubIntersectionObserver>,
  posthogStub: ReturnType<typeof stubPostHogReady>,
) {
  expect(observerStub.constructorSpy).not.toHaveBeenCalled();
  expect(posthogStub.capture).not.toHaveBeenCalled();
}

function stubFreshVariant(variant: string) {
  return stubPostHogReady((key, options) =>
    key === HERO_FLAG && options?.fresh === true && options.send_event === false
      ? variant
      : undefined,
  );
}

const setDocumentVisibility = (state: DocumentVisibilityState) =>
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);

test("armed=false renders immediate control SVG without experiment reads, timers, observers, or exposure", async () => {
  vi.useFakeTimers();
  const observerStub = stubIntersectionObserver();
  const posthogStub = stubPostHogReady(() => "layers");
  renderComponent(<LandingHeroGraphic armed={false} />);
  expect(vi.getTimerCount()).toBe(0);
  await flushMicrotasks();
  act(() => {
    vi.advanceTimersByTime(AFTER_DEADLINE_MS);
  });
  const offSvg = findHeroElement('svg[data-hero-art="off"]');
  expect(offSvg).toHaveAttribute("aria-hidden", "true");
  expect(offSvg).toHaveAttribute("viewBox", "0 0 520 380");
  expect(findHeroElement('[data-layout="hero-art"]')).not.toBeInTheDocument();
  expect(posthogStub.onFeatureFlags).not.toHaveBeenCalled();
  expect(posthogStub.getFeatureFlag).not.toHaveBeenCalled();
  expectNoExposure(observerStub, posthogStub);
});

test("armed SSR renders the pending slot with a noscript control fallback and no PostHog calls", () => {
  const posthogStub = stubPostHogReady(() => "layers");
  const view = renderToStaticMarkup(<LandingHeroGraphic armed />);

  expect(view).toContain('data-layout="hero-art"');
  expect(view).toContain('data-hero-art="pending"');
  expect(view).toContain('class="hidden noscript:block"');
  expect(view).toContain('viewBox="0 0 520 380"');
  expect(view).not.toContain('data-hero-art="off"');
  expect(posthogStub.onFeatureFlags).not.toHaveBeenCalled();
  expect(posthogStub.capture).not.toHaveBeenCalled();
});

test("armed waits for deferred PostHog init, resolves control, and exposes once only when intersecting and visible", async () => {
  const observerStub = stubIntersectionObserver();
  const posthogStub = stubFreshVariant("control");
  posthog.__loaded = false;
  setDocumentVisibility("hidden");

  renderComponent(<LandingHeroGraphic armed />);
  const slot = getHeroSlot();
  expect(slot).toHaveAttribute("data-hero-art", "pending");

  posthog.__loaded = true;
  await flushMicrotasks();
  expect(posthogStub.onFeatureFlags).toHaveBeenCalledTimes(1);

  fireFlags(posthogStub.getListener(), "control");
  expect(slot).toHaveAttribute("data-hero-art", "control");
  expect(findHeroElement('[data-layout="hero-art"] > svg')).toBeInTheDocument();
  expect(posthogStub.getFeatureFlag).toHaveBeenCalledWith(HERO_FLAG, {
    fresh: true,
    send_event: false,
  });
  expect(posthogStub.unsubscribe).toHaveBeenCalledTimes(1);
  expect(observerStub.observe).toHaveBeenCalledWith(slot);

  observerStub.emit(slot, true, VISIBLE_RATIO);
  expect(posthogStub.capture).not.toHaveBeenCalled();

  setDocumentVisibility("visible");
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(observerStub.unobserve).toHaveBeenCalledWith(slot);
  expect(observerStub.observe).toHaveBeenCalledTimes(REOBSERVE_COUNT);

  observerStub.emit(slot, false, 0);
  observerStub.emit(slot, true, 0);
  expect(posthogStub.capture).not.toHaveBeenCalled();

  observerStub.emit(slot, true, VISIBLE_RATIO);
  observerStub.emit(slot, true, VISIBLE_RATIO);
  expect(posthogStub.capture.mock.calls).toStrictEqual([
    [HERO_EXPOSURE_EVENT, { "$feature/landing-hero-graphic-v1": "control" }],
  ]);
  expect(observerStub.disconnect).toHaveBeenCalledTimes(1);

  posthogStub.getFeatureFlag.mockReturnValue("layers");
  fireFlags(posthogStub.getListener(), "layers");
  expect(slot).toHaveAttribute("data-hero-art", "control");
});

test("armed rejects cached localStorage variant without context until a fresh remote response arrives", async () => {
  const observerStub = stubIntersectionObserver();
  setDocumentVisibility("visible");
  let freshVariant: string | null = null;
  const posthogStub = stubPostHogReady((key, options) => {
    if (key !== HERO_FLAG) return;
    return options?.fresh === true ? (freshVariant ?? undefined) : "layers";
  });

  let storedListener: FeatureFlagsCallback | null = null;
  const readStoredListener = () => storedListener;
  posthogStub.onFeatureFlags.mockImplementation(
    (listener: FeatureFlagsCallback) => {
      storedListener = listener;
      listener([HERO_FLAG], { [HERO_FLAG]: "layers" });
      return posthogStub.unsubscribe;
    },
  );

  await renderArmed();
  const slot = getHeroSlot();
  expect(slot).toHaveAttribute("data-hero-art", "pending");
  expect(posthogStub.unsubscribe).not.toHaveBeenCalled();
  expectNoExposure(observerStub, posthogStub);

  freshVariant = "control";
  fireFlags(readStoredListener(), "control");
  expect(slot).toHaveAttribute("data-hero-art", "control");
  expect(posthogStub.unsubscribe).toHaveBeenCalledTimes(1);
  observerStub.emit(slot, true, VISIBLE_RATIO);
  expect(posthogStub.capture.mock.calls).toStrictEqual([
    [HERO_EXPOSURE_EVENT, { "$feature/landing-hero-graphic-v1": "control" }],
  ]);
});

test("armed settles and unsubscribes immediately on synchronous callback with a fresh variant", async () => {
  const observerStub = stubIntersectionObserver();
  setDocumentVisibility("visible");
  const posthogStub = stubFreshVariant("layers");
  posthogStub.onFeatureFlags.mockImplementation(
    (listener: FeatureFlagsCallback) => {
      listener([HERO_FLAG], { [HERO_FLAG]: "layers" });
      return posthogStub.unsubscribe;
    },
  );

  await renderArmed();
  const slot = getHeroSlot();
  expect(slot).toHaveAttribute("data-hero-art", "layers");
  expect(posthogStub.unsubscribe).toHaveBeenCalledTimes(1);
  observerStub.emit(slot, true, VISIBLE_RATIO);
  expect(posthogStub.capture.mock.calls).toStrictEqual([
    [HERO_EXPOSURE_EVENT, { "$feature/landing-hero-graphic-v1": "layers" }],
  ]);
});

test.each([
  ["disabled (undefined)", undefined],
  ["boolean false", false],
  ["boolean true", true],
  ["unknown string", "unexpected"],
])(
  "armed falls back without exposure on %s remote flag value",
  async (_label, value) => {
    const observerStub = stubIntersectionObserver();
    const posthogStub = stubPostHogReady(() => value);
    await renderArmed();
    fireFlags(posthogStub.getListener(), null);
    expect(getHeroSlot()).toHaveAttribute("data-hero-art", "fallback");
    expect(posthogStub.unsubscribe).toHaveBeenCalledTimes(1);
    expectNoExposure(observerStub, posthogStub);
  },
);

test("armed falls back without exposure on errorsLoading and thrown SDK errors", async () => {
  const observerStub = stubIntersectionObserver();
  const posthogStub = stubPostHogReady(() => "layers");

  const { unmount: unmountErrors } = await renderArmed();
  fireFlags(posthogStub.getListener(), "layers", true);
  expect(getHeroSlot()).toHaveAttribute("data-hero-art", "fallback");
  expect(posthogStub.getFeatureFlag).not.toHaveBeenCalled();
  unmountErrors();

  posthogStub.getFeatureFlag.mockImplementation(() => {
    throw new Error("flag read failure");
  });
  const { unmount: unmountRead } = await renderArmed();
  fireFlags(posthogStub.getListener(), "layers");
  expect(getHeroSlot()).toHaveAttribute("data-hero-art", "fallback");
  unmountRead();

  posthogStub.onFeatureFlags.mockImplementation(() => {
    throw new Error("subscription failure");
  });
  await renderArmed();
  expect(getHeroSlot()).toHaveAttribute("data-hero-art", "fallback");
  expectNoExposure(observerStub, posthogStub);
});

test.each([
  ["no provider loaded", [false, true, "granted"] as const],
  ["opted out of capture", [true, false, "granted"] as const],
  ["explicit consent denied", [true, true, "denied"] as const],
])(
  "armed falls back without subscribing or exposing when %s",
  async (_label, [loaded, capturing, consent]) => {
    const observerStub = stubIntersectionObserver();
    const posthogStub = stubPostHogReady(() => "layers");
    posthog.__loaded = loaded;
    posthogStub.isCapturing.mockReturnValue(capturing);
    posthogStub.explicitConsent.mockReturnValue(consent);

    await renderArmed();
    expect(getHeroSlot()).toHaveAttribute("data-hero-art", "fallback");
    expect(posthogStub.onFeatureFlags).not.toHaveBeenCalled();
    expectNoExposure(observerStub, posthogStub);
  },
);

test("armed falls back at 1,200 ms deadline, re-checks deadline in callback, and ignores late responses", async () => {
  vi.useFakeTimers();
  const observerStub = stubIntersectionObserver();
  const posthogStub = stubPostHogReady(() => "layers");

  const { unmount } = await renderArmed();
  const slot = getHeroSlot();
  const listener = posthogStub.getListener();
  act(() => {
    vi.advanceTimersByTime(BEFORE_DEADLINE_MS);
  });
  expect(slot).toHaveAttribute("data-hero-art", "pending");
  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(slot).toHaveAttribute("data-hero-art", "fallback");
  expect(posthogStub.unsubscribe).toHaveBeenCalledTimes(1);
  fireFlags(listener, "layers");
  expect(slot).toHaveAttribute("data-hero-art", "fallback");
  unmount();

  vi.useRealTimers();
  let now = INITIAL_CLOCK_MS;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  await renderArmed();
  now += ASSIGNMENT_DEADLINE_MS;
  fireFlags(posthogStub.getListener(), "layers");
  expect(getHeroSlot()).toHaveAttribute("data-hero-art", "fallback");
  expectNoExposure(observerStub, posthogStub);
});

test("armed skips exposure on opt-out before intersection, unsupported observer, and unmount disposal", async () => {
  setDocumentVisibility("visible");
  const observerStub = stubIntersectionObserver();
  const posthogStub = stubPostHogReady(() => "layers");

  const { unmount: unmountOptOut } = await renderArmed();
  fireFlags(posthogStub.getListener(), "layers");
  posthogStub.isCapturing.mockReturnValue(false);
  observerStub.emit(getHeroSlot(), true, VISIBLE_RATIO);
  expect(observerStub.disconnect).toHaveBeenCalledTimes(1);
  unmountOptOut();

  posthogStub.isCapturing.mockReturnValue(true);
  observerStub.disconnect.mockClear();
  const { unmount: unmountBefore } = await renderArmed();
  fireFlags(posthogStub.getListener(), "layers");
  const slot = getHeroSlot();
  unmountBefore();
  expect(observerStub.disconnect).toHaveBeenCalledTimes(1);
  observerStub.emit(slot, true, VISIBLE_RATIO);

  vi.stubGlobal("IntersectionObserver", undefined);
  await renderArmed();
  fireFlags(posthogStub.getListener(), "layers");
  expect(getHeroSlot()).toHaveAttribute("data-hero-art", "layers");
  expect(posthogStub.capture).not.toHaveBeenCalled();
});

test("armed unmount while pending disposes timer and subscription", async () => {
  vi.useFakeTimers();
  const posthogStub = stubPostHogReady(() => "layers");
  const { unmount } = await renderArmed();
  const listener = posthogStub.getListener();
  unmount();
  expect(posthogStub.unsubscribe).toHaveBeenCalledTimes(1);
  act(() => {
    vi.advanceTimersByTime(AFTER_DEADLINE_MS);
  });
  fireFlags(listener, "layers");
  expect(posthogStub.getFeatureFlag).not.toHaveBeenCalled();
  expect(posthogStub.capture).not.toHaveBeenCalled();
});

test("layers arm supports mouse preview, touch guard, keyboard focus, pin/unpin, Escape, and blur without analytics", async () => {
  stubIntersectionObserver();
  setDocumentVisibility("visible");
  const posthogStub = stubPostHogReady(() => "layers");
  posthogStub.onFeatureFlags.mockImplementation(
    (listener: FeatureFlagsCallback) => {
      listener([HERO_FLAG], { [HERO_FLAG]: "layers" });
      return posthogStub.unsubscribe;
    },
  );

  const { user } = await renderArmed();
  const group = screen.getByRole("group", { name: "Three planned layers" });
  expect(group).not.toHaveAttribute("data-inspect");
  expect(group).not.toHaveAttribute("aria-describedby");
  expect(findHeroElement("[data-layer-cube]")).toHaveAttribute(
    "transform",
    "translate(258 41)",
  );
  expect(within(group).getAllByRole("button")).toHaveLength(
    EXPECTED_LAYER_BUTTON_COUNT,
  );

  const validation = within(group).getByRole("button", { name: "Validation" });
  const steering = within(group).getByRole("button", { name: "Steering" });
  const undo = within(group).getByRole("button", { name: "Undo" });
  expect(validation).toHaveAccessibleDescription(VALIDATION_DESCRIPTION);
  expect(steering).toHaveAccessibleDescription(STEERING_DESCRIPTION);
  expect(undo).toHaveAccessibleDescription(UNDO_DESCRIPTION);

  const prompt = screen.getByText("Select a layer");
  expect(prompt).toHaveAttribute("data-visible", "true");
  await user.pointer([{ target: validation, keys: "[TouchA>]" }]);
  expect(group).not.toHaveAttribute("data-inspect");

  await user.hover(validation);
  expect(group).toHaveAttribute("data-inspect", "validation");
  expect(validation).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText(VALIDATION_DESCRIPTION)).toHaveAttribute(
    "data-visible",
    "true",
  );
  await user.unhover(validation);
  expect(group).not.toHaveAttribute("data-inspect");

  await user.tab();
  expect(validation).toHaveFocus();
  await user.hover(steering);
  expect(group).toHaveAttribute("data-inspect", "steering");
  await user.unhover(steering);
  expect(group).toHaveAttribute("data-inspect", "validation");

  await user.click(validation);
  await user.hover(undo);
  expect(group).toHaveAttribute("data-inspect", "undo");
  await user.unhover(undo);
  expect(group).toHaveAttribute("data-inspect", "validation");
  await user.click(validation);
  expect(group).not.toHaveAttribute("data-inspect");

  await user.click(steering);
  await user.keyboard("{Escape}");
  expect(group).not.toHaveAttribute("data-inspect");

  await user.click(undo);
  expect(group).toHaveAttribute("data-inspect", "undo");
  await user.click(document.body);
  expect(group).not.toHaveAttribute("data-inspect");
  expect(prompt).toHaveAttribute("data-visible", "true");
  expect(posthogStub.capture).not.toHaveBeenCalled();
});
