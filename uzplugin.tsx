/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { OptionType } from "@utils/types";
import { Menu, React, useState } from "@webpack/common";
import { openModal, ModalRoot, ModalHeader, ModalContent, ModalCloseButton } from "@utils/modal";
import { Text, Flex } from "@webpack/common";

// ─── Storage ────────────────────────────────────────────────────────────────

interface NickEntry {
    nick: string;
    date: number; // timestamp ms
    guildId: string;
    guildName: string;
}

type NickStore = Record<string, NickEntry[]>; // userId → entries

const STORE_KEY = "NickHistory_data";

function loadStore(): NickStore {
    try {
        const raw = localStorage.getItem(STORE_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch {
        return {};
    }
}

function saveStore(store: NickStore) {
    try {
        localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch {}
}

function recordNick(userId: string, nick: string, guildId: string, guildName: string) {
    const store = loadStore();
    if (!store[userId]) store[userId] = [];

    const entries = store[userId];
    // Don't save duplicate consecutive nicks in the same guild
    const lastInGuild = [...entries].reverse().find(e => e.guildId === guildId);
    if (lastInGuild?.nick === nick) return;

    entries.push({ nick, date: Date.now(), guildId, guildName });

    // Keep max 100 entries per user
    if (entries.length > 100) store[userId] = entries.slice(-100);

    saveStore(store);
}

function getNickHistory(userId: string): NickEntry[] {
    const store = loadStore();
    return store[userId] ?? [];
}

function clearUserHistory(userId: string) {
    const store = loadStore();
    delete store[userId];
    saveStore(store);
}

// ─── Modal ───────────────────────────────────────────────────────────────────

function NickHistoryModal({ userId, username, onClose }: { userId: string; username: string; onClose(): void; }) {
    const [entries, setEntries] = useState(() => getNickHistory(userId));

    const grouped: Record<string, NickEntry[]> = {};
    for (const e of entries) {
        if (!grouped[e.guildId]) grouped[e.guildId] = [];
        grouped[e.guildId].push(e);
    }

    function handleClear() {
        clearUserHistory(userId);
        setEntries([]);
    }

    const styles: Record<string, React.CSSProperties> = {
        header: {
            padding: "16px 20px 0",
            display: "flex",
            flexDirection: "column",
            gap: 4,
        },
        title: {
            fontSize: 18,
            fontWeight: 700,
            color: "var(--header-primary)",
        },
        subtitle: {
            fontSize: 13,
            color: "var(--text-muted)",
        },
        content: {
            padding: "12px 20px 20px",
            maxHeight: 420,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 16,
        },
        guildSection: {
            display: "flex",
            flexDirection: "column",
            gap: 6,
        },
        guildName: {
            fontSize: 11,
            fontWeight: 700,
            textTransform: "uppercase" as const,
            letterSpacing: "0.05em",
            color: "var(--text-muted)",
            marginBottom: 2,
        },
        entry: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "var(--background-secondary)",
            borderRadius: 6,
            padding: "8px 12px",
        },
        nick: {
            fontSize: 14,
            fontWeight: 500,
            color: "var(--header-primary)",
        },
        date: {
            fontSize: 12,
            color: "var(--text-muted)",
        },
        empty: {
            textAlign: "center" as const,
            color: "var(--text-muted)",
            padding: "32px 0",
            fontSize: 14,
        },
        clearBtn: {
            marginTop: 8,
            padding: "6px 14px",
            borderRadius: 4,
            border: "none",
            background: "var(--button-danger-background)",
            color: "white",
            fontSize: 13,
            cursor: "pointer",
            alignSelf: "flex-end",
        },
    };

    return (
        <ModalRoot size="small" onClose={onClose}>
            <div style={styles.header}>
                <div style={styles.title}>📋 Nick History</div>
                <div style={styles.subtitle}>{username}</div>
            </div>
            <div style={styles.content}>
                {entries.length === 0 ? (
                    <div style={styles.empty}>אין היסטוריה עדיין לאוזר הזה</div>
                ) : (
                    <>
                        {Object.entries(grouped).map(([guildId, gEntries]) => (
                            <div key={guildId} style={styles.guildSection}>
                                <div style={styles.guildName}>{gEntries[0].guildName}</div>
                                {[...gEntries].reverse().map((e, i) => (
                                    <div key={i} style={styles.entry}>
                                        <span style={styles.nick}>{e.nick}</span>
                                        <span style={styles.date}>
                                            {new Date(e.date).toLocaleDateString("he-IL", {
                                                day: "2-digit",
                                                month: "2-digit",
                                                year: "2-digit",
                                                hour: "2-digit",
                                                minute: "2-digit",
                                            })}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        ))}
                        <button style={styles.clearBtn} onClick={handleClear}>
                            🗑️ נקה היסטוריה
                        </button>
                    </>
                )}
            </div>
        </ModalRoot>
    );
}

// ─── Context Menu Patch ───────────────────────────────────────────────────────

const userContextMenuPatch: NavContextMenuPatchCallback = (children, { user, guildMember }) => {
    if (!user) return;

    const username = guildMember?.nick ?? user.globalName ?? user.username;

    children.push(
        <Menu.MenuItem
            id="nick-history"
            label="📋 Nick History"
            action={() =>
                openModal(props => (
                    <NickHistoryModal
                        userId={user.id}
                        username={username}
                        onClose={props.onClose}
                    />
                ))
            }
        />
    );
};

// ─── Plugin ───────────────────────────────────────────────────────────────────

const settings = definePluginSettings({
    trackAllGuilds: {
        type: OptionType.BOOLEAN,
        description: "עקוב אחרי ניקניימים בכל השרתים",
        default: true,
    },
});

export default definePlugin({
    name: "NickHistory",
    description: "שומר היסטוריה של ניקניימים של משתמשים ומציג אותה בתפריט הימני",
    authors: [{ name: "You", id: 0n }],
    settings,

    contextMenus: {
        "user-context": userContextMenuPatch,
        "user-profile-actions": userContextMenuPatch,
    },

    // Hook into member updates to auto-record nick changes
    flux: {
        GUILD_MEMBER_UPDATE({ guildId, nick, user, guild }: any) {
            if (!user || !nick) return;
            const guildName = guild?.name ?? guildId;
            recordNick(user.id, nick, guildId, guildName);
        },
    },
});