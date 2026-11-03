import type { ReactNode, RefObject } from "react";
import { useEffect, useRef, useState } from "react";

import { TABLE_TAB_INDEX } from "#/domains/landing/landing-labels.mod";

export function LandingScrollRegion(
  props: Readonly<{
    children: ReactNode;
    label: string;
  }>,
) {
  const regionRef = useRef<HTMLElement>(null);
  const { isReady, isScrollable } = useHorizontalScrollState(regionRef);
  const regionClassName = isScrollable
    ? "landing-focusable mt-8 overflow-x-auto"
    : "mt-8 overflow-x-auto";

  return (
    <section
      ref={regionRef}
      aria-label={props.label}
      className={regionClassName}
      data-landing-scroll-ready={isReady ? "true" : "false"}
      {...(isScrollable ? { tabIndex: TABLE_TAB_INDEX } : {})}
    >
      {props.children}
    </section>
  );
}

function useHorizontalScrollState(regionRef: RefObject<HTMLElement | null>): {
  isReady: boolean;
  isScrollable: boolean;
} {
  const [isReady, setIsReady] = useState(false);
  const [isScrollable, setIsScrollable] = useState(false);

  useEffect(() => {
    const node = regionRef.current;
    if (node == null) {
      return;
    }
    const observer = new ResizeObserver(() => {
      setIsScrollable(node.scrollWidth > node.clientWidth);
      setIsReady(true);
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [regionRef]);

  return { isReady, isScrollable };
}
