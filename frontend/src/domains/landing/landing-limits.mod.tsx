const RECOVERY_ITEMS = [
  {
    id: "git_snapshots",
    title: "Git snapshots and rollbacks",
    description:
      "We’ve built Git snapshot and rollback into our CLI. It is not released yet. In a supported Git repository, rollback would apply saved uncommitted changes to your current work. It can cause conflicts. It does not restore the whole repository.",
  },
  {
    id: "postgres_demo",
    title: "Postgres demo only",
    description:
      "The demo replaces a disposable database with a copy on the same server. A restore can lose data and cause downtime.",
  },
  {
    id: "outside_reach",
    title: "Outside Actalog’s reach",
    description: "Actalog cannot recall a sent email or reverse a payment.",
  },
];

export function LandingLimits() {
  return (
    <section
      aria-labelledby="coverage-heading"
      className="landing-shell"
      data-landing-section="coverage"
      data-layout="recovery"
      id="coverage"
    >
      <div>
        <div>
          <svg aria-hidden="true" viewBox="0 0 36 36">
            <use href="#landing-glyph" />
          </svg>
          <h2 id="coverage-heading">What undo covers so far</h2>
        </div>
        <p>
          Keep your backups. Recovery helps after a mistake. We want to catch
          the mistake before the agent acts.
        </p>
      </div>
      <div>
        {RECOVERY_ITEMS.map((item) => (
          <article key={item.id}>
            <h3>{item.title}</h3>
            <p>{item.description}</p>
          </article>
        ))}
        <details data-landing-section="security" id="security">
          <summary>Snapshot storage and limits</summary>
          <p>
            The CLI we are building stores Git snapshots on your machine. It
            does not upload or encrypt them. It is not released yet.
          </p>
          <p>
            A clean work tree produces no snapshot. Git snapshots include
            tracked changes and untracked files that Git does not ignore. They
            can contain secrets. Rollback does not move HEAD, switch branches or
            restore files that were unchanged when you took the snapshot. A
            failure can leave partial changes. Inspect the result and resolve
            any conflicts.
          </p>
        </details>
      </div>
    </section>
  );
}
