import { Router, type Response } from 'express';
import { z } from 'zod';
import { ANIMALS } from '../animals.js';
import type {
  PictureMetadata,
  PictureRepository,
  PictureWithData,
} from '../db/pictureRepository.js';
import type { PictureService } from '../services/pictureService.js';

export interface PicturesRouterDeps {
  service: PictureService;
  repository: PictureRepository;
  maxCount: number;
}

const animalSchema = z.enum(ANIMALS, {
  error: () => `animal must be one of: ${ANIMALS.join(', ')}`,
});
const idSchema = z.coerce.number().int().positive();

function toResponse(picture: PictureMetadata) {
  return { ...picture, imageUrl: `/api/pictures/${picture.id}/image` };
}

// Stored pictures never change, so a given id can be cached forever.
const IMMUTABLE = 'public, max-age=31536000, immutable';

function sendImage(res: Response, picture: PictureWithData, cacheControl = IMMUTABLE): void {
  res
    .status(200)
    .set({
      'Content-Type': picture.contentType,
      'Content-Length': String(picture.data.length),
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      // Blocks scripts if an image (e.g. SVG) is opened directly in the browser.
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    })
    .end(picture.data);
}

function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Invalid request';
  const path = issue.path.join('.');
  return path ? `${path}: ${issue.message}` : issue.message;
}

export function picturesRouter({ service, repository, maxCount }: PicturesRouterDeps): Router {
  const router = Router();

  const createSchema = z.object({
    animal: animalSchema,
    count: z
      .number({ error: 'count must be an integer' })
      .int('count must be an integer')
      .min(1, 'count must be at least 1')
      .max(maxCount, `count must be at most ${maxCount}`)
      .default(1),
  });

  router.post('/api/pictures', async (req, res) => {
    const parsed = createSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: firstIssue(parsed.error) });
      return;
    }

    const { animal, count } = parsed.data;
    const { pictures, errors } = await service.fetchAndSave(animal, count);

    if (pictures.length === 0) {
      req.log.warn({ animal, count, errors }, 'All upstream fetches failed');
      res.status(502).json({ error: `Could not fetch any ${animal} pictures`, errors });
      return;
    }

    if (errors.length > 0) {
      req.log.warn({ animal, count, errors }, 'Some upstream fetches failed');
    }
    res.status(201).json({
      pictures: pictures.map(toResponse),
      ...(errors.length > 0 && { errors }),
    });
  });

  router.get('/api/pictures/:animal/latest', (req, res) => {
    const animal = animalSchema.safeParse(req.params.animal);
    if (!animal.success) {
      res.status(400).json({ error: firstIssue(animal.error) });
      return;
    }
    const picture = repository.findLatest(animal.data);
    if (!picture) {
      res.status(404).json({ error: `No ${animal.data} picture has been saved yet` });
      return;
    }
    res.json(toResponse(picture));
  });

  router.get('/api/pictures/:animal/latest/image', (req, res) => {
    const animal = animalSchema.safeParse(req.params.animal);
    if (!animal.success) {
      res.status(400).json({ error: firstIssue(animal.error) });
      return;
    }
    const latest = repository.findLatest(animal.data);
    const picture = latest && repository.findByIdWithData(latest.id);
    if (!picture) {
      res.status(404).json({ error: `No ${animal.data} picture has been saved yet` });
      return;
    }
    // The "latest" picture changes over time, so this URL must not be cached.
    sendImage(res, picture, 'no-store');
  });

  router.get('/api/pictures/:id/image', (req, res) => {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) {
      res.status(400).json({ error: 'id must be a positive integer' });
      return;
    }
    const picture = repository.findByIdWithData(id.data);
    if (!picture) {
      res.status(404).json({ error: `Picture ${id.data} not found` });
      return;
    }
    sendImage(res, picture);
  });

  return router;
}
