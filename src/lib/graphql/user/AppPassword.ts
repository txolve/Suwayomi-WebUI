/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import gql from 'graphql-tag';

export const GET_APP_PASSWORDS = gql`
    query GET_APP_PASSWORDS($includeRevoked: Boolean) {
        appPasswords(includeRevoked: $includeRevoked) {
            id
            name
            createdAt
            lastUsedAt
            revoked
        }
    }
`;

export const CREATE_APP_PASSWORD = gql`
    mutation CREATE_APP_PASSWORD($input: CreateAppPasswordInput!) {
        createAppPassword(input: $input) {
            clientMutationId
            appPassword {
                id
                name
                createdAt
                lastUsedAt
                revoked
            }
            token
        }
    }
`;

export const REVOKE_APP_PASSWORD = gql`
    mutation REVOKE_APP_PASSWORD($input: RevokeAppPasswordInput!) {
        revokeAppPassword(input: $input) {
            clientMutationId
            appPasswords {
                id
                name
                createdAt
                lastUsedAt
                revoked
            }
        }
    }
`;
