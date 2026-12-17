/*
 * Copyright (C) Contributors to the Suwayomi project
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { useState } from 'react';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import ListItemIcon from '@mui/material/ListItemIcon';
import Stack from '@mui/material/Stack';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import VpnKeyIcon from '@mui/icons-material/VpnKey';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteIcon from '@mui/icons-material/Delete';
import AddIcon from '@mui/icons-material/Add';
import { useLingui } from '@lingui/react/macro';
import { requestManager } from '@/lib/requests/RequestManager.ts';
import { LoadingPlaceholder } from '@/base/components/feedback/LoadingPlaceholder.tsx';
import { EmptyViewAbsoluteCentered } from '@/base/components/feedback/EmptyViewAbsoluteCentered.tsx';
import { ListSubheader } from '@/base/components/lists/ListSubheader.tsx';
import { DEFAULT_FULL_FAB_HEIGHT, StyledFab } from '@/base/components/buttons/StyledFab.tsx';
import { Confirmation } from '@/base/AppAwaitableComponent.ts';
import { ClipBoardGuard } from '@/base/components/guard/ClipBoardGuard.tsx';
import { Notifications } from '@/base/notification/Notifications.ts';
import { copyToClipboard, getErrorMessage } from '@/lib/HelperFunctions.ts';
import { defaultPromiseErrorHandler } from '@/lib/DefaultPromiseErrorHandler.ts';
import { useAppTitle } from '@/features/navigation-bar/hooks/useAppTitle.ts';
import { dateTimeFormatter, epochToDate } from '@/base/utils/DateHelper.ts';

const formatTimestamp = (timestamp: string | null): string => {
    if (!timestamp) {
        return '';
    }
    const date = epochToDate(Number(timestamp));
    return date.isValid() ? dateTimeFormatter.format(date.toDate()) : '';
};

const CreateAppPasswordDialog = ({
    isOpen,
    onClose,
    onNameChange,
    onCreate,
    name,
    isCreating,
}: {
    isOpen: boolean;
    onClose: () => void;
    onNameChange: (name: string) => void;
    onCreate: () => void;
    name: string;
    isCreating: boolean;
}) => {
    const { t } = useLingui();

    return (
        <Dialog open={isOpen} onClose={onClose} fullWidth>
            <DialogTitle>{t`Create app password`}</DialogTitle>
            <DialogContent>
                <TextField
                    autoFocus
                    margin="dense"
                    label={t`Name`}
                    type="text"
                    fullWidth
                    variant="standard"
                    value={name}
                    onChange={(e) => onNameChange(e.target.value)}
                />
                <Typography variant="caption" color="textSecondary" sx={{ mt: 1 }}>
                    {t`Give the credential a recognizable name, e.g. "Mihon on Pixel"`}
                </Typography>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} disabled={isCreating}>
                    {t`Cancel`}
                </Button>
                <Button onClick={onCreate} disabled={isCreating || !name.trim()}>
                    {t`Create`}
                </Button>
            </DialogActions>
        </Dialog>
    );
};

const ShowTokenDialog = ({
    isOpen,
    onClose,
    token,
    name,
}: {
    isOpen: boolean;
    onClose: () => void;
    token: string;
    name: string;
}) => {
    const { t } = useLingui();

    return (
        <Dialog open={isOpen} onClose={onClose} fullWidth>
            <DialogTitle>{t`App password created`}</DialogTitle>
            <DialogContent>
                <Stack sx={{ gap: 1, pt: 1 }}>
                    <Typography variant="body2" color="textSecondary">
                        {t`This is the only time the full password is shown. Copy it into your reader app now — it cannot be viewed again.`}
                    </Typography>
                    <Stack sx={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                        <TextField
                            fullWidth
                            variant="outlined"
                            size="small"
                            value={token}
                            slotProps={{ input: { readOnly: true } }}
                        />
                        <ClipBoardGuard>
                            <IconButton
                                onClick={() => {
                                    copyToClipboard(token);
                                    Notifications.success(t`Copied to clipboard`);
                                }}
                            >
                                <ContentCopyIcon />
                            </IconButton>
                        </ClipBoardGuard>
                    </Stack>
                    <Typography variant="caption" color="textSecondary">
                        {t`Enter it in your reader app as the password (the username field can be anything, e.g. "${name}")`}
                    </Typography>
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>{t`Done`}</Button>
            </DialogActions>
        </Dialog>
    );
};

export function AppPasswords() {
    const { t } = useLingui();

    useAppTitle(t`App passwords`);

    const { data, loading, error, refetch } = requestManager.useGetAppPasswords(false);
    const [createAppPassword, { loading: isCreating }] = requestManager.useCreateAppPassword();
    const [revokeAppPassword, { loading: isRevoking }] = requestManager.useRevokeAppPassword();

    const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
    const [newPasswordName, setNewPasswordName] = useState('');
    const [issuedToken, setIssuedToken] = useState<{ token: string; name: string } | null>(null);

    const appPasswords = data?.appPasswords ?? [];

    if (loading) {
        return <LoadingPlaceholder />;
    }

    if (error) {
        return (
            <EmptyViewAbsoluteCentered
                message={t`Unable to load app passwords`}
                messageExtra={getErrorMessage(error)}
                retry={() => {
                    refetch().catch(defaultPromiseErrorHandler('AppPasswords::refetch'));
                }}
            />
        );
    }

    const doCreate = async () => {
        try {
            const { data: result } = await createAppPassword({
                variables: { input: { name: newPasswordName.trim() } },
            });
            if (result?.createAppPassword?.token) {
                setIsCreateDialogOpen(false);
                setNewPasswordName('');
                setIssuedToken({ token: result.createAppPassword.token, name: newPasswordName.trim() });
                refetch().catch(defaultPromiseErrorHandler('AppPasswords::create::refetch'));
            }
        } catch (e) {
            Notifications.error(t`Could not create app password`, getErrorMessage(e));
        }
    };

    const doRevoke = async (id: number, name: string) => {
        try {
            await Confirmation.show({
                title: t`Are you sure?`,
                message: t`You are about to revoke "${name}". Reader apps using it will stop working.`,
            });
        } catch (_) {
            return; // user cancelled the confirmation
        }

        try {
            await revokeAppPassword({ variables: { input: { id } } });
            refetch().catch(defaultPromiseErrorHandler('AppPasswords::revoke::refetch'));
        } catch (e) {
            Notifications.error(t`Could not revoke app password`, getErrorMessage(e));
        }
    };

    return (
        <Box sx={{ pb: DEFAULT_FULL_FAB_HEIGHT }}>
            <List sx={{ pt: 0 }}>
                <ListSubheader component="div">
                    {t`App passwords let reader apps (Mihon, KOReader, …) log in to your account. They have the same permissions as your account.`}
                </ListSubheader>
                {appPasswords.length === 0 && (
                    <ListItem>
                        <ListItemText
                            primary={t`No app passwords yet`}
                            secondary={t`Create one to connect a reader app`}
                        />
                    </ListItem>
                )}
                {appPasswords.map((appPassword, index) => (
                    <Box key={appPassword.id}>
                        <ListItem
                            secondaryAction={
                                <IconButton
                                    disabled={isRevoking}
                                    onClick={() => doRevoke(appPassword.id, appPassword.name)}
                                >
                                    <DeleteIcon />
                                </IconButton>
                            }
                        >
                            <ListItemIcon>
                                <VpnKeyIcon />
                            </ListItemIcon>
                            <ListItemText
                                primary={appPassword.name}
                                secondary={
                                    <>
                                        {t`Created`}: {formatTimestamp(appPassword.createdAt)}
                                        {appPassword.lastUsedAt && (
                                            <>
                                                {' — '}
                                                {t`Last used`}: {formatTimestamp(appPassword.lastUsedAt)}
                                            </>
                                        )}
                                    </>
                                }
                            />
                        </ListItem>
                        {index !== appPasswords.length - 1 && <Divider />}
                    </Box>
                ))}
            </List>

            <StyledFab
                variant="extended"
                color="primary"
                sx={{ gap: 1 }}
                onClick={() => setIsCreateDialogOpen(true)}
            >
                <AddIcon />
                {t`Create`}
            </StyledFab>

            <CreateAppPasswordDialog
                isOpen={isCreateDialogOpen}
                onClose={() => setIsCreateDialogOpen(false)}
                onNameChange={setNewPasswordName}
                onCreate={() => void doCreate()}
                name={newPasswordName}
                isCreating={isCreating}
            />

            {issuedToken && (
                <ShowTokenDialog
                    isOpen={!!issuedToken}
                    onClose={() => setIssuedToken(null)}
                    token={issuedToken.token}
                    name={issuedToken.name}
                />
            )}
        </Box>
    );
}
