import { Router } from 'express';
import { getVapidPublicKey, saveSubscription } from '../services/pushService.js';

const router = Router();

router.get('/vapid-public-key', (_req, res) => {
  return res.status(200).json({ publicKey: getVapidPublicKey() });
});

router.post('/subscribe', async (req, res) => {
  try {
    const saved = await saveSubscription(req.body);
    if (!saved) {
      return res.status(400).json({ error: 'Invalid push subscription payload' });
    }
    return res.status(201).json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Failed to save subscription' });
  }
});

export default router;
