import { Router, Response } from 'express';
import prisma from '../prisma';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';

const router = Router();

// Get user notifications
router.get('/', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const notifications = await prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        actor: {
          select: {
            id: true,
            username: true,
            fullName: true,
            isVerified: true,
            profile: { select: { avatarUrl: true } },
          },
        },
      },
    });
    return res.json({ success: true, notifications });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: 'Failed to load notifications' });
  }
});

// Mark all notifications as read
router.post('/read-all', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.userId!;
    await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return res.json({ success: true });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: 'Failed to mark notifications read' });
  }
});

// Clear all notifications
router.delete('/', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.userId!;
    await prisma.notification.deleteMany({ where: { userId } });
    return res.json({ success: true });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: 'Failed to clear notifications' });
  }
});

export default router;
