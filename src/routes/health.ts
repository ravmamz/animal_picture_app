import { Router } from 'express';
import type { PictureRepository } from '../db/pictureRepository.js';

export function healthRouter(repository: PictureRepository): Router {
  const router = Router();

  router.get('/health', (req, res) => {
    try {
      repository.ping();
      res.status(200).json({ status: 'ok' });
    } catch (err) {
      req.log.error({ err }, 'Health check failed: database unreachable');
      res.status(503).json({ status: 'error', error: 'Database unreachable' });
    }
  });

  return router;
}
