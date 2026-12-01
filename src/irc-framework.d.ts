/**
 * Ambient (type-only) declaration for the untyped `irc-framework` dependency (P2-1).
 *
 * This module is the **single source of truth** for the IRC client contract
 * FateBot consumes. It is written in the ambient `declare module` form with
 * **no top-level import or export**, which keeps it a *global* declaration:
 * tsc resolves the bare `irc-framework` imports to this declaration (shadowing
 * the untyped `node_modules/irc-framework`), while Node's ESM/CJS runtime —
 * which never loads `.d.ts` files — still resolves the same bare name to the
 * real package. Typing and runtime therefore never collide.
 *
 * `src/types/irc.ts` re-exports these same type names, so existing
 * `import ... from '../types/irc'` call sites keep working unchanged; this
 * file is the definition, that file is just a type forwarder.
 *
 * Do NOT reintroduce a `paths` alias + a `.ts` *runtime* stub for this package:
 * tsx honours tsconfig `paths`, so a runtime stub hijacks the import at runtime
 * and `new IRC.Client()` builds an empty object whose instances have no
 * `on`/`connect`/`say`, crashing `bot-client.ts` on startup — the exact bug
 * that broke `npm run start`.
 */
declare module 'irc-framework' {
    /** Payload of the `raw` event (every IRC line sent or received). */
    export interface IrcRawEvent {
        line: string;
        /** True if the line came from the server, false if it was sent by us. */
        from_server: boolean;
    }

    /** Payload of the `message` event (aggregated privmsg/notice/action). */
    export interface IrcMessageEvent {
        type?: string;
        nick: string;
        target: string;
        message: string;
    }

    /** Payload of the `irc error` event (server ERR_* / ERROR numerics). */
    export interface IrcErrorEvent {
        error: string;
        reason?: string;
    }

    /** Payload of the `join` event. */
    export interface IrcJoinEvent {
        nick: string;
        ident?: string;
        hostname?: string;
        channel?: string;
    }

    /** Options accepted by `Client.connect()`. */
    export interface IrcConnectOptions {
        host: string;
        port: number;
        nick: string;
        username: string;
        gecos: string;
        tls: boolean;
        ssl: false | { rejectUnauthorized: boolean };
        rejectUnauthorized: boolean;
        auto_reconnect: boolean;
        account?: {
            account: string;
            password: string;
        };
    }

    /**
     * The minimal IRC client surface needed to send messages to users/channels.
     * Used by `CommandHandler` so it can be satisfied by a lightweight mock in
     * tests without the full {@link IrcClient}. Returns are typed `unknown` so
     * the contract stays deliberately loose about the library's real returns.
     */
    export interface MessageSender {
        say(target: string, message: string): unknown;
        notice(target: string, message: string): unknown;
    }

    /**
     * The subset of an `irc-framework` `Client` instance FateBot interacts with.
     * The library's client is an EventEmitter; `on` is typed loosely because
     * the library is untyped, while the handlers themselves receive typed payloads.
     */
    export interface IrcClient extends MessageSender {
        on(event: string, listener: (...args: never[]) => void): this;
        connect(options: IrcConnectOptions): void;
        join(channel: string): void;
        /** Gracefully disconnects: sends QUIT and ends the socket. */
        quit(message?: string): void;
    }

    const Client: new (options?: Partial<IrcConnectOptions>) => IrcClient;

    const ircFramework: { Client: typeof Client };
    export default ircFramework;
}
