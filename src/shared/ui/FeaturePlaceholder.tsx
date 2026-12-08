interface FeaturePlaceholderProps {
  title: string;
  description: string;
}

export function FeaturePlaceholder({
  title,
  description,
}: FeaturePlaceholderProps) {
  return (
    <section className="tasks-content" aria-labelledby="feature-title">
      <header className="tasks-header">
        <h1 id="feature-title">{title}</h1>
      </header>
      <div className="paper-frame feature-placeholder" aria-label={description}>
        <p className="sr-only">{description}</p>
      </div>
    </section>
  );
}
