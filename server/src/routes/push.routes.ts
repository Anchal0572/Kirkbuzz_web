import { Request, Response, Router } from 'express';
import { PushSubscription } from 'web-push';
import { pushService } from '../services/push.service';

const router = Router();

router.get('/public-key', (_req: Request, res: Response) => {
  res.status(200).json({
    enabled: pushService.isEnabled(),
    publicKey: pushService.getPublicKey(),
  });
});

router.post('/subscribe', (req: Request, res: Response) => {
  try {
    const sub = req.body as PushSubscription;
    if (!sub || typeof sub.endpoint !== 'string' || !sub.keys?.p256dh || !sub.keys?.auth) {
      res.status(400).json({ error: 'Valid PushSubscription object is required' });
      return;
    }
    const count = pushService.subscribe(sub);
    res.status(201).json({ status: 'subscribed', count });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

export default router;
