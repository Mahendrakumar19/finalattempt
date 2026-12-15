import type { Server } from 'socket.io';
import { lmsDB } from '../db';
import type { TokenPayload } from './jwt';

// Who may read, write and change chat messages. Used by both the REST routes and the live socket, so
// neither can be used to get around the other. Identity always comes from the verified login.

/** Sender id and name students see for every reply from an admin */
const SUPPORT_SENDER_ID = 'admin-master-user';
const SUPPORT_SENDER_NAME = 'Admin Support';
export const ADMIN_WATCHERS_ROOM = 'admin_watchers';

const MAX_MESSAGE_LENGTH = 5000;
const SUPPORT_PREFIX = 'support-';

const roleOf = (user: TokenPayload) => (user.role || '').toLowerCase();
export const isChatAdmin = (user: TokenPayload) => ['admin', 'superadmin', 'super_admin'].includes(roleOf(user));
export const isChatStaff = (user: TokenPayload) => isChatAdmin(user) || ['faculty', 'counselor', 'evaluator'].includes(roleOf(user));

/** A support room belongs to one student: only they and the staff can use it. Other rooms need a login. */
export function canUseRoom(user: TokenPayload, roomId: unknown): roomId is string {
  if (typeof roomId !== 'string' || !roomId || roomId.length > 255 || roomId === ADMIN_WATCHERS_ROOM) return false;
  if (!roomId.startsWith(SUPPORT_PREFIX)) return true;
  return isChatStaff(user) || roomId === `${SUPPORT_PREFIX}${user.userId}`;
}

const cleanText = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, MAX_MESSAGE_LENGTH) : '');

/** Attachments open as links in the other person's browser, so only web addresses and paths on this site are kept. */
function cleanFileUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return /^(https?:\/\/|\/(?!\/))/i.test(value) ? value : undefined;
}

interface Result { ok: boolean; status: number; error?: string; data?: any }
const refuse = (status: number, error: string): Result => ({ ok: false, status, error });

function broadcast(io: Server, roomId: string, event: string, payload: any) {
  io.to(roomId).to(ADMIN_WATCHERS_ROOM).emit(event, payload);
}

export async function sendMessage(io: Server, user: TokenPayload, data: any): Promise<Result> {
  if (!canUseRoom(user, data?.roomId)) return refuse(403, 'You cannot write in this chat.');
  const roomId: string = data.roomId;
  const fileUrl = cleanFileUrl(data.fileUrl);
  const fileName = fileUrl && typeof data.fileName === 'string' ? data.fileName.slice(0, 255) : undefined;
  const text = cleanText(data.messageText) || fileName || '';
  if (!text) return refuse(400, 'The message is empty.');

  const admin = isChatAdmin(user);
  if (!admin && await lmsDB.isUserBlocked(user.userId)) return refuse(423, 'You have been blocked from sending messages by Admin.');

  const name = admin ? SUPPORT_SENDER_NAME : (typeof data.senderName === 'string' && data.senderName.trim().slice(0, 100)) || user.email || 'Student';
  const saved = await lmsDB.saveChatMessage(roomId, admin ? SUPPORT_SENDER_ID : user.userId, text, name, admin ? 'admin' : roleOf(user) || 'student', fileUrl, fileName);
  broadcast(io, roomId, 'new_message', saved);
  return { ok: true, status: 200, data: saved };
}

async function findChangeable(user: TokenPayload, messageId: unknown) {
  const message = typeof messageId === 'string' && messageId ? await lmsDB.getChatMessageById(messageId) : null;
  if (!message) return { message: null, refusal: refuse(404, 'This message no longer exists.') };
  if (!isChatAdmin(user) && message.senderId !== user.userId) return { message: null, refusal: refuse(403, 'You can only change your own messages.') };
  return { message, refusal: null };
}

export async function editMessage(io: Server, user: TokenPayload, messageId: unknown, newText: unknown): Promise<Result> {
  const text = cleanText(newText);
  if (!text) return refuse(400, 'messageText is required');
  const { message, refusal } = await findChangeable(user, messageId);
  if (!message) return refusal!;
  const updated = await lmsDB.editChatMessage(message.id, text, user.userId, isChatAdmin(user));
  broadcast(io, message.roomId, 'message_edited', { messageId: message.id, roomId: message.roomId, newMessageText: text, isEdited: true });
  return { ok: true, status: 200, data: updated };
}

export async function deleteMessage(io: Server, user: TokenPayload, messageId: unknown): Promise<Result> {
  const { message, refusal } = await findChangeable(user, messageId);
  if (!message) return refusal!;
  if (!await lmsDB.deleteChatMessage(message.id, user.userId, isChatAdmin(user))) return refuse(500, 'The message could not be deleted.');
  broadcast(io, message.roomId, 'message_deleted', { messageId: message.id, roomId: message.roomId });
  return { ok: true, status: 200 };
}

/** Tells the student concerned and the admins, nobody else. */
export function announceBlock(io: Server, userId: string, isBlocked: boolean) {
  broadcast(io, `${SUPPORT_PREFIX}${userId}`, 'user_blocked_status', { userId, isBlocked });
}
