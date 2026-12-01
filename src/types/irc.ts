/**
 * Project-facing types for the `irc-framework` client surface.
 *
 * The *definition* of this contract lives in `src/irc-framework.d.ts` (the
 * single source of truth for the untyped dependency — see that file's header
 * for why it must be a top-level ambient `.d.ts` and not a runtime stub /
 * `paths` alias). This module simply re-exports the same type names so existing
 * `import ... from '../types/irc'` call sites keep working unchanged.
 *
 * Every re-export here is **type-only**: there is no runtime payload and no
 * emitted code, so this file has zero effect on Node / vitest runtime.
 */
export type {
    IrcClient,
    IrcConnectOptions,
    IrcErrorEvent,
    IrcJoinEvent,
    IrcMessageEvent,
    IrcRawEvent,
    MessageSender,
} from 'irc-framework';
