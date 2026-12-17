/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useMemo, useSyncExternalStore } from 'react';
import { AppStorage } from '@/lib/storage/AppStorage.ts';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { assertIsDefined } from '@/base/Asserts.ts';
import type { DecodedJwt, TokenPayload } from '@/features/authentication/Auth.types.ts';
import { epochToDate } from '@/base/utils/DateHelper.ts';
import { d } from 'koration';
import { getUniqueId } from '@/lib/HelperFunctions.ts';

export class AuthManager {
    static readonly REFRESH_TOKEN_KEY = 'auth-refresh-token';

    private static notifierValue: string = '';

    private static subscribers = new Map<string, () => void>();

    private static accessToken: TokenPayload | null = null;

    private static authInitialized: boolean = false;

    private static authRequired: boolean | null = null;

    private static refreshingToken: boolean = false;

    /** The server's auth mode (e.g. "OIDC", "UI_LOGIN"), learned from the public aboutServer query at init. */
    private static authMode: string | null = null;

    /** Marks that the current location already went through an OIDC re-auth attempt. */
    private static readonly REAUTH_MARKER = 'reauth';

    private static subscribe(callback: () => void): () => void {
        const key = getUniqueId();
        this.subscribers.set(key, callback);

        return () => this.unsubscribe(key);
    }

    private static unsubscribe(key: string): void {
        this.subscribers.delete(key);
    }

    private static notify(): void {
        this.notifierValue = getUniqueId();
        this.subscribers.forEach((callback) => callback());
    }

    static useSession(): {
        accessToken: typeof AuthManager.accessToken;
        refreshToken: ReturnType<typeof AuthManager.getRefreshToken>;
        isAuthRequired: typeof AuthManager.authRequired;
        isInitialized: typeof AuthManager.authInitialized;
        isRefreshingToken: typeof AuthManager.refreshingToken;
    } {
        useSyncExternalStore(AuthManager.subscribe.bind(AuthManager), () => this.notifierValue);

        return useMemo(
            () => ({
                accessToken: AuthManager.accessToken,
                refreshToken: AuthManager.getRefreshToken(),
                isAuthRequired: AuthManager.authRequired,
                isInitialized: AuthManager.authInitialized,
                isRefreshingToken: AuthManager.refreshingToken,
            }),
            [
                AuthManager.accessToken,
                AuthManager.getRefreshToken(),
                AuthManager.authRequired,
                AuthManager.authInitialized,
                AuthManager.refreshingToken,
            ],
        );
    }

    static useIsAuthenticated(): boolean {
        const { isAuthRequired, accessToken, refreshToken } = AuthManager.useSession();

        return !isAuthRequired || (isAuthRequired && (!!accessToken || !!refreshToken));
    }

    static isAuthInitialized(): boolean {
        return AuthManager.authInitialized;
    }

    static isAuthRequired(): boolean | null {
        return AuthManager.authRequired;
    }

    static isRefreshingToken(): boolean {
        return AuthManager.refreshingToken;
    }

    static isAccessTokenExpired(): boolean {
        return (
            Date.now() >= (AuthManager.accessToken?.expireTimestamp ?? Date.now()) - d(30).seconds.inWholeMilliseconds
        );
    }

    static shouldRefreshAccessToken(): boolean {
        return (
            !!AuthManager.isAuthRequired() &&
            !!AuthManager.getRefreshToken() &&
            !AuthManager.isRefreshingToken() &&
            AuthManager.isAccessTokenExpired()
        );
    }

    static getAccessToken(): string | null {
        return AuthManager.accessToken?.token ?? null;
    }

    static getRefreshToken(): string | null {
        return AppStorage.local.getItemParsed(AuthManager.REFRESH_TOKEN_KEY, null);
    }

    static getTokens(): { accessToken: string | null; refreshToken: string | null } {
        return {
            accessToken: AuthManager.getAccessToken(),
            refreshToken: AuthManager.getRefreshToken(),
        };
    }

    static setAuthInitialized(value: boolean): void {
        AuthManager.authInitialized = value;
        AuthManager.notify();
    }

    static setAuthRequired(value: boolean | null): void {
        AuthManager.authRequired = value;
        AuthManager.notify();
    }

    static setIsRefreshingToken(value: boolean): void {
        AuthManager.refreshingToken = value;
        AuthManager.notify();
    }

    private static decodeToken<T extends object>(token: string): DecodedJwt<T> {
        const parts = token.split('.');

        if (parts.length !== 3) {
            throw new Error('Invalid JWT');
        }

        // oxlint-disable-next-line unicorn/consistent-function-scoping
        const decode = (part: string) => {
            const base64 = part.replaceAll('-', '+').replaceAll('_', '/');

            const json = decodeURIComponent(
                atob(base64)
                    .split('')
                    .map((char) => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`)
                    .join(''),
            );

            return JSON.parse(json);
        };

        return {
            header: decode(parts[0]),
            payload: decode(parts[1]),
        };
    }

    static setAccessToken(token: string): void {
        const {
            payload: { exp },
        } = AuthManager.decodeToken(token);

        assertIsDefined(exp);

        AuthManager.accessToken = {
            token,
            expireTimestamp: epochToDate(exp).valueOf(),
        };
        AuthManager.notify();
    }

    static setRefreshToken(token: string): void {
        AppStorage.local.setItem(AuthManager.REFRESH_TOKEN_KEY, token);
        AuthManager.notify();
    }

    static setTokens(accessToken: string, refreshToken: string): void {
        AuthManager.setAccessToken(accessToken);
        AuthManager.setRefreshToken(refreshToken);
    }

    static removeAccessToken(): void {
        AuthManager.accessToken = null;
        AuthManager.notify();
    }

    static removeRefreshToken(): void {
        AppStorage.local.setItem(AuthManager.REFRESH_TOKEN_KEY, undefined);
        AuthManager.notify();
    }

    static removeTokens(): void {
        AuthManager.removeAccessToken();
        AuthManager.removeRefreshToken();
    }

    static shouldQueueRequests(): boolean {
        const isLoginRequired = AuthManager.isAuthRequired() === true && AuthManager.getAccessToken() === null;

        return !AuthManager.isAuthInitialized() || AuthManager.isRefreshingToken() || isLoginRequired;
    }

    /**
     * Sets the server's auth mode (from the public aboutServer query).
     * Used to decide whether an expired session should trigger an OIDC re-auth redirect,
     * and by the login page to offer the SSO button; notifies so mounted screens
     * re-render when the asynchronously-learned mode arrives.
     */
    static setAuthMode(authMode: string | null): void {
        AuthManager.authMode = authMode;
        AuthManager.notify();
    }

    static getAuthMode(): string | null {
        return AuthManager.authMode;
    }

    static isOidcAuthMode(): boolean {
        return AuthManager.authMode === 'OIDC';
    }

    /**
     * Redirects the browser to the server's OIDC login endpoint to silently re-authenticate
     * (the IdP session is typically still alive, making this invisible to the user).
     * The current route is preserved via the redirect param so the user returns where they were.
     *
     * Loop protection: if this location already carries the reauth marker, we've already tried
     * once - bail out by throwing so callers surface the auth error instead of redirecting again.
     */
    static redirectToOidcLogin(): never {
        const currentUrl = new URL(window.location.href);
        if (currentUrl.searchParams.has(AuthManager.REAUTH_MARKER)) {
            throw new Error('OIDC re-authentication failed');
        }

        // remember the route without the marker as the post-login landing spot
        const targetRoute = `${window.location.pathname}${window.location.search}`;
        const loginUrl = requestManager.getValidUrlFor(`oidc/login?redirect=${encodeURIComponent(targetRoute)}`);

        // mark this location so a failing round trip doesn't send us straight back
        window.history.replaceState(
            null,
            '',
            `${targetRoute}${targetRoute.includes('?') ? '&' : '?'}${AuthManager.REAUTH_MARKER}=1`,
        );

        window.location.assign(loginUrl);
        // never resolves - the browser navigates away
        // eslint-disable-next-line no-throw-literal
        throw new Error('Redirecting to OIDC login');
    }
}
