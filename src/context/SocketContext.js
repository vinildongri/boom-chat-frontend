import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext(null);

const SOCKET_URL = (process.env.REACT_APP_SOCKET_URL || 'http://localhost:5000')
  .trim()
  .replace(/\/+$/, '');

const TYPING_TIMEOUT_MS = 3500;

function normalizeOnlineUsers(payload) {
  const rawList = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.users)
    ? payload.users
    : Array.isArray(payload?.onlineUsers)
    ? payload.onlineUsers
    : [];

  const seen = new Set();
  const normalized = [];

  for (const item of rawList) {
    if (!item) continue;
    const isString = typeof item === 'string';
    const userId = isString
      ? item
      : String(item.userId || item._id || item.id || item.username || '');
    if (!userId || seen.has(userId)) continue;
    seen.add(userId);
    normalized.push({
      id: userId,
      _id: userId,
      username: isString
        ? item
        : item.username || item.name || item.email || 'User',
      email: isString ? '' : item.email || '',
    });
  }

  return normalized;
}

export function SocketProvider({ children }) {
  const { token, user, isAuthenticated } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState('disconnected');
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [typingUsers, setTypingUsers] = useState([]);
  const [socketError, setSocketError] = useState('');

  const activeRoomRef = useRef(null);
  const currentUserIdRef = useRef(null);
  const socketRef = useRef(null);
  const typingTimersRef = useRef(new Map());

  useEffect(() => {
    currentUserIdRef.current = user?.id ? String(user.id) : null;
  }, [user]);

  const clearTypingUsers = useCallback(() => {
    typingTimersRef.current.forEach((timerId) => clearTimeout(timerId));
    typingTimersRef.current.clear();
    setTypingUsers([]);
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !token) {
      socketRef.current = null;
      setSocket(null);
      setConnectionStatus('disconnected');
      setOnlineUsers([]);
      activeRoomRef.current = null;
      clearTypingUsers();
      return undefined;
    }

    setConnectionStatus('connecting');

    const socketInstance = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    const handleConnect = () => {
      setConnectionStatus('connected');
      // Re-join active room automatically after reconnect.
      if (activeRoomRef.current) {
        socketInstance.emit('joinRoom', { roomId: activeRoomRef.current });
      }
    };

    const handleDisconnect = () => {
      setConnectionStatus('disconnected');
    };

    const handleConnectError = () => {
      setConnectionStatus('error');
    };

    const handleReconnectAttempt = () => {
      setConnectionStatus('connecting');
    };

    const handleSocketError = (payload) => {
      const message =
        typeof payload === 'string'
          ? payload
          : payload?.message || payload?.error || 'Socket error occurred.';
      setSocketError(message);
    };

    const handleOnlineUsers = (payload) => {
      if (
        payload &&
        !Array.isArray(payload) &&
        payload.roomId &&
        activeRoomRef.current &&
        String(payload.roomId) !== String(activeRoomRef.current)
      ) {
        return;
      }
      setOnlineUsers(normalizeOnlineUsers(payload));
    };

    const handleTyping = (payload) => {
      if (!payload) return;
      const roomId = payload.roomId || payload.room;
      if (
        roomId &&
        activeRoomRef.current &&
        String(roomId) !== String(activeRoomRef.current)
      ) {
        return;
      }

      const senderObj = payload.user || payload.sender || null;
      const senderId = String(
        payload.userId || senderObj?._id || senderObj?.id || payload.username || ''
      );
      const username =
        payload.username || senderObj?.username || senderObj?.name || 'Someone';
      const isTyping =
        typeof payload.isTyping === 'boolean'
          ? payload.isTyping
          : Boolean(payload.typing);

      if (!senderId || (currentUserIdRef.current && senderId === currentUserIdRef.current)) {
        return;
      }

      const existingTimer = typingTimersRef.current.get(senderId);
      if (existingTimer) {
        clearTimeout(existingTimer);
        typingTimersRef.current.delete(senderId);
      }

      if (isTyping) {
        setTypingUsers((prev) => {
          if (prev.some((entry) => entry.id === senderId)) return prev;
          return [...prev, { id: senderId, username }];
        });

        const timeoutId = setTimeout(() => {
          typingTimersRef.current.delete(senderId);
          setTypingUsers((prev) => prev.filter((entry) => entry.id !== senderId));
        }, TYPING_TIMEOUT_MS);

        typingTimersRef.current.set(senderId, timeoutId);
      } else {
        setTypingUsers((prev) => prev.filter((entry) => entry.id !== senderId));
      }
    };

    socketInstance.on('connect', handleConnect);
    socketInstance.on('disconnect', handleDisconnect);
    socketInstance.on('connect_error', handleConnectError);
    socketInstance.io.on('reconnect_attempt', handleReconnectAttempt);
    socketInstance.on('onlineUsers', handleOnlineUsers);
    socketInstance.on('typing', handleTyping);
    socketInstance.on('error', handleSocketError);

    socketRef.current = socketInstance;
    setSocket(socketInstance);

    return () => {
      socketInstance.off('connect', handleConnect);
      socketInstance.off('disconnect', handleDisconnect);
      socketInstance.off('connect_error', handleConnectError);
      socketInstance.io.off('reconnect_attempt', handleReconnectAttempt);
      socketInstance.off('onlineUsers', handleOnlineUsers);
      socketInstance.off('typing', handleTyping);
      socketInstance.off('error', handleSocketError);
      socketInstance.disconnect();
      socketRef.current = null;
      setSocket(null);
      setConnectionStatus('disconnected');
      setOnlineUsers([]);
      clearTypingUsers();
    };
  }, [isAuthenticated, token, clearTypingUsers]);

  const joinRoom = useCallback(
    (roomId) => {
      if (!roomId) return;
      const normalizedId = String(roomId);
      activeRoomRef.current = normalizedId;
      clearTypingUsers();
      setOnlineUsers([]);
      if (socketRef.current && socketRef.current.connected) {
        socketRef.current.emit('joinRoom', { roomId: normalizedId });
      }
    },
    [clearTypingUsers]
  );

  const leaveRoom = useCallback(
    (roomId) => {
      if (!roomId) return;
      const normalizedId = String(roomId);
      if (activeRoomRef.current === normalizedId) {
        activeRoomRef.current = null;
      }
      clearTypingUsers();
      if (socketRef.current && socketRef.current.connected) {
        socketRef.current.emit('leaveRoom', { roomId: normalizedId });
      }
    },
    [clearTypingUsers]
  );

  const clearSocketError = useCallback(() => {
    setSocketError('');
  }, []);

  const sendMessage = useCallback((roomId, text, onAck, replyTo = null) => {
    const trimmed = String(text || '').trim();
    if (!socketRef.current || !socketRef.current.connected || !roomId || !trimmed) {
      return false;
    }
    setSocketError('');
    const payload = {
      roomId: String(roomId),
      text: trimmed,
    };
    if (replyTo) {
      payload.replyTo = String(replyTo);
    }
    socketRef.current.emit('chatMessage', payload, (ack) => {
      if (ack?.error || ack?.ok === false) {
        const errMessage =
          ack?.error || ack?.message || 'Failed to send message.';
        setSocketError(errMessage);
      }
      if (typeof onAck === 'function') {
        onAck(ack);
      }
    });
    return true;
  }, []);

  const reactMessage = useCallback((roomId, messageId, emoji) => {
    if (!socketRef.current || !socketRef.current.connected || !roomId || !messageId || !emoji) {
      return false;
    }
    socketRef.current.emit('reactMessage', {
      roomId: String(roomId),
      messageId: String(messageId),
      emoji,
    });
    return true;
  }, []);

  const emitTyping = useCallback((roomId, isTyping) => {
    if (!socketRef.current || !socketRef.current.connected || !roomId) return;
    socketRef.current.emit('typing', {
      roomId: String(roomId),
      isTyping: Boolean(isTyping),
    });
  }, []);

  const markAsRead = useCallback((roomId) => {
    if (!socketRef.current || !socketRef.current.connected || !roomId) return;
    socketRef.current.emit('markAsRead', {
      roomId: String(roomId),
    });
  }, []);

  const value = useMemo(
    () => ({
      socket,
      isConnected: connectionStatus === 'connected',
      connectionStatus,
      onlineUsers,
      typingUsers,
      socketError,
      clearSocketError,
      joinRoom,
      leaveRoom,
      sendMessage,
      reactMessage,
      emitTyping,
      markAsRead,
      clearTypingUsers,
    }),
    [
      socket,
      connectionStatus,
      onlineUsers,
      typingUsers,
      socketError,
      clearSocketError,
      joinRoom,
      leaveRoom,
      sendMessage,
      reactMessage,
      emitTyping,
      markAsRead,
      clearTypingUsers,
    ]
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) {
    throw new Error('useSocket must be used within a SocketProvider.');
  }
  return ctx;
}
