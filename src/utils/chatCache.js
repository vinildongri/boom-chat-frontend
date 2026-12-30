const MAX_MESSAGES_PER_ROOM = 100;

let cachedRooms = null;
const messagesByRoom = new Map();

function trimMessages(list) {
  if (!Array.isArray(list)) return [];
  if (list.length <= MAX_MESSAGES_PER_ROOM) return list;
  return list.slice(list.length - MAX_MESSAGES_PER_ROOM);
}

/**
 * Returns the cached room list array, or null on cache miss.
 */
export function getCachedRooms() {
  return cachedRooms ? [...cachedRooms] : null;
}

/**
 * Replaces the cached room list.
 */
export function setCachedRooms(rooms) {
  cachedRooms = Array.isArray(rooms) ? [...rooms] : [];
}

/**
 * Updates cached rooms via an updater function (no-op if rooms aren't cached yet).
 */
export function updateCachedRooms(updater) {
  if (!cachedRooms || typeof updater !== 'function') return;
  const next = updater([...cachedRooms]);
  if (Array.isArray(next)) {
    cachedRooms = next;
  }
}

/**
 * Returns cached messages for a roomId, or null on cache miss.
 */
export function getCachedMessages(roomId) {
  const key = String(roomId || '');
  if (!key || !messagesByRoom.has(key)) return null;
  return [...messagesByRoom.get(key)];
}

/**
 * Replaces cached messages for a roomId (keeps the latest ~100).
 */
export function setCachedMessages(roomId, messages) {
  const key = String(roomId || '');
  if (!key) return;
  messagesByRoom.set(key, trimMessages(messages));
}

/**
 * Appends (or skips duplicate) message for a roomId in cache.
 */
export function upsertCachedMessage(roomId, message) {
  const key = String(roomId || '');
  if (!key || !message) return;
  const current = messagesByRoom.get(key) || [];
  if (message.hasServerId && current.some((m) => m.id === message.id)) {
    return;
  }
  if (!message.hasServerId) {
    const isDuplicate = current.some(
      (m) =>
        m.senderId === message.senderId &&
        m.content === message.content &&
        Math.abs(new Date(m.timestamp) - new Date(message.timestamp)) < 1500
    );
    if (isDuplicate) return;
  }
  messagesByRoom.set(key, trimMessages([...current, message]));
}

/**
 * Applies a transform function to cached messages for a roomId.
 */
export function transformCachedMessages(roomId, updater) {
  const key = String(roomId || '');
  if (!key || !messagesByRoom.has(key) || typeof updater !== 'function') return;
  const next = updater(messagesByRoom.get(key));
  if (Array.isArray(next)) {
    messagesByRoom.set(key, trimMessages(next));
  }
}

/**
 * Clears cached messages for a single room (e.g. after clear chat).
 */
export function clearCachedRoomMessages(roomId) {
  const key = String(roomId || '');
  if (!key) return;
  messagesByRoom.set(key, []);
}

/**
 * Removes a room's cached messages entry (e.g. when deleted or removed).
 */
export function deleteCachedRoomMessages(roomId) {
  const key = String(roomId || '');
  if (!key) return;
  messagesByRoom.delete(key);
}

/**
 * Clears the entire in-memory chat cache (call on logout).
 */
export function clearChatCache() {
  cachedRooms = null;
  messagesByRoom.clear();
}
