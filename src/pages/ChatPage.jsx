import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  Drawer,
  IconButton,
  Snackbar,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import ChatOutlinedIcon from '@mui/icons-material/ChatOutlined';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import MarkEmailUnreadOutlinedIcon from '@mui/icons-material/MarkEmailUnreadOutlined';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import apiClient, { getApiErrorMessage } from '../api/apiClient';
import AccountSettingsDialog from '../components/AccountSettingsDialog';
import ChatRoom from '../components/ChatRoom';
import ContactInfoDrawer from '../components/ContactInfoDrawer';
import CreateRoomDialog from '../components/CreateRoomDialog';
import DiscoverGroupsDialog from '../components/DiscoverGroupsDialog';
import GroupInfoDrawer from '../components/GroupInfoDrawer';
import OnlineUsersList from '../components/OnlineUsersList';
import RoomSidebar from '../components/RoomSidebar';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useThemeMode } from '../context/ThemeModeContext';
import {
  deleteCachedRoomMessages,
  getCachedRooms,
  setCachedRooms,
} from '../utils/chatCache';
import { playMessageSound, playRequestSound } from '../utils/sounds';
import { getAvatarColor, getInitials } from '../theme/theme';

const NAV_RAIL_WIDTH = 56;
const SIDEBAR_WIDTH = 320;
const ONLINE_PANEL_WIDTH = 248;

function normalizeRoom(raw, currentUserId = '') {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw._id || raw.id || '');
  if (!id) return null;
  const isDirect = Boolean(
    raw.isDirect ||
      raw.isDM ||
      raw.type === 'direct' ||
      raw.type === 'dm'
  );
  const ownerId =
    raw.ownerId && typeof raw.ownerId === 'object'
      ? String(raw.ownerId._id || raw.ownerId.id || '')
      : String(raw.ownerId || raw.owner?._id || raw.owner || '');
  const adminIds = Array.isArray(raw.adminIds)
    ? raw.adminIds.map((item) =>
        item && typeof item === 'object' ? String(item._id || item.id) : String(item)
      )
    : Array.isArray(raw.admins)
    ? raw.admins.map((item) =>
        item && typeof item === 'object' ? String(item._id || item.id) : String(item)
      )
    : [];
  const isOwner = Boolean(
    raw.isOwner || (ownerId && currentUserId && ownerId === String(currentUserId))
  );
  const isAdmin = Boolean(
    raw.isAdmin ||
      isOwner ||
      (currentUserId && adminIds.includes(String(currentUserId)))
  );

  return {
    ...raw,
    id,
    _id: id,
    name: raw.name || (isDirect ? 'Direct Message' : 'Untitled Group'),
    description: raw.description || '',
    isDirect,
    isGroup: raw.isGroup !== undefined ? Boolean(raw.isGroup) : !isDirect,
    isPrivate: Boolean(raw.isPrivate),
    adminsOnlyChat: Boolean(raw.adminsOnlyChat),
    isBlockedByMe: Boolean(raw.isBlockedByMe),
    hasBlockedMe: Boolean(raw.hasBlockedMe),
    isBlocked: Boolean(raw.isBlocked || raw.isBlockedByMe || raw.hasBlockedMe),
    otherUser: raw.otherUser || null,
    unreadCount: Number(raw.unreadCount || 0),
    lastMessage: raw.lastMessage || null,
    activeCall: raw.activeCall || null,
    ownerId,
    adminIds,
    isOwner,
    isAdmin,
    pendingRequestsCount: Number(
      raw.pendingRequestsCount ?? raw.joinRequests?.length ?? 0
    ),
  };
}

function normalizeDirectoryUser(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw._id || raw.id || raw.userId || '');
  if (!id) return null;
  return {
    id,
    _id: id,
    username: raw.username || raw.name || raw.email || 'User',
    email: raw.email || '',
    bio: raw.bio || '',
    isOnline: Boolean(raw.isOnline),
    lastSeen: raw.lastSeen || null,
    isPrivateAccount: Boolean(raw.isPrivateAccount),
    isBlockedByMe: Boolean(raw.isBlockedByMe),
    hasBlockedMe: Boolean(raw.hasBlockedMe),
    isDmApproved: Boolean(raw.isDmApproved),
    hasPendingDmRequest: Boolean(raw.hasPendingDmRequest),
    existingRoomId: raw.existingRoomId || null,
  };
}

function ChatPage() {
  const theme = useTheme();
  const mode = theme.palette.mode;
  const { isDark, toggleMode } = useThemeMode();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
  const isLargeDesktop = useMediaQuery(theme.breakpoints.up('lg'));

  const { user, logout } = useAuth();
  const { socket, connectionStatus, onlineUsers } = useSocket();

  const [publicRooms, setPublicRooms] = useState(() => getCachedRooms() || []);
  const [directUsers, setDirectUsers] = useState([]);
  const [directRoomIdByUserId, setDirectRoomIdByUserId] = useState({});
  const [lastMessagesByRoom, setLastMessagesByRoom] = useState({});
  const [activeRoom, setActiveRoom] = useState(() => {
    const cached = getCachedRooms();
    return cached && cached.length > 0 ? cached[0] : null;
  });
  const [sidebarFilter, setSidebarFilter] = useState('all');

  const [loadingRooms, setLoadingRooms] = useState(() => getCachedRooms() === null);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [startingDirectUserId, setStartingDirectUserId] = useState(null);

  const [mobileRoomsOpen, setMobileRoomsOpen] = useState(false);
  const [desktopOnlineOpen, setDesktopOnlineOpen] = useState(false);
  const [mobileOnlineOpen, setMobileOnlineOpen] = useState(false);
  const [createRoomOpen, setCreateRoomOpen] = useState(false);
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const [groupInfoOpen, setGroupInfoOpen] = useState(false);
  const [contactInfoOpen, setContactInfoOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dmRequestsOpen, setDmRequestsOpen] = useState(false);
  const [dmRequests, setDmRequests] = useState([]);
  const [pendingDmCount, setPendingDmCount] = useState(0);
  const [loadingDmRequests, setLoadingDmRequests] = useState(false);
  const [resolvingDmUserId, setResolvingDmUserId] = useState('');
  const [discoverRefreshToken, setDiscoverRefreshToken] = useState(0);

  const [toast, setToast] = useState({
    open: false,
    severity: 'error',
    message: '',
    roomId: null,
  });

  const activeRoomIdRef = useRef('');
  const publicRoomsRef = useRef([]);

  useEffect(() => {
    activeRoomIdRef.current = activeRoom ? String(activeRoom.id) : '';
  }, [activeRoom]);

  useEffect(() => {
    publicRoomsRef.current = publicRooms;
    if (!loadingRooms) {
      setCachedRooms(publicRooms);
    }
  }, [publicRooms, loadingRooms]);

  const showToast = useCallback((message, severity = 'error', roomId = null) => {
    setToast({ open: true, severity, message, roomId });
  }, []);

  const currentUserId = user?.id ? String(user.id) : '';

  // Load public rooms and user directory on mount.
  useEffect(() => {
    let cancelled = false;

    async function loadRooms() {
      const hasCached = getCachedRooms() !== null;
      if (!hasCached) setLoadingRooms(true);
      try {
        const data = await apiClient.get('/rooms');
        if (cancelled) return;
        const payload = data?.data || data;
        const rawRooms = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.rooms)
          ? payload.rooms
          : [];
        const normalized = rawRooms
          .map((room) => normalizeRoom(room, currentUserId))
          .filter((room) => room && !room.isDirect);
        setCachedRooms(normalized);
        setPublicRooms(normalized);
        setActiveRoom((prev) => {
          if (prev) {
            const refreshed = normalized.find((r) => String(r.id) === String(prev.id));
            return refreshed ? { ...prev, ...refreshed } : prev;
          }
          return normalized[0] || null;
        });
      } catch (err) {
        if (!cancelled && !hasCached) {
          showToast(getApiErrorMessage(err, 'Unable to load rooms.'));
        }
      } finally {
        if (!cancelled) setLoadingRooms(false);
      }
    }

    async function loadUsers() {
      setLoadingUsers(true);
      try {
        const data = await apiClient.get('/users?excludeSelf=true');
        if (cancelled) return;
        const payload = data?.data || data;
        const rawUsers = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.users)
          ? payload.users
          : [];
        const normalized = rawUsers
          .map(normalizeDirectoryUser)
          .filter((member) => member && member.id !== currentUserId);
        setDirectUsers(normalized);
      } catch (err) {
        if (!cancelled) {
          showToast(getApiErrorMessage(err, 'Unable to load users list.'));
        }
      } finally {
        if (!cancelled) setLoadingUsers(false);
      }
    }

    loadRooms();
    loadUsers();

    return () => {
      cancelled = true;
    };
  }, [currentUserId, showToast]);

  // Fetch pending DM requests for private account approval
  const loadDmRequests = useCallback(async () => {
    setLoadingDmRequests(true);
    try {
      const data = await apiClient.get('/users/dm-requests');
      const payload = data?.data || data;
      const list = Array.isArray(payload?.requests)
        ? payload.requests
        : Array.isArray(payload)
        ? payload
        : [];
      setDmRequests(list);
      setPendingDmCount(list.length);
    } catch {
      // Non-fatal if endpoint is unavailable
    } finally {
      setLoadingDmRequests(false);
    }
  }, []);

  // Restore notification badge counts on mount via GET /users/notifications
  useEffect(() => {
    loadDmRequests();
    apiClient
      .get('/users/notifications')
      .then((data) => {
        const payload = data?.data || data;
        if (typeof payload?.pendingDmRequestsCount === 'number') {
          setPendingDmCount(payload.pendingDmRequestsCount);
        }
      })
      .catch(() => {
        // Non-fatal if endpoint is unavailable
      });
  }, [loadDmRequests]);

  const handleLastMessage = useCallback((roomId, message) => {
    if (!roomId || !message) return;
    const key = String(roomId);
    const previewObj = {
      content: message.content ?? message.text ?? '',
      text: message.text ?? message.content ?? '',
      senderName: message.senderUsername || message.senderName || '',
      senderUsername: message.senderUsername || message.senderName || '',
      senderId: message.senderId || '',
      type: message.type || 'user',
      isDeletedForEveryone: Boolean(message.isDeletedForEveryone),
      timestamp: message.timestamp || message.createdAt || new Date().toISOString(),
    };
    setLastMessagesByRoom((prev) => ({
      ...prev,
      [key]: previewObj,
    }));
  }, []);

  const handleRoomMessagesRead = useCallback((roomId) => {
    if (!roomId) return;
    const key = String(roomId);
    setPublicRooms((prev) =>
      prev.map((r) => (String(r.id) === key ? { ...r, unreadCount: 0 } : r))
    );
    setActiveRoom((prev) =>
      prev && String(prev.id) === key ? { ...prev, unreadCount: 0 } : prev
    );
  }, []);

  const handleSelectRoom = useCallback(
    (room) => {
      setActiveRoom({ ...room, unreadCount: 0 });
      setContactInfoOpen(false);
      setGroupInfoOpen(false);
      setMobileRoomsOpen(false);
      if (room?.id) {
        handleRoomMessagesRead(room.id);
      }
    },
    [handleRoomMessagesRead]
  );

  const openRoomById = useCallback(
    (roomId) => {
      if (!roomId) return;
      const target = publicRoomsRef.current.find(
        (r) => String(r.id) === String(roomId)
      );
      if (target) {
        handleSelectRoom(target);
      }
    },
    [handleSelectRoom]
  );

  const fallbackToGeneralOrEmpty = useCallback((excludedRoomId) => {
    deleteCachedRoomMessages(excludedRoomId);
    setPublicRooms((prev) => {
      const remaining = prev.filter((r) => String(r.id) !== String(excludedRoomId));
      setActiveRoom((current) => {
        if (!current || String(current.id) !== String(excludedRoomId)) return current;
        const general = remaining.find(
          (r) => String(r.name || '').trim().toLowerCase() === 'general'
        );
        return general || remaining[0] || null;
      });
      return remaining;
    });
  }, []);

  const upsertGroupRoom = useCallback(
    (rawRoom, { select = false } = {}) => {
      const normalized = normalizeRoom(rawRoom, currentUserId);
      if (!normalized || normalized.isDirect) return null;

      setPublicRooms((prev) => {
        const exists = prev.some((r) => String(r.id) === normalized.id);
        if (exists) {
          return prev.map((r) =>
            String(r.id) === normalized.id ? { ...r, ...normalized } : r
          );
        }
        return [normalized, ...prev];
      });

      setActiveRoom((prev) => {
        if (select) return normalized;
        if (prev && String(prev.id) === normalized.id) {
          return { ...prev, ...normalized };
        }
        return prev;
      });

      return normalized;
    },
    [currentUserId]
  );

  // Real-time group lifecycle Socket.io events
  useEffect(() => {
    if (!socket) return undefined;

    const onRoomCreated = () => {
      setDiscoverRefreshToken((n) => n + 1);
    };

    const onRoomUpdated = (payload) => {
      const updated = payload?.room || payload;
      if (!updated) return;
      const roomId = String(payload?.roomId || updated._id || updated.id || '');
      if (!roomId) return;
      const normalized = normalizeRoom(updated, currentUserId);
      if (!normalized) return;

      if (!normalized.isDirect) {
        setPublicRooms((prev) =>
          prev.some((r) => String(r.id) === roomId)
            ? prev.map((r) => (String(r.id) === roomId ? { ...r, ...normalized } : r))
            : prev
        );
      }

      setActiveRoom((prev) => {
        if (!prev || String(prev.id) !== roomId) return prev;
        return {
          ...prev,
          ...normalized,
          name: prev.isDirect ? prev.name : normalized.name,
        };
      });

      setDiscoverRefreshToken((n) => n + 1);
    };

    const onRoomDeleted = (payload) => {
      const roomId = String(payload?.roomId || payload?._id || payload?.id || '');
      if (!roomId) return;
      const roomName = payload?.roomName || 'A room';
      setGroupInfoOpen(false);
      fallbackToGeneralOrEmpty(roomId);
      setDiscoverRefreshToken((n) => n + 1);
      showToast(`"${roomName}" was deleted.`, 'info');
    };

    const onJoinRequestReceived = (payload) => {
      const roomId = String(payload?.roomId || '');
      if (!roomId) return;
      setPublicRooms((prev) =>
        prev.map((r) =>
          String(r.id) === roomId
            ? {
                ...r,
                pendingRequestsCount: Number(r.pendingRequestsCount || 0) + 1,
              }
            : r
        )
      );
      setActiveRoom((prev) => {
        if (!prev || String(prev.id) !== roomId) return prev;
        return {
          ...prev,
          pendingRequestsCount: Number(prev.pendingRequestsCount || 0) + 1,
        };
      });
      const requester = payload?.user?.username || 'Someone';
      const roomName = payload?.roomName || 'your group';
      playRequestSound();
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        document.hidden
      ) {
        try {
          new Notification('New Group Join Request', {
            body: `${requester} requested to join "${roomName}".`,
            tag: `join-req-${roomId}`,
          });
        } catch {
          // Ignore browser Notification failures
        }
      }
      showToast(`${requester} requested to join "${roomName}".`, 'info');
    };

    const onJoinRequestResolved = (payload) => {
      const roomId = String(payload?.roomId || '');
      const status = payload?.status;
      const resolvedUserId = String(payload?.userId || '');
      const roomName = payload?.roomName || 'the group';

      if (resolvedUserId === currentUserId) {
        if (status === 'approved' && payload?.room) {
          upsertGroupRoom(payload.room);
          showToast(`Your request to join "${roomName}" was approved!`, 'success');
        } else if (status === 'rejected') {
          showToast(`Your request to join "${roomName}" was rejected.`, 'info');
        }
      } else if (roomId) {
        setPublicRooms((prev) =>
          prev.map((r) =>
            String(r.id) === roomId
              ? {
                  ...r,
                  pendingRequestsCount: Math.max(
                    0,
                    Number(r.pendingRequestsCount || 0) - 1
                  ),
                }
              : r
          )
        );
      }

      setDiscoverRefreshToken((n) => n + 1);
    };

    const onMemberRemoved = (payload) => {
      const roomId = String(payload?.roomId || '');
      const removedUserId = String(payload?.userId || '');
      if (!roomId) return;
      if (removedUserId && removedUserId !== currentUserId) return;
      setGroupInfoOpen(false);
      fallbackToGeneralOrEmpty(roomId);
      setDiscoverRefreshToken((n) => n + 1);
      showToast(
        `You were removed from "${payload?.roomName || 'the group'}".`,
        'warning'
      );
    };

    const onDmRequestReceived = (payload) => {
      const fromUser = payload?.from;
      const fromId = String(fromUser?._id || fromUser?.id || '');
      if (!fromId) return;
      setDmRequests((prev) => {
        if (prev.some((r) => String(r.from?._id || r.from?.id) === fromId)) return prev;
        return [
          { from: fromUser, createdAt: payload?.createdAt || new Date().toISOString() },
          ...prev,
        ];
      });
      setPendingDmCount((prev) => prev + 1);
      loadDmRequests();
      playRequestSound();
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        document.hidden
      ) {
        try {
          new Notification('New Message Request', {
            body: `${fromUser?.username || 'Someone'} sent you a message request.`,
            tag: `dm-req-${fromId}`,
          });
        } catch {
          // Ignore browser Notification failures
        }
      }
      showToast(
        `${fromUser?.username || 'Someone'} sent you a message request.`,
        'info'
      );
    };

    const onDmRequestResolved = (payload) => {
      const fromUserId = String(payload?.fromUserId || '');
      const targetUserId = String(payload?.targetUserId || '');
      const status = payload?.status;
      const resolvedRoom = payload?.room;

      setDmRequests((prev) => {
        const next = prev.filter((r) => String(r.from?._id || r.from?.id) !== fromUserId);
        setPendingDmCount(next.length);
        return next;
      });

      setDirectUsers((prev) =>
        prev.map((u) => {
          const matchesTarget = String(u.id) === targetUserId || String(u.id) === fromUserId;
          if (!matchesTarget) return u;
          return {
            ...u,
            hasPendingDmRequest: false,
            isDmApproved: status === 'approved' ? true : u.isDmApproved,
          };
        })
      );

      if (status === 'approved' && resolvedRoom) {
        const directRoom = normalizeRoom(resolvedRoom, currentUserId);
        if (directRoom) {
          const otherId =
            fromUserId === currentUserId ? targetUserId : fromUserId;
          setDirectRoomIdByUserId((prev) => ({
            ...prev,
            [otherId]: directRoom.id,
          }));
          if (fromUserId === currentUserId) {
            showToast('Your message request was approved!', 'success');
          }
        }
      } else if (status === 'rejected' && fromUserId === currentUserId) {
        showToast('Your message request was declined.', 'info');
      }
    };

    const onUserPresenceUpdated = (payload) => {
      const userId = String(payload?.userId || '');
      if (!userId) return;
      const isOnline = Boolean(payload?.isOnline);
      const lastSeen = payload?.lastSeen || null;

      setDirectUsers((prev) =>
        prev.map((u) =>
          String(u.id) === userId ? { ...u, isOnline, lastSeen } : u
        )
      );

      setPublicRooms((prev) =>
        prev.map((r) => {
          if (!Array.isArray(r.members)) return r;
          return {
            ...r,
            members: r.members.map((m) => {
              if (!m || typeof m === 'string') return m;
              const mId = String(m._id || m.id || '');
              return mId === userId ? { ...m, isOnline, lastSeen } : m;
            }),
          };
        })
      );

      setActiveRoom((prev) => {
        if (!prev) return prev;
        let updated = prev;
        if (prev.isDirect) {
          const otherId = String(
            prev.directUserId || prev.otherUser?._id || prev.otherUser?.id || ''
          );
          if (otherId === userId) {
            updated = {
              ...updated,
              otherUser: { ...(prev.otherUser || {}), isOnline, lastSeen },
            };
          }
        }
        if (Array.isArray(prev.members)) {
          updated = {
            ...updated,
            members: prev.members.map((m) => {
              if (!m || typeof m === 'string') return m;
              const mId = String(m._id || m.id || '');
              return mId === userId ? { ...m, isOnline, lastSeen } : m;
            }),
          };
        }
        return updated;
      });
    };

    const onNewMessageNotification = (payload) => {
      if (!payload) return;
      const roomId = String(payload.roomId || '');
      if (!roomId) return;
      const msg = payload.message || {};
      const senderName =
        payload.sender?.username || msg.senderUsername || msg.sender?.username || 'Someone';
      const roomName = payload.roomName || senderName;
      const isCurrentActive =
        activeRoomIdRef.current &&
        activeRoomIdRef.current === roomId &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        document.hasFocus();

      handleLastMessage(roomId, {
        content: msg.text ?? msg.content ?? '',
        text: msg.text ?? msg.content ?? '',
        senderUsername: senderName,
        senderName,
        senderId: msg.sender?._id || msg.sender?.id || msg.senderId || '',
        type: msg.type || 'user',
        isDeletedForEveryone: Boolean(msg.isDeletedForEveryone),
        timestamp: msg.createdAt || new Date().toISOString(),
      });

      // Update room's unreadCount & move it to the top of the sidebar list
      setPublicRooms((prev) => {
        const idx = prev.findIndex((r) => String(r.id) === roomId);
        if (idx === -1) return prev;
        const target = prev[idx];
        const nextUnread = isCurrentActive
          ? 0
          : typeof payload.unreadCount === 'number'
          ? payload.unreadCount
          : Number(target.unreadCount || 0) + 1;
        const updated = { ...target, unreadCount: nextUnread };
        const others = prev.filter((_, i) => i !== idx);
        return [updated, ...others];
      });

      const senderId = String(
        payload.sender?._id ||
          payload.sender?.id ||
          msg.sender?._id ||
          msg.sender?.id ||
          msg.senderId ||
          ''
      );
      const isFromSelf = Boolean(currentUserId && senderId && senderId === currentUserId);

      if (!isFromSelf) {
        playMessageSound();
      }

      if (!isCurrentActive && !isFromSelf) {
        const previewText = msg.text || msg.content || 'New message';
        showToast(
          payload.isDirect
            ? `${senderName}: ${previewText}`
            : `${roomName} · ${senderName}: ${previewText}`,
          'info',
          roomId
        );

        // Browser Notification API when permitted and (tab hidden OR different room)
        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted' &&
          (document.hidden || activeRoomIdRef.current !== roomId)
        ) {
          try {
            const notif = new Notification(
              payload.isDirect ? senderName : `${roomName} (${senderName})`,
              { body: previewText, tag: roomId }
            );
            notif.onclick = () => {
              window.focus();
              openRoomById(roomId);
              notif.close();
            };
          } catch {
            // Ignore browser Notification failures
          }
        }
      }
    };

    const onSystemMessageSidebar = (payload) => {
      if (!payload?.message) return;
      const roomId = String(payload.roomId || payload.message.room || '');
      if (!roomId) return;
      handleLastMessage(roomId, {
        ...payload.message,
        type: 'system',
        content: payload.message.text ?? payload.message.content ?? '',
        timestamp: payload.message.createdAt || new Date().toISOString(),
      });
    };

    const onUserBlockUpdated = (payload) => {
      const blockerId = String(payload?.blockerId || '');
      const blockedId = String(payload?.blockedId || '');
      const roomId = String(payload?.roomId || '');
      const isBlocked = Boolean(payload?.isBlocked);

      const otherUserId = blockerId === currentUserId ? blockedId : blockerId;
      const iBlockedThem = blockerId === currentUserId;

      setDirectUsers((prev) =>
        prev.map((u) => {
          if (String(u.id) !== otherUserId) return u;
          return iBlockedThem
            ? { ...u, isBlockedByMe: isBlocked }
            : { ...u, hasBlockedMe: isBlocked };
        })
      );

      setActiveRoom((prev) => {
        if (!prev || !prev.isDirect) return prev;
        const matchesRoom =
          (roomId && String(prev.id) === roomId) ||
          String(prev.directUserId || prev.otherUser?._id || prev.otherUser?.id || '') ===
            otherUserId;
        if (!matchesRoom) return prev;
        const nextBlockedByMe = iBlockedThem ? isBlocked : Boolean(prev.isBlockedByMe);
        const nextHasBlockedMe = iBlockedThem ? Boolean(prev.hasBlockedMe) : isBlocked;
        return {
          ...prev,
          isBlockedByMe: nextBlockedByMe,
          hasBlockedMe: nextHasBlockedMe,
          isBlocked: nextBlockedByMe || nextHasBlockedMe,
        };
      });
    };

    const onCallActiveUpdated = (payload) => {
      const roomId = String(payload?.roomId || '');
      if (!roomId) return;
      const nextActiveCall = payload?.activeCall || null;
      setPublicRooms((prev) =>
        prev.map((r) =>
          String(r.id) === roomId ? { ...r, activeCall: nextActiveCall } : r
        )
      );
      setActiveRoom((prev) =>
        prev && String(prev.id) === roomId
          ? { ...prev, activeCall: nextActiveCall }
          : prev
      );
    };

    socket.on('roomCreated', onRoomCreated);
    socket.on('roomUpdated', onRoomUpdated);
    socket.on('roomDeleted', onRoomDeleted);
    socket.on('joinRequestReceived', onJoinRequestReceived);
    socket.on('joinRequestResolved', onJoinRequestResolved);
    socket.on('memberRemoved', onMemberRemoved);
    socket.on('dmRequestReceived', onDmRequestReceived);
    socket.on('dmRequestResolved', onDmRequestResolved);
    socket.on('userBlockUpdated', onUserBlockUpdated);
    socket.on('userPresenceUpdated', onUserPresenceUpdated);
    socket.on('newMessageNotification', onNewMessageNotification);
    socket.on('systemMessage', onSystemMessageSidebar);
    socket.on('call:activeUpdated', onCallActiveUpdated);

    return () => {
      socket.off('roomCreated', onRoomCreated);
      socket.off('roomUpdated', onRoomUpdated);
      socket.off('roomDeleted', onRoomDeleted);
      socket.off('joinRequestReceived', onJoinRequestReceived);
      socket.off('joinRequestResolved', onJoinRequestResolved);
      socket.off('memberRemoved', onMemberRemoved);
      socket.off('dmRequestReceived', onDmRequestReceived);
      socket.off('dmRequestResolved', onDmRequestResolved);
      socket.off('userBlockUpdated', onUserBlockUpdated);
      socket.off('userPresenceUpdated', onUserPresenceUpdated);
      socket.off('newMessageNotification', onNewMessageNotification);
      socket.off('systemMessage', onSystemMessageSidebar);
      socket.off('call:activeUpdated', onCallActiveUpdated);
    };
  }, [
    socket,
    currentUserId,
    fallbackToGeneralOrEmpty,
    upsertGroupRoom,
    loadDmRequests,
    handleLastMessage,
    openRoomById,
    showToast,
  ]);

  const handleRoomCreated = useCallback(
    (rawRoom) => {
      const created = upsertGroupRoom(rawRoom, { select: true });
      if (!created) return;
      setSidebarFilter('all');
      setMobileRoomsOpen(false);
      setDiscoverRefreshToken((n) => n + 1);
      showToast(`Group "${created.name}" created.`, 'success');
    },
    [upsertGroupRoom, showToast]
  );

  const handleGroupJoined = useCallback(
    (rawRoom) => {
      const joined = upsertGroupRoom(rawRoom, { select: true });
      if (joined) {
        setSidebarFilter('all');
        setMobileRoomsOpen(false);
      }
    },
    [upsertGroupRoom]
  );

  const handleRoomUpdatedLocal = useCallback(
    (rawRoom) => {
      upsertGroupRoom(rawRoom);
    },
    [upsertGroupRoom]
  );

  const handleRoomLeft = useCallback(
    (roomId, roomName) => {
      fallbackToGeneralOrEmpty(roomId);
      setDiscoverRefreshToken((n) => n + 1);
      showToast(`Left "${roomName || 'group'}".`, 'info');
    },
    [fallbackToGeneralOrEmpty, showToast]
  );

  const handleRoomDeletedLocal = useCallback(
    (roomId, roomName) => {
      fallbackToGeneralOrEmpty(roomId);
      setDiscoverRefreshToken((n) => n + 1);
      showToast(`Deleted "${roomName || 'group'}".`, 'info');
    },
    [fallbackToGeneralOrEmpty, showToast]
  );

  const handleStartDirectMessage = useCallback(
    async (targetUser) => {
      if (!targetUser?.id) return;
      setStartingDirectUserId(targetUser.id);
      try {
        const data = await apiClient.post('/rooms/direct', {
          targetUserId: targetUser.id,
        });
        const payload = data?.data || data;

        // Private account -> 202 { status: 'pending', message }
        if (payload?.status === 'pending') {
          setDirectUsers((prev) =>
            prev.map((u) =>
              String(u.id) === String(targetUser.id)
                ? { ...u, hasPendingDmRequest: true }
                : u
            )
          );
          showToast(
            payload?.message || 'Message request sent. Wait for approval.',
            'info'
          );
          return;
        }

        const rawRoom = payload?.room || payload;
        const directRoom = normalizeRoom(rawRoom, currentUserId);
        if (!directRoom || !directRoom.id) {
          throw new Error('Server did not return a direct message room.');
        }
        // Keep _id and id strictly set to the MongoDB Room ID (never the target user's ID).
        setDirectRoomIdByUserId((prev) => ({
          ...prev,
          [String(targetUser.id)]: directRoom.id,
        }));
        const otherUserObj = directRoom.otherUser || {
          _id: targetUser.id,
          id: targetUser.id,
          username: targetUser.username,
          email: targetUser.email || '',
          bio: targetUser.bio || '',
          isPrivateAccount: Boolean(targetUser.isPrivateAccount),
          isOnline: Boolean(targetUser.isOnline),
          lastSeen: targetUser.lastSeen || null,
        };
        setActiveRoom({
          ...directRoom,
          _id: directRoom.id,
          id: directRoom.id,
          name: targetUser.username,
          isDirect: true,
          directUserId: targetUser.id,
          otherUser: otherUserObj,
          isBlockedByMe: Boolean(directRoom.isBlockedByMe || targetUser.isBlockedByMe),
          hasBlockedMe: Boolean(directRoom.hasBlockedMe || targetUser.hasBlockedMe),
        });
        setContactInfoOpen(false);
        setGroupInfoOpen(false);
        setMobileRoomsOpen(false);
      } catch (err) {
        showToast(
          getApiErrorMessage(
            err,
            `Could not open a direct chat with ${targetUser.username}.`
          )
        );
      } finally {
        setStartingDirectUserId(null);
      }
    },
    [currentUserId, showToast]
  );

  const handleClearChat = useCallback(
    async (roomId, scope) => {
      await apiClient.delete(
        `/rooms/${encodeURIComponent(roomId)}/messages?scope=${encodeURIComponent(scope)}`
      );
      showToast(
        scope === 'everyone' ? 'Chat cleared for everyone.' : 'Chat cleared for you.',
        'info'
      );
    },
    [showToast]
  );

  const handleToggleBlockUser = useCallback(
    async (targetUserId, shouldBlock) => {
      if (!targetUserId) return;
      if (shouldBlock) {
        await apiClient.post(`/users/${encodeURIComponent(targetUserId)}/block`);
      } else {
        await apiClient.delete(`/users/${encodeURIComponent(targetUserId)}/block`);
      }
      setDirectUsers((prev) =>
        prev.map((u) =>
          String(u.id) === String(targetUserId)
            ? { ...u, isBlockedByMe: shouldBlock }
            : u
        )
      );
      setActiveRoom((prev) => {
        if (!prev || !prev.isDirect) return prev;
        if (String(prev.directUserId || '') !== String(targetUserId)) return prev;
        return {
          ...prev,
          isBlockedByMe: shouldBlock,
          isBlocked: shouldBlock || Boolean(prev.hasBlockedMe),
        };
      });
      showToast(shouldBlock ? 'User blocked.' : 'User unblocked.', 'info');
    },
    [showToast]
  );

  const handleResolveDmRequest = async (fromUser, action) => {
    const fromId = String(fromUser?._id || fromUser?.id || '');
    if (!fromId || resolvingDmUserId) return;
    setResolvingDmUserId(fromId);
    try {
      const data = await apiClient.post(
        `/users/dm-requests/${encodeURIComponent(fromId)}`,
        { action }
      );
      const payload = data?.data || data;
      setDmRequests((prev) =>
        prev.filter((r) => String(r.from?._id || r.from?.id) !== fromId)
      );
      if (action === 'approve' && payload?.room) {
        const directRoom = normalizeRoom(payload.room, currentUserId);
        if (directRoom) {
          setDirectRoomIdByUserId((prev) => ({ ...prev, [fromId]: directRoom.id }));
          setActiveRoom({
            ...directRoom,
            _id: directRoom.id,
            id: directRoom.id,
            name: fromUser?.username || 'Direct Message',
            isDirect: true,
            directUserId: fromId,
          });
          setDmRequestsOpen(false);
        }
      }
      showToast(
        action === 'approve'
          ? `Approved request from ${fromUser?.username || 'user'}.`
          : `Declined request from ${fromUser?.username || 'user'}.`,
        action === 'approve' ? 'success' : 'info'
      );
    } catch (err) {
      showToast(getApiErrorMessage(err, `Could not ${action} request.`));
    } finally {
      setResolvingDmUserId('');
    }
  };

  const handleToggleOnlineDrawer = useCallback(() => {
    if (isLargeDesktop) {
      setDesktopOnlineOpen((prev) => !prev);
    } else {
      setMobileOnlineOpen((prev) => !prev);
    }
  }, [isLargeDesktop]);

  const railButtonSx = (active = false) => ({
    width: 38,
    height: 38,
    borderRadius: '4px',
    color: active ? theme.chat.accent : theme.chat.textSecondary,
    backgroundColor: active ? theme.chat.accentSoft : 'transparent',
    border: `1px solid ${active ? theme.chat.accentBorder : 'transparent'}`,
    '&:hover': {
      backgroundColor: active
        ? theme.chat.accentSoftHover
        : theme.chat.surfaceHover,
      color: active ? theme.chat.accent : theme.chat.textPrimary,
    },
  });

  const sidebarContent = (
    <RoomSidebar
      user={user}
      publicRooms={publicRooms}
      directUsers={directUsers}
      directRoomIdByUserId={directRoomIdByUserId}
      lastMessagesByRoom={lastMessagesByRoom}
      activeRoom={activeRoom}
      filter={sidebarFilter}
      onFilterChange={setSidebarFilter}
      loadingRooms={loadingRooms}
      loadingUsers={loadingUsers}
      startingDirectUserId={startingDirectUserId}
      connectionStatus={connectionStatus}
      onSelectRoom={handleSelectRoom}
      onOpenCreateRoom={() => setCreateRoomOpen(true)}
      onOpenDiscoverGroups={() => setDiscoverOpen(true)}
      onOpenDmRequests={() => {
        setDmRequestsOpen(true);
        loadDmRequests();
      }}
      dmRequestsCount={pendingDmCount}
      onStartDirectMessage={handleStartDirectMessage}
      onOpenSettings={() => setSettingsOpen(true)}
      onLogout={logout}
    />
  );

  const onlinePanelContent = (showCloseButton, onClose) => (
    <OnlineUsersList
      onlineUsers={onlineUsers}
      currentUserId={currentUserId}
      activeRoomName={activeRoom?.name || ''}
      showCloseButton={showCloseButton}
      onClose={onClose}
    />
  );

  return (
    <Box
      sx={{
        display: 'flex',
        width: '100vw',
        height: '100dvh',
        overflow: 'hidden',
        backgroundColor: theme.chat.canvas,
      }}
    >
      {/* Slim left navigation rail on desktop */}
      {isDesktop && (
        <Box
          component="aside"
          aria-label="Primary navigation"
          sx={{
            width: NAV_RAIL_WIDTH,
            flexShrink: 0,
            height: '100%',
            py: 1.5,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: theme.chat.rail,
            borderRight: `1px solid ${theme.chat.border}`,
          }}
        >
          <Stack spacing={1} alignItems="center">
            <Tooltip title="Chats & Rooms" placement="right">
              <IconButton
                size="small"
                onClick={() => setSidebarFilter('all')}
                aria-label="Chats and rooms"
                sx={railButtonSx(sidebarFilter !== 'direct')}
              >
                <ChatOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>

            <Tooltip title="Direct Messages" placement="right">
              <IconButton
                size="small"
                onClick={() => setSidebarFilter('direct')}
                aria-label="Direct messages"
                sx={railButtonSx(sidebarFilter === 'direct')}
              >
                <PersonOutlineRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>

          <Stack spacing={1} alignItems="center">
            <Tooltip title="Account settings" placement="right">
              <IconButton
                size="small"
                onClick={() => setSettingsOpen(true)}
                aria-label="Account settings"
                sx={railButtonSx(settingsOpen)}
              >
                <SettingsOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>

            <Tooltip
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              placement="right"
            >
              <IconButton
                size="small"
                onClick={toggleMode}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                sx={railButtonSx(false)}
              >
                {isDark ? (
                  <LightModeOutlinedIcon fontSize="small" />
                ) : (
                  <DarkModeOutlinedIcon fontSize="small" />
                )}
              </IconButton>
            </Tooltip>

            <Tooltip title="Log out" placement="right">
              <IconButton
                size="small"
                onClick={logout}
                aria-label="Log out"
                sx={{
                  width: 38,
                  height: 38,
                  borderRadius: '4px',
                  color: theme.chat.textSecondary,
                  '&:hover': {
                    color: theme.chat.danger,
                    backgroundColor: theme.chat.dangerSoft,
                  },
                }}
              >
                <LogoutRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>

            <Tooltip title={`${user?.username || 'Account'} (Settings)`} placement="right">
              <Avatar
                variant="rounded"
                onClick={() => setSettingsOpen(true)}
                sx={{
                  width: 34,
                  height: 34,
                  borderRadius: '4px',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  backgroundColor: getAvatarColor(user?.username || user?.id, mode),
                  color: theme.chat.avatarText,
                  border: `1px solid ${theme.chat.border}`,
                }}
              >
                {getInitials(user?.username)}
              </Avatar>
            </Tooltip>
          </Stack>
        </Box>
      )}

      {/* Left sidebar: permanent on md+, temporary drawer on mobile */}
      {isDesktop ? (
        <Box
          component="nav"
          aria-label="Rooms and direct messages"
          sx={{
            width: SIDEBAR_WIDTH,
            flexShrink: 0,
            height: '100%',
          }}
        >
          {sidebarContent}
        </Box>
      ) : (
        <Drawer
          variant="temporary"
          open={mobileRoomsOpen}
          onClose={() => setMobileRoomsOpen(false)}
          ModalProps={{ keepMounted: true }}
          PaperProps={{ sx: { width: Math.min(SIDEBAR_WIDTH, 310), maxWidth: '88vw' } }}
        >
          {sidebarContent}
        </Drawer>
      )}

      {/* Center active chat room */}
      <ChatRoom
        activeRoom={activeRoom}
        onlineCount={onlineUsers.length}
        onOpenRoomsDrawer={() => setMobileRoomsOpen(true)}
        onToggleOnlineDrawer={handleToggleOnlineDrawer}
        onOpenGroupInfo={() => setGroupInfoOpen(true)}
        onOpenContactInfo={() => setContactInfoOpen(true)}
        onClearChat={handleClearChat}
        onToggleBlockUser={handleToggleBlockUser}
        onMessagesRead={handleRoomMessagesRead}
        onLastMessage={handleLastMessage}
      />

      {/* Right online users panel: permanent toggleable on lg+, drawer below lg */}
      {isLargeDesktop && activeRoom && desktopOnlineOpen && (
        <Box
          component="aside"
          aria-label="Online users"
          sx={{
            width: ONLINE_PANEL_WIDTH,
            flexShrink: 0,
            height: '100%',
            borderLeft: `1px solid ${theme.chat.border}`,
          }}
        >
          {onlinePanelContent(true, () => setDesktopOnlineOpen(false))}
        </Box>
      )}

      {!isLargeDesktop && (
        <Drawer
          anchor="right"
          variant="temporary"
          open={mobileOnlineOpen}
          onClose={() => setMobileOnlineOpen(false)}
          PaperProps={{ sx: { width: ONLINE_PANEL_WIDTH, maxWidth: '80vw' } }}
        >
          {onlinePanelContent(true, () => setMobileOnlineOpen(false))}
        </Drawer>
      )}

      {/* Create group dialog */}
      <CreateRoomDialog
        open={createRoomOpen}
        onClose={() => setCreateRoomOpen(false)}
        onRoomCreated={handleRoomCreated}
      />

      {/* Discover & join groups dialog */}
      <DiscoverGroupsDialog
        open={discoverOpen}
        refreshToken={discoverRefreshToken}
        onClose={() => setDiscoverOpen(false)}
        onOpenGroup={handleGroupJoined}
        onGroupJoined={handleGroupJoined}
        onFeedback={showToast}
      />

      {/* Group info & admin settings drawer */}
      <GroupInfoDrawer
        open={groupInfoOpen}
        room={activeRoom}
        currentUserId={currentUserId}
        directoryUsers={directUsers}
        onClose={() => setGroupInfoOpen(false)}
        onRoomUpdated={handleRoomUpdatedLocal}
        onRoomLeft={handleRoomLeft}
        onRoomDeleted={handleRoomDeletedLocal}
        onClearChat={handleClearChat}
        onFeedback={showToast}
      />

      {/* Direct Message Requests Dialog */}
      <Dialog
        open={dmRequestsOpen}
        onClose={() => setDmRequestsOpen(false)}
        fullWidth
        maxWidth="xs"
        aria-labelledby="dm-requests-title"
      >
        <DialogTitle
          id="dm-requests-title"
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            pb: 1.25,
            borderBottom: `1px solid ${theme.chat.border}`,
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <MarkEmailUnreadOutlinedIcon sx={{ color: theme.chat.accent }} />
            <Typography variant="h6" component="span" sx={{ fontSize: '1.05rem' }}>
              Message Requests
            </Typography>
          </Stack>
          <IconButton
            size="small"
            onClick={() => setDmRequestsOpen(false)}
            aria-label="Close message requests"
            sx={{ color: theme.chat.textSecondary }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ pt: '16px !important', minHeight: 160 }}>
          {loadingDmRequests ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
              <CircularProgress size={22} color="primary" />
            </Box>
          ) : dmRequests.length === 0 ? (
            <Box sx={{ py: 4, textAlign: 'center' }}>
              <Typography variant="body2" color="text.secondary">
                No pending message requests.
              </Typography>
            </Box>
          ) : (
            <Stack spacing={1}>
              {dmRequests.map((req) => {
                const fromUser = req.from || {};
                const fromId = String(fromUser._id || fromUser.id || '');
                const fromName = fromUser.username || fromUser.email || 'User';
                const busy = resolvingDmUserId === fromId;
                return (
                  <Box
                    key={fromId}
                    sx={{
                      p: 1.25,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1.25,
                      borderRadius: '4px',
                      border: `1px solid ${theme.chat.border}`,
                      backgroundColor: theme.chat.surface,
                    }}
                  >
                    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
                      <Avatar
                        variant="rounded"
                        sx={{
                          width: 34,
                          height: 34,
                          borderRadius: '4px',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          backgroundColor: getAvatarColor(fromName, mode),
                          color: theme.chat.avatarText,
                        }}
                      >
                        {getInitials(fromName)}
                      </Avatar>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
                          {fromName}
                        </Typography>
                        {fromUser.email && (
                          <Typography variant="caption" noWrap color="text.secondary">
                            {fromUser.email}
                          </Typography>
                        )}
                      </Box>
                    </Stack>
                    <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0 }}>
                      <Tooltip title="Approve">
                        <IconButton
                          size="small"
                          disabled={busy}
                          onClick={() => handleResolveDmRequest(fromUser, 'approve')}
                          aria-label={`Approve ${fromName}`}
                          sx={{
                            borderRadius: '4px',
                            color: theme.chat.accent,
                            border: `1px solid ${theme.chat.accentBorder}`,
                          }}
                        >
                          <CheckRoundedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Reject">
                        <IconButton
                          size="small"
                          disabled={busy}
                          onClick={() => handleResolveDmRequest(fromUser, 'reject')}
                          aria-label={`Reject ${fromName}`}
                          sx={{
                            borderRadius: '4px',
                            color: theme.chat.danger,
                            border: `1px solid ${theme.chat.border}`,
                          }}
                        >
                          <CloseRoundedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          )}
        </DialogContent>
      </Dialog>

      {/* Account settings dialog (Edit Profile, Update Password, Privacy & Blocked) */}
      <AccountSettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onFeedback={showToast}
        onUserUnblocked={(unblockedId) => {
          setDirectUsers((prev) =>
            prev.map((u) =>
              String(u.id) === String(unblockedId) ? { ...u, isBlockedByMe: false } : u
            )
          );
          setActiveRoom((prev) => {
            if (!prev || !prev.isDirect) return prev;
            if (String(prev.directUserId || '') !== String(unblockedId)) return prev;
            return { ...prev, isBlockedByMe: false, isBlocked: Boolean(prev.hasBlockedMe) };
          });
        }}
      />

      {/* Contact info drawer for 1-to-1 Direct Messages */}
      <ContactInfoDrawer
        open={contactInfoOpen}
        room={activeRoom}
        onClose={() => setContactInfoOpen(false)}
        onToggleBlockUser={handleToggleBlockUser}
        onClearChat={handleClearChat}
      />

      {/* Feedback snackbar (clickable Open button for incoming message notifications) */}
      <Snackbar
        open={toast.open}
        autoHideDuration={4500}
        onClose={() => setToast((prev) => ({ ...prev, open: false, roomId: null }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert
          severity={toast.severity}
          variant="filled"
          onClose={() => setToast((prev) => ({ ...prev, open: false, roomId: null }))}
          action={
            toast.roomId ? (
              <Button
                color="inherit"
                size="small"
                onClick={() => {
                  const targetRoomId = toast.roomId;
                  setToast((prev) => ({ ...prev, open: false, roomId: null }));
                  openRoomById(targetRoomId);
                }}
                sx={{ fontWeight: 700, borderRadius: '4px' }}
              >
                Open
              </Button>
            ) : null
          }
          sx={{ width: '100%', maxWidth: 380, borderRadius: '4px' }}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default ChatPage;
