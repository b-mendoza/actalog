const HOW_IT_WORKS_STEPS = [
  {
    number: "01",
    headingId: "how-it-works-step-1",
    title: "Set the task",
    description:
      "Tell your agent what to change and what to leave alone. Keep using the tools you already use.",
    diagram: (
      <svg aria-hidden="true" data-layout="diagram" viewBox="0 0 200 150">
        <path
          d="M8 29l184 92M8 121l184-92M100 8v134"
          opacity=".32"
          strokeDasharray="2 4"
        />
        <use height="70" href="#landing-plate" width="130" x="35" y="42" />
        <path d="m69 73 29-14M79 78l43-21M89 83l43-21M99 88l20-10" />
      </svg>
    ),
  },
  {
    number: "02",
    headingId: "how-it-works-step-2",
    title: "Validate the action",
    description:
      "Actalog would test whether the action fits the task, how likely it is to succeed, and what failure would cost.",
    diagram: (
      <svg aria-hidden="true" data-layout="diagram" viewBox="0 0 200 150">
        <path
          d="M100 4v142M12 119l176-88M12 31l176 88"
          opacity=".42"
          strokeDasharray="2 4"
        />
        <use
          height="64"
          href="#landing-grid"
          opacity=".5"
          width="128"
          x="36"
          y="55"
        />
        <use height="47" href="#landing-cube" width="44" x="78" y="23" />
        <path d="M100 70v23m-4-5 4 5 4-5" />
        <circle cx="100" cy="118" r="3" />
      </svg>
    ),
  },
  {
    number: "03",
    headingId: "how-it-works-step-3",
    title: "Steer the agent",
    description:
      "Most actions should pass without an approval prompt. If an action misses the goal, Actalog would tell the agent why so it can try again.",
    diagram: (
      <svg aria-hidden="true" data-layout="diagram" viewBox="0 0 200 150">
        <path
          d="M42 40v70m116-70v70M100 4v142"
          opacity=".4"
          strokeDasharray="2 4"
        />
        <use
          height="58"
          href="#landing-grid"
          opacity=".45"
          width="116"
          x="42"
          y="11"
        />
        <use
          height="58"
          href="#landing-grid"
          opacity=".45"
          width="116"
          x="42"
          y="81"
        />
        <use height="62.64" href="#landing-plate" width="116" x="42" y="46" />
        <path d="m88 74 10 5 15-8" strokeWidth="2" />
      </svg>
    ),
  },
  {
    number: "04",
    headingId: "how-it-works-step-4",
    title: "Keep a way back",
    description:
      "A planned signed log would show what ran and why. Where recovery is supported, a snapshot could undo a mistake.",
    diagram: (
      <svg aria-hidden="true" data-layout="diagram" viewBox="0 0 200 150">
        <path
          d="M100 4v142M12 119l176-88M12 31l176 88"
          opacity=".4"
          strokeDasharray="2 4"
        />
        <use height="60.48" href="#landing-plate" width="112" x="44" y="25" />
        <path
          d="M44 72v5l56 28 56-28v-5M44 92v5l56 28 56-28v-5"
          opacity=".65"
        />
        <path d="m87 59 12-14-5 17 15-11-1 5 9-4" />
      </svg>
    ),
  },
];

export function LandingStory() {
  return (
    <section
      aria-labelledby="how-it-works-heading"
      className="landing-shell"
      data-landing-section="how_it_works"
      data-layout="major"
      id="how-it-works"
    >
      <div>
        <svg aria-hidden="true" viewBox="0 0 36 36">
          <use href="#landing-glyph" />
        </svg>
        <h2 id="how-it-works-heading">How it would work</h2>
      </div>
      <div data-layout="track">
        {HOW_IT_WORKS_STEPS.map((step) => (
          <article
            key={step.number}
            aria-labelledby={step.headingId}
            className="landing-corner"
            // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- The keyboard must show the same approved visual feedback as hover.
            tabIndex={0}
          >
            <div>{step.number}</div>
            {step.diagram}
            <h3 id={step.headingId}>{step.title}</h3>
            <p>{step.description}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
