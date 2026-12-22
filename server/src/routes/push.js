import { Router } from 'express';
import { getVapidPublicKey, saveSubscription } from '../services/pushService.js';

const router = Router();

router.get('/vapid-public-key', (_req, res) => {
  return res.status(200).json({ publicKey: getVapidPublicKey() });
});

router.post('/subscribe', (req, res) => {
  const saved = saveSubscription(req.body);
  if (!saved) {
    return res.status(400).json({ error: 'Invalid push subscription payload' });
  }
  return res.status(201).json({ ok: true });
});

export default router;
