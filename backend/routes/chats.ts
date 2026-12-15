import { Router, Response } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireAdmin } from '../middleware/role';
import { lmsDB } from '../db';
import { announceBlock, canUseRoom, deleteMessage, editMessage, isChatStaff } from '../services/chatAccess';

const router = Router();

// Get or Create Personal Support Room (Student <-> Admin/Mentor)
router.get('/support-room', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    // Staff can open any student's support room
    const studentId = isChatStaff(user) && req.query.studentId ? String(req.query.studentId) : user.userId;
    const room = await lmsDB.getOrCreateSupportRoom(studentId, user.email);
    res.json({ success: true, data: room });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Get All Chat Rooms with last message preview
router.get('/admin/all-rooms', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const rooms = await lmsDB.getAllChatRoomsForAdmin();
    res.json({ success: true, data: rooms });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get Rooms list for Course
router.get('/rooms/:courseId', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
    const rooms = await lmsDB.getChatRoomsByCourseId(courseId);
    res.json({ success: true, data: rooms });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get Messages History of a Room (the student it belongs to, or staff)
router.get('/messages/:roomId', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const roomId = Array.isArray(req.params.roomId) ? req.params.roomId[0] : req.params.roomId;

    if (!canUseRoom(req.user!, roomId)) {
      return res.status(403).json({ success: false, error: 'Access denied: You cannot view another student\'s private chat' });
    }

    const messages = await lmsDB.getChatMessagesByRoomId(roomId, 100);
    res.json({ success: true, data: messages });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Edit Message (own message, or any message for an admin)
router.put('/messages/:messageId', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const result = await editMessage(req.app.get('io'), req.user!, req.params.messageId, req.body?.messageText);
    if (!result.ok) return res.status(result.status).json({ success: false, error: result.error });
    res.json({ success: true, data: result.data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Delete Message (own message, or any message for an admin)
router.delete('/messages/:messageId', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const result = await deleteMessage(req.app.get('io'), req.user!, req.params.messageId);
    if (!result.ok) return res.status(result.status).json({ success: false, error: result.error });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Delete Chat Room
router.delete('/rooms/:roomId', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const roomId = Array.isArray(req.params.roomId) ? req.params.roomId[0] : req.params.roomId;
    const ok = await lmsDB.deleteChatRoom(roomId);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Block / Unblock User
router.post('/block-user', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { userId, isBlocked } = req.body;
    if (!userId || typeof userId !== 'string') {
      return res.status(400).json({ success: false, error: 'userId is required' });
    }
    const ok = await lmsDB.blockUser(userId, isBlocked !== false);
    announceBlock(req.app.get('io'), userId, isBlocked !== false);
    res.json({ success: ok, userId, isBlocked: isBlocked !== false });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Get Blocked Users List
router.get('/blocked-users', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const blockedList = await lmsDB.getBlockedUsers();
    res.json({ success: true, data: blockedList });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Check if a user is blocked (yourself, or anyone for staff)
router.get('/blocked-users/check/:userId', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
    if (userId !== req.user!.userId && !isChatStaff(req.user!)) {
      return res.status(403).json({ success: false, error: 'You can only check your own account.' });
    }
    const blocked = await lmsDB.isUserBlocked(userId);
    res.json({ success: true, isBlocked: blocked });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
