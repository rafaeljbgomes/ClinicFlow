export function SectionHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="flex max-w-3xl flex-col gap-1">
        <h1 className="type-page-title text-foreground">{title}</h1>
        <p className="max-w-2xl text-[0.8125rem] leading-5 text-muted-foreground">{description}</p>
      </div>
      {actions ? <div data-slot="page-actions" className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
