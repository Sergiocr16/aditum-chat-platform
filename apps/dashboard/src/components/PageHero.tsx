import type { ReactNode } from 'react';

/** The heading card every section opens with: same as Tickets', with room for the page's own controls. */
export function PageHero({
  icon,
  title,
  detail,
  children,
}: {
  icon: string;
  title: ReactNode;
  detail?: ReactNode;
  /** Filters or buttons, at the right end. */
  children?: ReactNode;
}) {
  return (
    <header className="pg-hero">
      <span aria-hidden className="msr tb-hero-badge">
        {icon}
      </span>
      <div className="min-w-0 flex-1 basis-[200px]">
        <h1 className="tb-hero-title flex flex-wrap items-center gap-2">{title}</h1>
        {detail && <p className="mt-0.5 text-[13px] text-chat-name">{detail}</p>}
      </div>
      {children && <div className="flex w-full flex-wrap items-center gap-2.5 md:w-auto">{children}</div>}
    </header>
  );
}
