import {
  MAIN_ELEMENT_ID,
  SKIP_TO_CONTENT_LABEL,
} from "#/domains/landing/landing-labels.mod";

export function LandingSkipLink() {
  return (
    <a
      className="landing-skip-link landing-focusable bg-actalog-surface rounded-[6px] px-3 py-2 text-[length:0.875rem] leading-[1.43] font-medium"
      href={`#${MAIN_ELEMENT_ID}`}
    >
      {SKIP_TO_CONTENT_LABEL}
    </a>
  );
}
