# CLAUDE.md — apps/dashboard (agent console)

Next.js 15 **App Router** + React 19 + **Tailwind CSS 4**. Deployed as a **static export**
(`out/`) to Firebase Hosting; developed with `next dev -p 3000`.

## Structure

```
src/app/            Routes. Route group (console)/ is wrapped by <Shell>; login/ sits outside it.
                    Console pages: inbox, tickets, investigaciones, contactos, bot, reportes, configuracion.
src/components/     Shell, MainNav (Aditum App's menu in plum: floating rail on desktop, bottom bar + "More"
                    sheet on phones; styles are `.nav-*` in globals.css), NavPanel (its white second panel:
                    site, menu search and the section's options), ConversationView, VisorAdjuntos (fullscreen image/PDF lightbox),
                    ContextPanel/GroupContextPanel, ResolveModal, ConvertTicketModal,
                    TicketDetailModal, TagAssign, chips, ResizeHandle,
                    config/* (SitiosTab, WidgetConfigTab, SlaConfigTab, EquipoTab, EtiquetasTab,
                    CategoriasConfig, …), bot/*.
src/lib/            firebase.ts (SDK + emulator wiring), auth.tsx, i18n.ts, sound.ts,
                    messaging.ts (FCM Web Push), and data hooks: data.ts, data-tickets.ts,
                    data-bot.ts, data-contactos.ts, data-tags.ts, data-investigations.ts.
```

## Conventions

- **Data hooks** live in `src/lib/data*.ts`. They wrap Firestore `onSnapshot` and return the
  `Row<T> = { id, data }` shape. Reuse `useCollection` / `useDoc` and the existing hooks
  (`useConversations`, `useContactThread` / `useGroupThread` — both on `useConvThread`,
  `useResolvedConversations` / `useResolvedGroupConversations`, `useTickets`, `useContactTickets` /
  `useClientTickets`, `useTeam`, `useSites`, `useCsat`) instead of hand-rolling listeners.
  Mutations: `resolveConversation`, `agentSendMessage`, `agentSendAttachment`, `agentEditMessage`,
  `toggleReaction`, `ensureAgentConversation` / `ensureAgentGroupConversation`, `updateConversation`.
- **Auth** (`lib/auth.tsx`): Firebase email/password; `AuthProvider` subscribes to `team/{uid}`
  for the agent profile. Agents carry custom claims `{ kind:'agent', rol:'admin'|'agente' }` set
  server-side by the `manageTeam` function. Language is `team/{uid}.idioma`.
- **i18n** via `lib/i18n.ts` — `useT()`; every user-facing string goes through it (es/en, voseo).
- **Menu options** (`lib/nav.tsx`): what the white panel lists for each section is a view of its page (inbox
  filter, ticket status, settings tab…). Add them in `navOptions`; the page reads its own with `useSectionView`,
  and hides its duplicate control when `usePanelFixed()`. The panel sits beside the page from 1440px, and floats
  over it below that. The inbox is different: its panel holds the filters and the chats themselves, which the page
  renders there through `slots`, so it's fixed on every desktop width. Collapsing it hides the chats too (the
  rail's » brings them back); only phones have the list in the page. Rows follow WhatsApp's list (name, last
  message, tags): ✓✓ on an agent's message means the contact opened the chat since, from its `unread` counter.
- **Styling:** Tailwind 4 with the `@theme` tokens in `src/app/globals.css`. **The console brand
  is plum `#2C1C2C`** (Jul 2026 rebrand): the `navy*` token NAMES are historic, their VALUES are
  plum — don't rename them and don't reintroduce blue. The widget keeps corporate navy. **No
  teal.** Prefer the existing token classes (navy/cream/warm-gray/ok/warn/ai). Material Symbols
  via `.msr`. Chart colors in reportes: series `#7D4A82` (CVD-validated), meta gold `#E3A93C`,
  bot `#7A4FB3`.
- **Lists** (`.tb-*` in `globals.css`): Aditum App's standard list screen in plum (heading, card with count, filters,
  table, "Load more"). Below 960px each row becomes a card by CSS alone, so every data cell needs its `data-label`.
  Used by Tickets and Contactos.
- **Look of every page:** content sits in white cards (20px corners, `--card-shadow`) under a `PageHero` heading. Fields and
  secondary buttons are filled (`bg-cream-1`, or white inside a cream block) instead of outlined, buttons are pills, body text
  is `text-chat-name` and labels are never in capitals. Only Tickets' table keeps its capitals, as in Aditum App; other lists add
  `.tb-plain`.
- **Continuous thread (segmented):** the inbox stitches all of a contact's `directa` segments
  (`useContactThread`) or a client's `grupo` segments (`useGroupThread`) into one scroll — a live
  listener on the most-recent conversation + static paginated history, deduped by `convId+msgId`.
  **Do not reopen resolved conversations** — writing (agent or contact) opens a NEW conversation;
  resolved ones stay in the history. Inbox filters collapse to ONE row per chat (actives by
  contact; "Resueltas" shows the latest resolved segment only, excluding bot cycles — those live
  under the Bot filter). `refrescarConversacion(convId)` re-reads a non-active segment's
  block (used after creating a ticket from an old conversation, via `ConversationView.refrescarYVer`).
- **Chat bubbles** (`Burbuja`) follow WhatsApp: no avatars, a tail (`.chat-tail-*`) on the first of a run from the same
  person, and the time on the text's last line. ✓✓ comes from the contact's `unread` counter (`mensajesVistos`). On
  desktop the conversation and the context panel are cards (`.chat-card*`) that share the menu panel's `--card-shadow`; so is
  the Investigar panel when it sits beside the chat (`.chat-split`). `ResizeHandle` is the 10px gap between two cards.
- **Message box:** a card floating over the chat background (`.chat-doodle-bg` wraps thread and box): text on top,
  attach / emoji / `ModoRespuesta` (reply or internal note) and Investigar / send below. `EmojiPicker` (`.emo`) floats over it; the widget has its
  twin, so change both. Chats (rows, conversation, picker) use `font-chat` (Roboto); the rest keeps Instrument Sans.
- **Message actions** (`ConversationView` `Burbuja`): the menu (`MessageMenu`, `.mm`, twin of the widget's `.ac-mm`: change both) has reactions with any emoji / reply (quote +
  `irAMensaje` jump) / copy / **edit** (own messages; `agentEditMessage` stores `textoAnterior`,
  shown on hover). Desktop opens it via the hover chevron; **touch devices (`hover: none`) open it
  by tapping the bubble** (inner links/buttons keep their own tap) and it anchors left/right by
  message side. It floats over the page (portal) and never scrolls the chat: `placeMessageMenu` (shared) opens it next to the chevron, down, or up when it
  wouldn't fit above the message box. **Swiping a bubble right quotes it** (WhatsApp-style; also the
  reply path for media messages) — attachment-only quotes fall back to `resumenAdjunto`
  ("📷 Foto"). Image/PDF attachments open in `VisorAdjuntos` (galería from the
  thread rows; keyboard + swipe). The composer textarea **auto-grows** (`max-h-40`); on touch,
  Enter = newline. Dropdowns inside the scrollable context panel (e.g. `TagAssign`) must use
  `position: fixed` — `absolute` gets clipped by the panel's `overflow-y-auto`. Ticket detail (`TicketDetailModal`) stages ALL edits (title, description, estado,
  assignee, priority, visibility) and applies them only on **Save** behind a confirm modal, logging
  each as a `historial` event; internal notes are editable (`updateTicketNote`). The context panels
  (`ContextPanel` / `GroupContextPanel`) use `PanelLista.tsx`: `PanelProfile`, `PanelSection`, `PanelLista` + `ConvHistorialRow` + `TicketCard` (soft
  rounded blocks without lines, black text, titles never in capitals).

- **Production writes** (`WriteProposal.tsx`, `lib/data-writes.ts`): under a report, the change Claude proposed. Admins rehearse it and go through three steps in the page (no modals), the last one with a typed phrase and their password via `reauthenticateWithCredential`. All checks are server-side (`stepProblem` in functions); this only shows the state. Connection, permissions, switch and log are in `AnalizadorTab`, where installing on the Pi asks for the password the same way (`confirmPassword` in `lib/auth.tsx`).
- **Investigations** (`InvestigationPanel`, mounted by `ConversationView`) open from the "Investigar" button next
  to "Enviar", which always goes to the form, as a side panel next to the chat, resizable by dragging
  (`useColumnWidth`), taking the context panel's place while open. Opening a chat remounts the view, so each chat's
  panel (open or not, its view, the half-written form) is kept in a module-level map in `InvestigationPanel`, until
  the page reloads. Each investigation keeps who the chat was with (`source`) and the messages sent to the analyzer
  (`investigations/{id}/sent/messages`), frozen at request time. The context panels have a button that opens the chat's list (`InvestigationsButton`). Below 1280px there's no room, so it covers the chat until closed. A single column, one view at a time: the saved list (the same `InvestigationRow` as the `/investigaciones` page, its search and filters, and marks for a backlog ticket and a production write, from `backlogItem` and `productionWrite` on the investigation), the form, or one
  investigation, which opens with its verdict and suggested reply. The steps an investigation takes
  are never listed: only a phase and Claude's mascot acting it out (`InvestigatorMascot`, keyframes in `globals.css`). The form asks which condominiums the case is about (`CondominiumPicker`): the chat's own and its group's, searchable, several allowed, and a name can be typed if it isn't on the list. Files:
  attachments on marked messages go along by themselves, and the agent can add more, uploaded to
  `investigaciones/{uid}/`, which the client can't read. `investigationFileKind` (shared) decides what
  can be analyzed, for the console and the server alike. The
  `/investigaciones` page opens with the analyzer's state and the totals per conclusion (`useInvestigationStats`,
  Firestore counts, so over every investigation and not only the loaded page), and lists all of them across chats; its "Ir al chat" links to
  `/inbox?c=<convId>&inv=<id>`, which opens that report in the tab, where the reply can be used.

## Notes

- Static export means **no server runtime** — everything is client-side Firebase.
- StrictMode double-invokes effects in dev.
- Desktop push: `messaging.ts` + service worker at `public/firebase-messaging-sw.js`
  (notification tag `convId_msgId` → stacking); disabled under emulators.
- **Installable PWA:** `public/manifest.json` (standalone, start `/inbox`, plum `#2C1C2C`),
  `appleWebApp.statusBarStyle: 'black-translucent'` + **plum** safe-area strips (iOS draws the
  clock in white — strips must stay dark) so content never underlaps the iOS status bar. Icon set in `public/` is generated from the master logo (transparent corners
  for favicon/PWA `any`, full-bleed plum for maskable/apple-touch) — regenerate from
  `logo/aditum-chat-logo-master-2048.png`, don't hand-edit.
- Mobile (≤640px) forces 16px font on inputs (`globals.css`) to kill the iOS focus zoom.
- **Touch targets:** the `touch:` variant (`globals.css`, `(hover: none)`) grows small controls for a
  finger (`touch:min-h-10`) and leaves the desktop layout alone. Long help goes under the field, not
  in its placeholder, which gets cut on a phone.
- **EquipoTab row actions:** key = reset password (server generates it via `manageTeam
  resetPassword`; show-once modal with copy), trash = delete agent (`eliminar`; hidden on your own
  row). Both use the inline Sí/No confirm pattern.
- Run `pnpm --filter @aditum-chat/dashboard typecheck` after edits (prefix the nvm PATH).
- Regenerating the hosting export corrupts a running dev server — see root `CLAUDE.md` gotcha.
