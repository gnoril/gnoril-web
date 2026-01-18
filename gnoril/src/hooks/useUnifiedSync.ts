import { useEffect, useRef, useState, useCallback } from 'react';
import { API_BASE_URL } from '@/stores/authStore';

export interface WSMessage {
    type: 'create' | 'update' | 'delete' | 'ack' | 'sync' | 'error';
    entity?: 'note' | 'annotation' | 'chat' | 'progress' | 'settings';
    action?: 'create' | 'update' | 'delete';
    entityId?: string;
    bookId?: string; // Added for global routing
    data?: any;
    error?: string;
}

interface UseUnifiedSyncOptions {
    // bookId removed - connection is global
    onSync?: (message: WSMessage) => void;
    onAck?: (message: WSMessage) => void;
    enabled?: boolean;
}

const WS_BASE_URL = API_BASE_URL.replace(/^http/, 'ws');

export function useUnifiedSync({ onSync, onAck, enabled = true }: UseUnifiedSyncOptions) {
    const [connected, setConnected] = useState(false);
    const [lastMessage, setLastMessage] = useState<WSMessage | null>(null);
    const wsRef = useRef<WebSocket | null>(null);
    const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const reconnectAttempts = useRef(0);
    const maxReconnectAttempts = 5;

    // Use refs for callbacks to avoid re-connecting when they change
    const onSyncRef = useRef(onSync);
    const onAckRef = useRef(onAck);

    useEffect(() => {
        onSyncRef.current = onSync;
        onAckRef.current = onAck;
    }, [onSync, onAck]);

    const connect = useCallback(() => {
        const token = localStorage.getItem('access_token');
        if (!enabled || !token) return;

        // Close existing connection securely
        if (wsRef.current) {
            const temp = wsRef.current;
            wsRef.current = null;
            temp.close();
        }

        // Global connection, no book_id param
        const wsUrl = `${WS_BASE_URL}/ws/sync?token=${encodeURIComponent(token)}`;

        // Create WebSocket
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        // Reset reconnect attempts ONLY after stable connection (5s)
        const stableConnectionTimer = setTimeout(() => {
            if (ws.readyState === WebSocket.OPEN && ws === wsRef.current) {
                reconnectAttempts.current = 0;
            }
        }, 5000);

        ws.onopen = () => {
            if (ws !== wsRef.current) return;
            console.log('[UnifiedSync] WebSocket connected');
            setConnected(true);
        };

        ws.onmessage = (event) => {
            if (ws !== wsRef.current) return;
            try {
                const message: WSMessage = JSON.parse(event.data);
                setLastMessage(message);

                if (message.type === 'sync' && onSyncRef.current) {
                    onSyncRef.current(message);
                } else if (message.type === 'ack' && onAckRef.current) {
                    onAckRef.current(message);
                } else if (message.type === 'error') {
                    console.error('[UnifiedSync] Server error:', message.error);
                }
            } catch (e) {
                console.error('[UnifiedSync] Failed to parse message:', e);
            }
        };

        ws.onclose = (event) => {
            // Ignore events from stale sockets
            if (ws !== wsRef.current) return;

            clearTimeout(stableConnectionTimer);
            console.log('[UnifiedSync] WebSocket closed:', event.code, event.reason);
            setConnected(false);
            wsRef.current = null;

            // Reconnect with exponential backoff
            if (enabled && reconnectAttempts.current < maxReconnectAttempts) {
                const delay = Math.min(1000 * Math.pow(2, reconnectAttempts.current), 30000);
                console.log(`[UnifiedSync] Reconnecting in ${delay}ms...`);
                reconnectTimeoutRef.current = setTimeout(() => {
                    reconnectAttempts.current++;
                    connect();
                }, delay);
            }
        };

        ws.onerror = (error) => {
            if (ws !== wsRef.current) return;
            console.error('[UnifiedSync] WebSocket error:', error);
        };
    }, [enabled]);

    // Connect on mount / when dependencies change
    useEffect(() => {
        connect();

        return () => {
            if (reconnectTimeoutRef.current) {
                clearTimeout(reconnectTimeoutRef.current);
            }
            if (wsRef.current) {
                const temp = wsRef.current;
                wsRef.current = null;
                temp.close();
            }
        };
    }, [connect]);

    // Send generic message
    const send = useCallback((message: WSMessage) => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify(message));
            return true;
        }
        console.warn('[UnifiedSync] WebSocket not connected, falling back to REST');
        return false;
    }, []);

    // Convenience methods mapping to new protocol
    // NOTE: For Note creation, we used to send { note: ... }. Now we send { entity: 'note', type: 'create', data: ... }

    // Notes
    const createNote = useCallback((bookId: string, note: { title: string; content: string }) => {
        // Backend expects 'data' to contain the fields
        return send({ type: 'create', entity: 'note', bookId, data: note });
    }, [send]);

    const updateNote = useCallback((bookId: string, noteId: string, changes: { title?: string; content?: string }) => {
        return send({ type: 'update', entity: 'note', bookId, entityId: noteId, data: changes });
    }, [send]);

    const deleteNote = useCallback((bookId: string, noteId: string) => {
        return send({ type: 'delete', entity: 'note', bookId, entityId: noteId });
    }, [send]);

    // Annotations
    const createAnnotation = useCallback((bookId: string, annotation: any) => {
        return send({ type: 'create', entity: 'annotation', bookId, data: annotation });
    }, [send]);

    const deleteAnnotation = useCallback((bookId: string, annotationId: string) => {
        return send({ type: 'delete', entity: 'annotation', bookId, entityId: annotationId });
    }, [send]);

    // Progress
    const updateProgress = useCallback((bookId: string, progress: any) => {
        // Usually update
        return send({ type: 'update', entity: 'progress', bookId, data: progress });
    }, [send]);


    return {
        connected,
        lastMessage,
        send,
        createNote,
        updateNote,
        deleteNote,
        createAnnotation,
        deleteAnnotation,
        updateProgress,
        reconnect: connect
    };
}
