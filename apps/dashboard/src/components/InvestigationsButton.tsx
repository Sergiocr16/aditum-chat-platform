'use client';

import { useT } from '@/lib/i18n';
import { ClaudeLogo } from './InvestigatorMascot';

/** The context panels' way into the chat's investigations, which open in the Investigar panel. */
export function InvestigationsButton({ onOpen }: { onOpen?(): void }) {
  const t = useT();
  return (
    <div className="px-4 pt-5">
      <button
        onClick={onOpen}
        className="flex w-full items-center gap-3 rounded-2xl bg-cream-1 px-3 py-3 text-left transition-colors hover:bg-cream-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-navy"
      >
        <ClaudeLogo className="h-[18px] flex-none" />
        <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-chat-name">{t('inv.titulo')}</span>
        <span aria-hidden className="msr flex-none text-[20px] text-chat-name">chevron_right</span>
      </button>
    </div>
  );
}
