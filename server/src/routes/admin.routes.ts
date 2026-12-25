import { UserRole } from '@prisma/client';
import { Response, Router } from 'express';
import {
  AuthenticatedRequest,
  requireAuth,
  requireRole,
} from '../middlewares/auth.middleware';

const router = Router();

router.get(
  '/status',
  requireAuth,
  requireRole(UserRole.ADMIN),
  (req: AuthenticatedRequest, res: Response) => {
    res.status(200).json({
      status: 'ok',
      message: 'Admin access verified',
      admin: req.user?.email,
    });
  },
);

export default router;
